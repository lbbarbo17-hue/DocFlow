import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List
from app.domain.assinaturas.policies import (
    AssinaturaInvalidaError,
    AssinaturaNaoEncontradaError,
    validar_acao_assinatura_papel,
)
from app.domain.enums import (
    FaseDocumentoContrato,
    PapelAssinatura,
    StatusAssinaturaPapel,
    StatusDocumento,
    TipoDocumento,
)
from app.domain.repositories.aluno import IAlunoRepository
from app.domain.repositories.assinatura import IAssinaturaCicloRepository
from app.domain.repositories.documento import IDocumentoRepository
from app.domain.schemas.assinatura import AssinaturaCicloCreate, AssinaturaPapelAction
from app.application.services.file_validator import compute_file_hash_and_size
from app.application.services.storage_service import R2StorageService
from app.infrastructure.database.models.assinatura_ciclo import AssinaturaCicloModulo
from app.infrastructure.database.models.documento import Documento
from app.infrastructure.database.models.usuario import Usuario


def _append_ciclo_historico(
    historico: List[Dict[str, Any]] | None,
    evento: str,
    ator: str,
    detalhe: str,
) -> List[Dict[str, Any]]:
    lista = list(historico or [])
    lista.append(
        {
            "evento": evento,
            "ator": ator,
            "detalhe": detalhe,
            "registrado_em": datetime.now(timezone.utc).isoformat(),
        }
    )
    return lista


class CriarCicloAssinaturaUseCase:
    def __init__(
        self,
        ciclo_repo: IAssinaturaCicloRepository,
        aluno_repo: IAlunoRepository,
    ) -> None:
        self._ciclo_repo = ciclo_repo
        self._aluno_repo = aluno_repo

    async def execute(
        self,
        tenant_id: uuid.UUID,
        payload: AssinaturaCicloCreate,
        criador_nome: str,
    ) -> AssinaturaCicloModulo:
        aluno = await self._aluno_repo.get_by_id(entity_id=payload.aluno_id, tenant_id=tenant_id)
        if not aluno:
            raise AssinaturaNaoEncontradaError("Aluno nao encontrado neste Tenant.")

        ciclo = AssinaturaCicloModulo(
            tenant_id=tenant_id,
            aluno_id=payload.aluno_id,
            contrato_id=payload.contrato_id,
            modulo_semestre=payload.modulo_semestre.strip(),
            titulo=payload.titulo.strip(),
            registro_historico=_append_ciclo_historico(
                [],
                "CICLO_CRIADO",
                criador_nome,
                f"Ciclo digital '{payload.modulo_semestre.strip()}' aberto para assinaturas.",
            ),
        )
        return await self._ciclo_repo.create(ciclo)


class RegistrarAssinaturaPapelUseCase:
    def __init__(self, ciclo_repo: IAssinaturaCicloRepository) -> None:
        self._ciclo_repo = ciclo_repo

    async def execute(
        self,
        ciclo_id: uuid.UUID,
        tenant_id: uuid.UUID,
        payload: AssinaturaPapelAction,
        current_user: Usuario,
    ) -> AssinaturaCicloModulo:
        ciclo = await self._ciclo_repo.get_by_id(entity_id=ciclo_id, tenant_id=tenant_id)
        if not ciclo:
            raise AssinaturaNaoEncontradaError("Ciclo de assinatura nao encontrado.")

        justificativa = validar_acao_assinatura_papel(
            perfil_usuario=current_user.perfil,
            papel=payload.papel,
            novo_status=payload.status,
            justificativa=payload.justificativa,
        )

        assinante = (payload.assinante_nome or "").strip() or current_user.nome
        agora = datetime.now(timezone.utc)

        if payload.papel == PapelAssinatura.PROFESSOR:
            ciclo.status_professor = payload.status
            ciclo.assinado_professor_por = assinante
            ciclo.assinado_professor_em = agora
            ciclo.justificativa_professor = justificativa
        elif payload.papel == PapelAssinatura.GESTOR_COORDENADOR:
            ciclo.status_gestor = payload.status
            ciclo.assinado_gestor_por = assinante
            ciclo.assinado_gestor_em = agora
            ciclo.justificativa_gestor = justificativa
        elif payload.papel == PapelAssinatura.ALUNO:
            ciclo.status_aluno = payload.status
            ciclo.assinado_aluno_por = assinante
            ciclo.assinado_aluno_em = agora
            ciclo.justificativa_aluno = justificativa

        detalhe = (
            f"Papel {payload.papel.value} marcado como {payload.status.value}"
            + (f" ({justificativa})" if justificativa else "")
        )
        ciclo.registro_historico = _append_ciclo_historico(
            ciclo.registro_historico,
            f"ASSINATURA_{payload.papel.value}_{payload.status.value}",
            assinante,
            detalhe,
        )
        return await self._ciclo_repo.update(ciclo)


class AnexarRegistroFisicoCicloUseCase:
    def __init__(
        self,
        ciclo_repo: IAssinaturaCicloRepository,
        doc_repo: IDocumentoRepository,
        storage_service: R2StorageService,
    ) -> None:
        self._ciclo_repo = ciclo_repo
        self._doc_repo = doc_repo
        self._storage_service = storage_service

    async def execute(
        self,
        ciclo_id: uuid.UUID,
        tenant_id: uuid.UUID,
        file_bytes: bytes,
        filename: str,
        ator_nome: str,
    ) -> AssinaturaCicloModulo:
        ciclo = await self._ciclo_repo.get_by_id(entity_id=ciclo_id, tenant_id=tenant_id)
        if not ciclo:
            raise AssinaturaNaoEncontradaError("Ciclo de assinatura nao encontrado.")

        sha256_hash, tamanho_bytes, mime_type = compute_file_hash_and_size(file_bytes)
        safe_filename = filename or "registro_fisico.pdf"
        storage_path = (
            f"tenants/{tenant_id}/alunos/{ciclo.aluno_id}/ciclos/{sha256_hash[:16]}_{safe_filename}"
        )

        self._storage_service.upload_file(
            file_bytes=file_bytes,
            file_path=storage_path,
            content_type=mime_type,
        )

        doc = Documento(
            tenant_id=tenant_id,
            aluno_id=ciclo.aluno_id,
            contrato_id=ciclo.contrato_id,
            fase_contrato=FaseDocumentoContrato.DURANTE_CONTRATO,
            tipo=TipoDocumento.COMPROVANTE_MATRICULA,
            storage_path=storage_path,
            file_hash=sha256_hash,
            mime_type=mime_type,
            tamanho_bytes=tamanho_bytes,
            status=StatusDocumento.EM_ANALISE,
        )
        doc_salvo = await self._doc_repo.create(doc)
        ciclo.documento_id = doc_salvo.id
        ciclo.registro_historico = _append_ciclo_historico(
            ciclo.registro_historico,
            "ANEXO_FISICO_REGISTRADO",
            ator_nome,
            f"Arquivo fisico '{safe_filename}' anexado ao ciclo.",
        )
        return await self._ciclo_repo.update(ciclo)
