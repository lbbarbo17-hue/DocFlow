import uuid
from datetime import date, datetime, timezone
from typing import Optional
from app.application.services.file_validator import compute_file_hash_and_size
from app.application.services.storage_service import R2StorageService
from app.domain.documentos.policies import validar_parecer_documento
from app.domain.enums import (
    FaseDocumentoContrato,
    PerfilUsuario,
    StatusDocumento,
    StatusSolicitacaoDocumento,
    TipoDocumento,
)
from app.domain.repositories.aluno import IAlunoRepository
from app.domain.repositories.documento import IDocumentoRepository
from app.domain.repositories.solicitacao import ISolicitacaoRepository
from app.domain.solicitacoes.policies import (
    SolicitacaoBloqueadaError,
    normalizar_prazo_datetime,
    pode_estudante_enviar,
    registrar_evento_prazo,
)
from app.infrastructure.database.audit import create_audit_entry
from app.infrastructure.database.models.documento import Documento
from app.infrastructure.database.models.usuario import Usuario


class DocumentoNaoEncontradoError(LookupError):
    """Erro disparado quando o documento nao pertence ao tenant ou nao existe."""


class ArquivoInvalidoError(ValueError):
    """Erro disparado quando arquivo viola Magic Bytes ou tamanho maximo."""


class ConflitoDocumentoError(ValueError):
    """Erro disparado quando arquivo identico ja foi enviado no tenant."""


class UploadDocumentoUseCase:
    """Upload de documento com bloqueio de envio avulso para estudantes sem solicitacao ativa."""

    def __init__(
        self,
        aluno_repo: IAlunoRepository,
        doc_repo: IDocumentoRepository,
        storage_service: R2StorageService,
        solicitacao_repo: Optional[ISolicitacaoRepository] = None,
    ) -> None:
        self._aluno_repo = aluno_repo
        self._doc_repo = doc_repo
        self._storage_service = storage_service
        self._solicitacao_repo = solicitacao_repo

    async def _tem_recusa_aberta_para_reenvio(
        self,
        aluno_id: uuid.UUID,
        tipo: TipoDocumento,
        tenant_id: uuid.UUID,
    ) -> bool:
        docs_aluno = await self._doc_repo.list_by_aluno(aluno_id=aluno_id, tenant_id=tenant_id)
        if not isinstance(docs_aluno, list):
            return False
        for doc in docs_aluno:
            if (
                getattr(doc, "tipo", None) == tipo
                and getattr(doc, "status", None) == StatusDocumento.RECUSADO
                and bool(
                    getattr(doc, "justificativa_recusa", None)
                    and str(doc.justificativa_recusa).strip()
                )
            ):
                return True
        return False

    async def execute(
        self,
        tenant_id: uuid.UUID,
        aluno_id: uuid.UUID,
        tipo: TipoDocumento,
        file_bytes: bytes,
        filename: str,
        current_user: Usuario,
        data_validade: Optional[date] = None,
        solicitacao_id: Optional[uuid.UUID] = None,
        contrato_id: Optional[uuid.UUID] = None,
        fase_contrato: FaseDocumentoContrato = FaseDocumentoContrato.CONTRATACAO,
    ) -> Documento:
        aluno = await self._aluno_repo.get_by_id(entity_id=aluno_id, tenant_id=tenant_id)
        if not aluno:
            raise DocumentoNaoEncontradoError("Aluno nao encontrado neste Tenant.")

        if (
            current_user.perfil == PerfilUsuario.ESTUDANTE
            and aluno.email.lower() != current_user.email.lower()
        ):
            raise SolicitacaoBloqueadaError(
                "Estudante so pode enviar documentos para o proprio dossie."
            )

        solicitacao = None
        if self._solicitacao_repo is not None:
            if solicitacao_id is not None:
                solicitacao = await self._solicitacao_repo.get_by_id(
                    entity_id=solicitacao_id, tenant_id=tenant_id
                )
                if not solicitacao or solicitacao.aluno_id != aluno_id:
                    raise SolicitacaoBloqueadaError(
                        "Solicitacao informada nao pertence ao estudante."
                    )
                if getattr(solicitacao, "tipo_documento", None) is not None and solicitacao.tipo_documento != tipo:
                    raise SolicitacaoBloqueadaError(
                        "O tipo de documento enviado nao corresponde a solicitacao selecionada."
                    )
            elif current_user.perfil == PerfilUsuario.ESTUDANTE:
                solicitacao = await self._solicitacao_repo.find_ativa_para_envio(
                    aluno_id=aluno_id,
                    tipo_documento=tipo.value,
                    tenant_id=tenant_id,
                )

        if current_user.perfil == PerfilUsuario.ESTUDANTE:
            solicitacao_valida = bool(
                solicitacao
                and solicitacao.aluno_id == aluno_id
                and pode_estudante_enviar(
                    solicitacao.status,
                    getattr(solicitacao, "justificativa_recusa", None),
                )
            )
            reenvio_recusa_aberta = False
            if not solicitacao_valida and solicitacao is None:
                reenvio_recusa_aberta = await self._tem_recusa_aberta_para_reenvio(
                    aluno_id=aluno_id,
                    tipo=tipo,
                    tenant_id=tenant_id,
                )

            if not solicitacao_valida and not reenvio_recusa_aberta:
                raise SolicitacaoBloqueadaError(
                    "Envio avulso bloqueado: este documento depende de uma solicitacao ativa "
                    "com prazo criada pelo coordenador ou de recusa aberta com justificativa para reenvio."
                )

        if solicitacao is not None:
            solicitacao_id = solicitacao.id
            fase_contrato = solicitacao.fase_contrato
            contrato_id = contrato_id or solicitacao.contrato_id

        try:
            sha256_hash, tamanho_bytes, mime_type = compute_file_hash_and_size(file_bytes)
        except ValueError as exc:
            raise ArquivoInvalidoError(str(exc)) from exc

        existing_doc = await self._doc_repo.get_by_hash(
            file_hash=sha256_hash, tenant_id=tenant_id
        )
        if existing_doc:
            raise ConflitoDocumentoError("Este arquivo identico ja foi enviado anteriormente.")

        safe_filename = filename or "documento"
        storage_path = f"tenants/{tenant_id}/alunos/{aluno_id}/{sha256_hash[:16]}_{safe_filename}"

        self._storage_service.upload_file(
            file_bytes=file_bytes,
            file_path=storage_path,
            content_type=mime_type,
        )

        novo_documento = Documento(
            tenant_id=tenant_id,
            aluno_id=aluno_id,
            contrato_id=contrato_id,
            solicitacao_id=solicitacao_id,
            fase_contrato=fase_contrato,
            tipo=tipo,
            storage_path=storage_path,
            file_hash=sha256_hash,
            mime_type=mime_type,
            tamanho_bytes=tamanho_bytes,
            status=StatusDocumento.EM_ANALISE,
            data_validade=data_validade,
        )

        documento_salvo = await self._doc_repo.create(novo_documento)

        situacao_entrega: Optional[str] = None
        agora = datetime.now(timezone.utc)
        if solicitacao is not None and self._solicitacao_repo is not None:
            prazo_dt = normalizar_prazo_datetime(solicitacao.prazo_limite)
            entregue_em_atraso = agora > prazo_dt
            situacao_entrega = "EM_ATRASO" if entregue_em_atraso else "NO_PRAZO"

            solicitacao.status = StatusSolicitacaoDocumento.ENVIADO
            solicitacao.documento_id = documento_salvo.id
            solicitacao.enviado_em = agora
            solicitacao.entregue_em_atraso = entregue_em_atraso
            solicitacao.justificativa_recusa = None
            solicitacao.historico_prazos = registrar_evento_prazo(
                historico=solicitacao.historico_prazos,
                evento="DOCUMENTO_ENVIADO",
                prazo_limite=solicitacao.prazo_limite,
                ator=current_user.nome,
                detalhe=(
                    f"Arquivo '{safe_filename}' enviado "
                    f"{'em atraso' if entregue_em_atraso else 'no prazo'} para analise."
                ),
                situacao_entrega=situacao_entrega,
                enviado_em=agora,
            )
            await self._solicitacao_repo.update(solicitacao)

        session = getattr(self._doc_repo, "session", None) or getattr(
            self._doc_repo, "_session", None
        )
        if session is not None:
            try:
                await create_audit_entry(
                    session=session,
                    action="DOCUMENT_UPLOAD",
                    resource_type="Documento",
                    resource_id=documento_salvo.id,
                    tenant_id=tenant_id,
                    user_id=current_user.id,
                    detalhes={
                        "tipo": str(tipo),
                        "filename": safe_filename,
                        "file_hash": sha256_hash,
                        "aluno_nome": aluno.nome,
                        "solicitacao_id": str(solicitacao_id) if solicitacao_id else None,
                        "situacao_entrega": situacao_entrega,
                        "enviado_em": agora.isoformat() if solicitacao is not None else None,
                    },
                )
            except Exception:
                pass

        return documento_salvo


class ValidateDocumentoUseCase:
    """Caso de uso para aprovacao ou recusa fundamentada de documento."""

    def __init__(
        self,
        doc_repo: IDocumentoRepository,
        solicitacao_repo: Optional[ISolicitacaoRepository] = None,
    ) -> None:
        self._doc_repo = doc_repo
        self._solicitacao_repo = solicitacao_repo

    async def execute(
        self,
        documento_id: uuid.UUID,
        tenant_id: uuid.UUID,
        novo_status: StatusDocumento,
        justificativa_recusa: Optional[str],
        validado_por_user_id: Optional[uuid.UUID] = None,
        ator_nome: str = "Coordenacao",
    ) -> Documento:
        doc = await self._doc_repo.get_by_id(entity_id=documento_id, tenant_id=tenant_id)
        if not doc:
            raise DocumentoNaoEncontradoError("Documento nao encontrado.")

        justificativa_normalizada = validar_parecer_documento(
            novo_status=novo_status,
            justificativa_recusa=justificativa_recusa,
        )

        doc.status = novo_status
        doc.justificativa_recusa = justificativa_normalizada
        doc.validado_por_user_id = validado_por_user_id

        doc_atualizado = await self._doc_repo.update(doc)

        solicitacao_id = getattr(doc, "solicitacao_id", None)
        if solicitacao_id and self._solicitacao_repo is not None:
            solicitacao = await self._solicitacao_repo.get_by_id(
                entity_id=solicitacao_id, tenant_id=tenant_id
            )
            if solicitacao:
                if novo_status == StatusDocumento.APROVADO:
                    solicitacao.status = StatusSolicitacaoDocumento.CONCLUIDO
                    solicitacao.justificativa_recusa = None
                    solicitacao.historico_prazos = registrar_evento_prazo(
                        historico=solicitacao.historico_prazos,
                        evento="SOLICITACAO_CONCLUIDA",
                        prazo_limite=solicitacao.prazo_limite,
                        ator=ator_nome,
                        detalhe="Documento aprovado pela coordenacao.",
                    )
                elif novo_status == StatusDocumento.RECUSADO:
                    solicitacao.status = StatusSolicitacaoDocumento.RECUSADO
                    solicitacao.justificativa_recusa = justificativa_normalizada
                    solicitacao.historico_prazos = registrar_evento_prazo(
                        historico=solicitacao.historico_prazos,
                        evento="DOCUMENTO_RECUSADO_REENVIO",
                        prazo_limite=solicitacao.prazo_limite,
                        ator=ator_nome,
                        detalhe=f"Recusado com justificativa: {justificativa_normalizada}",
                    )
                await self._solicitacao_repo.update(solicitacao)

        session = getattr(self._doc_repo, "session", None) or getattr(
            self._doc_repo, "_session", None
        )
        if session is not None:
            audit_action = (
                "DOCUMENT_APPROVAL"
                if novo_status == StatusDocumento.APROVADO
                else "DOCUMENT_REJECTION"
            )
            try:
                await create_audit_entry(
                    session=session,
                    action=audit_action,
                    resource_type="Documento",
                    resource_id=doc.id,
                    tenant_id=tenant_id,
                    user_id=validado_por_user_id,
                    detalhes={
                        "status": str(novo_status),
                        "justificativa": justificativa_normalizada,
                        "file_hash": doc.file_hash,
                    },
                )
            except Exception:
                pass

        return doc_atualizado
