import uuid
from typing import List, Optional
from app.domain.enums import PerfilUsuario, StatusSolicitacaoDocumento
from app.domain.repositories.aluno import IAlunoRepository
from app.domain.repositories.solicitacao import ISolicitacaoRepository
from app.domain.schemas.solicitacao import (
    SolicitacaoCancelar,
    SolicitacaoCreateBatch,
    SolicitacaoPrazoUpdate,
)
from app.domain.solicitacoes.policies import (
    SolicitacaoBloqueadaError,
    SolicitacaoNaoEncontradaError,
    SolicitacaoPrazoInvalidoError,
    coordenador_pode_acessar_aluno,
    normalizar_prazo_datetime,
    registrar_evento_prazo,
    validar_compatibilidade_documento_vinculo,
)
from app.infrastructure.database.models.aluno import Aluno
from app.infrastructure.database.models.solicitacao_documento import SolicitacaoDocumento
from app.infrastructure.database.models.usuario import Usuario


class CriarSolicitacaoUseCase:
    """Cria solicitacoes de documentos com data/hora limite para estudante, turma ou modalidade."""

    def __init__(
        self,
        solicitacao_repo: ISolicitacaoRepository,
        aluno_repo: IAlunoRepository,
    ) -> None:
        self._solicitacao_repo = solicitacao_repo
        self._aluno_repo = aluno_repo

    async def execute(
        self,
        tenant_id: uuid.UUID,
        payload: SolicitacaoCreateBatch,
        criador_user_id: uuid.UUID,
        criador_nome: str,
        criador_user: Optional[Usuario] = None,
    ) -> List[SolicitacaoDocumento]:
        destinatarios: List[Aluno] = []

        if payload.aluno_id:
            aluno = await self._aluno_repo.get_by_id(
                entity_id=payload.aluno_id, tenant_id=tenant_id
            )
            if not aluno:
                raise SolicitacaoPrazoInvalidoError("Estudante nao encontrado neste Tenant.")
            if criador_user is not None and not coordenador_pode_acessar_aluno(
                perfil=criador_user.perfil,
                user_instituicao_id=criador_user.instituicao_id,
                user_empresa_id=criador_user.empresa_id,
                aluno_instituicao_id=aluno.instituicao_id,
                aluno_empresa_id=aluno.empresa_id,
            ):
                raise SolicitacaoBloqueadaError(
                    "Coordenador so pode solicitar documentos para estudantes vinculados a sua instituicao ou empresa."
                )
            destinatarios = [aluno]
        elif payload.turma_id:
            destinatarios = await self._aluno_repo.list_by_turma(
                turma_id=payload.turma_id, tenant_id=tenant_id, skip=0, limit=500
            )
        else:
            destinatarios = await self._aluno_repo.list_all(
                tenant_id=tenant_id, skip=0, limit=500
            )

        if criador_user is not None and not payload.aluno_id:
            destinatarios = [
                a
                for a in destinatarios
                if coordenador_pode_acessar_aluno(
                    perfil=criador_user.perfil,
                    user_instituicao_id=criador_user.instituicao_id,
                    user_empresa_id=criador_user.empresa_id,
                    aluno_instituicao_id=a.instituicao_id,
                    aluno_empresa_id=a.empresa_id,
                )
            ]

        if payload.tipo_vinculo:
            destinatarios = [
                a for a in destinatarios if a.tipo_vinculo == payload.tipo_vinculo
            ]

        if not destinatarios:
            raise SolicitacaoPrazoInvalidoError(
                "Nenhum estudante encontrado para os filtros informados."
            )

        for aluno in destinatarios:
            validar_compatibilidade_documento_vinculo(
                tipo_documento=payload.tipo_documento,
                tipo_vinculo=aluno.tipo_vinculo,
            )

        prazo_utc = normalizar_prazo_datetime(payload.prazo_limite)
        criadas: List[SolicitacaoDocumento] = []
        for aluno in destinatarios:
            historico = registrar_evento_prazo(
                historico=[],
                evento="SOLICITACAO_CRIADA",
                prazo_limite=prazo_utc,
                ator=criador_nome,
                detalhe=f"Solicitado item '{payload.titulo.strip()}' ({payload.fase_contrato.value}).",
            )
            solicitacao = SolicitacaoDocumento(
                tenant_id=tenant_id,
                aluno_id=aluno.id,
                contrato_id=payload.contrato_id,
                criado_por_user_id=criador_user_id,
                criado_por_nome=criador_nome,
                tipo_documento=payload.tipo_documento,
                fase_contrato=payload.fase_contrato,
                titulo=payload.titulo.strip(),
                descricao=payload.descricao.strip() if payload.descricao else None,
                prazo_limite=prazo_utc,
                status=StatusSolicitacaoDocumento.PENDENTE,
                historico_prazos=historico,
            )
            criadas.append(await self._solicitacao_repo.create(solicitacao))

        return criadas


class AtualizarPrazoSolicitacaoUseCase:
    """Atualiza o prazo limite de uma solicitacao e registra o historico."""

    def __init__(
        self,
        solicitacao_repo: ISolicitacaoRepository,
        aluno_repo: Optional[IAlunoRepository] = None,
    ) -> None:
        self._solicitacao_repo = solicitacao_repo
        self._aluno_repo = aluno_repo

    async def execute(
        self,
        solicitacao_id: uuid.UUID,
        tenant_id: uuid.UUID,
        payload: SolicitacaoPrazoUpdate,
        ator_nome: str,
        ator_user: Optional[Usuario] = None,
    ) -> SolicitacaoDocumento:
        solicitacao = await self._solicitacao_repo.get_by_id(
            entity_id=solicitacao_id, tenant_id=tenant_id
        )
        if not solicitacao:
            raise SolicitacaoNaoEncontradaError("Solicitacao nao encontrada.")

        if solicitacao.status == StatusSolicitacaoDocumento.CANCELADO:
            raise SolicitacaoPrazoInvalidoError(
                "Nao e possivel alterar o prazo de uma solicitacao cancelada."
            )

        if ator_user is not None and self._aluno_repo is not None and ator_user.perfil != PerfilUsuario.ADMIN:
            aluno = await self._aluno_repo.get_by_id(
                entity_id=solicitacao.aluno_id, tenant_id=tenant_id
            )
            if aluno and not coordenador_pode_acessar_aluno(
                perfil=ator_user.perfil,
                user_instituicao_id=ator_user.instituicao_id,
                user_empresa_id=ator_user.empresa_id,
                aluno_instituicao_id=aluno.instituicao_id,
                aluno_empresa_id=aluno.empresa_id,
            ):
                raise SolicitacaoBloqueadaError(
                    "Coordenador nao possui acesso a este estudante."
                )

        prazo_anterior = normalizar_prazo_datetime(solicitacao.prazo_limite)
        novo_prazo = normalizar_prazo_datetime(payload.prazo_limite)
        solicitacao.prazo_limite = novo_prazo
        if solicitacao.enviado_em is not None:
            solicitacao.entregue_em_atraso = (
                normalizar_prazo_datetime(solicitacao.enviado_em) > novo_prazo
            )
        solicitacao.historico_prazos = registrar_evento_prazo(
            historico=solicitacao.historico_prazos,
            evento="PRAZO_ATUALIZADO",
            prazo_limite=novo_prazo,
            ator=ator_nome,
            detalhe=payload.motivo
            or f"Prazo alterado de {prazo_anterior.isoformat()} para {novo_prazo.isoformat()}.",
        )
        return await self._solicitacao_repo.update(solicitacao)


class CancelarSolicitacaoUseCase:
    """Cancela uma solicitacao nao concluida e registra justificativa no historico."""

    def __init__(
        self,
        solicitacao_repo: ISolicitacaoRepository,
        aluno_repo: Optional[IAlunoRepository] = None,
    ) -> None:
        self._solicitacao_repo = solicitacao_repo
        self._aluno_repo = aluno_repo

    async def execute(
        self,
        solicitacao_id: uuid.UUID,
        tenant_id: uuid.UUID,
        payload: SolicitacaoCancelar,
        ator_nome: str,
        ator_user: Optional[Usuario] = None,
    ) -> SolicitacaoDocumento:
        solicitacao = await self._solicitacao_repo.get_by_id(
            entity_id=solicitacao_id, tenant_id=tenant_id
        )
        if not solicitacao:
            raise SolicitacaoNaoEncontradaError("Solicitacao nao encontrada.")

        if solicitacao.status == StatusSolicitacaoDocumento.CONCLUIDO:
            raise SolicitacaoPrazoInvalidoError(
                "Solicitacao ja concluida nao pode ser cancelada."
            )

        if ator_user is not None and self._aluno_repo is not None and ator_user.perfil != PerfilUsuario.ADMIN:
            aluno = await self._aluno_repo.get_by_id(
                entity_id=solicitacao.aluno_id, tenant_id=tenant_id
            )
            if aluno and not coordenador_pode_acessar_aluno(
                perfil=ator_user.perfil,
                user_instituicao_id=ator_user.instituicao_id,
                user_empresa_id=ator_user.empresa_id,
                aluno_instituicao_id=aluno.instituicao_id,
                aluno_empresa_id=aluno.empresa_id,
            ):
                raise SolicitacaoBloqueadaError(
                    "Coordenador nao possui acesso a este estudante."
                )

        solicitacao.status = StatusSolicitacaoDocumento.CANCELADO
        solicitacao.historico_prazos = registrar_evento_prazo(
            historico=solicitacao.historico_prazos,
            evento="SOLICITACAO_CANCELADA",
            prazo_limite=solicitacao.prazo_limite,
            ator=ator_nome,
            detalhe=(payload.motivo.strip() if payload.motivo else None)
            or "Solicitacao cancelada pela coordenacao.",
        )
        return await self._solicitacao_repo.update(solicitacao)
