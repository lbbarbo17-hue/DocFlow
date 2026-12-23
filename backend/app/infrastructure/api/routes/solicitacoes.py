import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from app.application.solicitacoes.use_cases import (
    AtualizarPrazoSolicitacaoUseCase,
    CancelarSolicitacaoUseCase,
    CriarSolicitacaoUseCase,
)
from app.domain.enums import PerfilUsuario, TipoVinculo
from app.domain.schemas.solicitacao import (
    SolicitacaoCancelar,
    SolicitacaoCreateBatch,
    SolicitacaoPrazoUpdate,
    SolicitacaoRead,
)
from app.domain.solicitacoes.policies import (
    SolicitacaoBloqueadaError,
    SolicitacaoNaoEncontradaError,
    SolicitacaoPrazoInvalidoError,
    calcular_situacao_entrega,
    calcular_situacao_prazo,
    coordenador_pode_acessar_aluno,
    pode_estudante_enviar,
)
from app.infrastructure.api.dependencies import (
    STAFF_ROLES,
    get_aluno_repository,
    get_current_tenant_id,
    get_solicitacao_repository,
    require_authenticated_user,
    require_roles,
)
from app.infrastructure.database.audit import record_audit_if_session
from app.infrastructure.database.models.solicitacao_documento import SolicitacaoDocumento
from app.infrastructure.database.models.usuario import Usuario
from app.infrastructure.repositories.aluno_repository import SQLAlchemyAlunoRepository
from app.infrastructure.repositories.solicitacao_repository import SQLAlchemySolicitacaoRepository

router = APIRouter(prefix="/solicitacoes", tags=["Solicitações de Documentos"])


def _to_solicitacao_read(entity: SolicitacaoDocumento) -> SolicitacaoRead:
    data = SolicitacaoRead.model_validate(entity)
    return data.model_copy(
        update={
            "situacao_prazo": calcular_situacao_prazo(entity.status, entity.prazo_limite),
            "pode_enviar": pode_estudante_enviar(entity.status, entity.justificativa_recusa),
            "situacao_entrega": calcular_situacao_entrega(
                entity.enviado_em, entity.prazo_limite
            ),
        }
    )


@router.post("", response_model=List[SolicitacaoRead], status_code=status.HTTP_201_CREATED)
async def create_solicitacoes(
    payload: SolicitacaoCreateBatch,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_roles(*STAFF_ROLES)),
    solicitacao_repo: SQLAlchemySolicitacaoRepository = Depends(get_solicitacao_repository),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
):
    use_case = CriarSolicitacaoUseCase(solicitacao_repo=solicitacao_repo, aluno_repo=aluno_repo)
    try:
        criadas = await use_case.execute(
            tenant_id=tenant_id,
            payload=payload,
            criador_user_id=current_user.id,
            criador_nome=current_user.nome,
            criador_user=current_user,
        )
        await record_audit_if_session(
            session=getattr(solicitacao_repo, "session", None),
            action="SOLICITATION_CREATED",
            resource_type="Solicitação",
            resource_id=getattr(criadas[0], "id", None) if criadas else None,
            tenant_id=tenant_id,
            user_id=current_user.id,
            detalhes={
                "userNome": current_user.nome,
                "userRole": current_user.perfil.value if hasattr(current_user.perfil, "value") else str(current_user.perfil),
                "detalhes": f"Criada(s) {len(criadas)} solicitação(ões): {payload.titulo}.",
                "status": "SUCCESS",
            },
        )
        return [_to_solicitacao_read(s) for s in criadas]
    except SolicitacaoBloqueadaError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        )
    except SolicitacaoPrazoInvalidoError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        )


@router.get("", response_model=List[SolicitacaoRead], status_code=status.HTTP_200_OK)
async def list_solicitacoes(
    aluno_id: Optional[uuid.UUID] = Query(None),
    turma_id: Optional[uuid.UUID] = Query(None),
    tipo_vinculo: Optional[TipoVinculo] = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(200, ge=1, le=500),
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    solicitacao_repo: SQLAlchemySolicitacaoRepository = Depends(get_solicitacao_repository),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
):
    if current_user.perfil == PerfilUsuario.ESTUDANTE:
        aluno = await aluno_repo.get_by_email(email=current_user.email, tenant_id=tenant_id)
        if not aluno:
            return []
        lista = await solicitacao_repo.list_by_aluno(aluno_id=aluno.id, tenant_id=tenant_id)
        return [_to_solicitacao_read(s) for s in lista]

    if aluno_id:
        aluno = await aluno_repo.get_by_id(entity_id=aluno_id, tenant_id=tenant_id)
        if aluno and not coordenador_pode_acessar_aluno(
            perfil=current_user.perfil,
            user_instituicao_id=current_user.instituicao_id,
            user_empresa_id=current_user.empresa_id,
            aluno_instituicao_id=aluno.instituicao_id,
            aluno_empresa_id=aluno.empresa_id,
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Coordenador nao possui acesso a este estudante.",
            )
        lista = await solicitacao_repo.list_by_aluno(aluno_id=aluno_id, tenant_id=tenant_id)
        return [_to_solicitacao_read(s) for s in lista]

    lista = await solicitacao_repo.list_all(tenant_id=tenant_id, skip=skip, limit=limit)
    precisa_filtrar_entidade = (
        current_user.perfil != PerfilUsuario.ADMIN
        and (current_user.instituicao_id is not None or current_user.empresa_id is not None)
    )
    if turma_id or tipo_vinculo or precisa_filtrar_entidade:
        alunos = await aluno_repo.list_all(tenant_id=tenant_id, skip=0, limit=500)
        alunos_validos = {
            a.id
            for a in alunos
            if (not turma_id or a.turma_id == turma_id)
            and (not tipo_vinculo or a.tipo_vinculo == tipo_vinculo)
            and coordenador_pode_acessar_aluno(
                perfil=current_user.perfil,
                user_instituicao_id=current_user.instituicao_id,
                user_empresa_id=current_user.empresa_id,
                aluno_instituicao_id=a.instituicao_id,
                aluno_empresa_id=a.empresa_id,
            )
        }
        lista = [s for s in lista if s.aluno_id in alunos_validos]

    return [_to_solicitacao_read(s) for s in lista]


@router.get("/aluno/{aluno_id}", response_model=List[SolicitacaoRead], status_code=status.HTTP_200_OK)
async def list_solicitacoes_por_aluno(
    aluno_id: uuid.UUID,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    solicitacao_repo: SQLAlchemySolicitacaoRepository = Depends(get_solicitacao_repository),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
):
    aluno = await aluno_repo.get_by_id(entity_id=aluno_id, tenant_id=tenant_id)
    if current_user.perfil == PerfilUsuario.ESTUDANTE:
        if not aluno or aluno.email.lower() != current_user.email.lower():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Estudante so pode consultar suas proprias solicitacoes.",
            )
    elif aluno and not coordenador_pode_acessar_aluno(
        perfil=current_user.perfil,
        user_instituicao_id=current_user.instituicao_id,
        user_empresa_id=current_user.empresa_id,
        aluno_instituicao_id=aluno.instituicao_id,
        aluno_empresa_id=aluno.empresa_id,
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Coordenador nao possui acesso a este estudante.",
        )

    lista = await solicitacao_repo.list_by_aluno(aluno_id=aluno_id, tenant_id=tenant_id)
    return [_to_solicitacao_read(s) for s in lista]


@router.patch("/{solicitacao_id}/prazo", response_model=SolicitacaoRead, status_code=status.HTTP_200_OK)
async def update_prazo_solicitacao(
    solicitacao_id: uuid.UUID,
    payload: SolicitacaoPrazoUpdate,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_roles(*STAFF_ROLES)),
    solicitacao_repo: SQLAlchemySolicitacaoRepository = Depends(get_solicitacao_repository),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
):
    use_case = AtualizarPrazoSolicitacaoUseCase(
        solicitacao_repo=solicitacao_repo,
        aluno_repo=aluno_repo,
    )
    try:
        atualizada = await use_case.execute(
            solicitacao_id=solicitacao_id,
            tenant_id=tenant_id,
            payload=payload,
            ator_nome=current_user.nome,
            ator_user=current_user,
        )
        await record_audit_if_session(
            session=getattr(solicitacao_repo, "session", None),
            action="SOLICITATION_DEADLINE_UPDATED",
            resource_type="Solicitação",
            resource_id=getattr(atualizada, "id", solicitacao_id),
            tenant_id=tenant_id,
            user_id=current_user.id,
            detalhes={
                "userNome": current_user.nome,
                "userRole": current_user.perfil.value if hasattr(current_user.perfil, "value") else str(current_user.perfil),
                "detalhes": f"Prazo da solicitação '{getattr(atualizada, 'titulo', '')}' alterado.",
                "status": "SUCCESS",
            },
        )
        return _to_solicitacao_read(atualizada)
    except SolicitacaoNaoEncontradaError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        )
    except SolicitacaoBloqueadaError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        )
    except SolicitacaoPrazoInvalidoError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        )


@router.patch("/{solicitacao_id}/cancelar", response_model=SolicitacaoRead, status_code=status.HTTP_200_OK)
async def cancel_solicitacao(
    solicitacao_id: uuid.UUID,
    payload: SolicitacaoCancelar = SolicitacaoCancelar(),
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_roles(*STAFF_ROLES)),
    solicitacao_repo: SQLAlchemySolicitacaoRepository = Depends(get_solicitacao_repository),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
):
    use_case = CancelarSolicitacaoUseCase(
        solicitacao_repo=solicitacao_repo,
        aluno_repo=aluno_repo,
    )
    try:
        cancelada = await use_case.execute(
            solicitacao_id=solicitacao_id,
            tenant_id=tenant_id,
            payload=payload,
            ator_nome=current_user.nome,
            ator_user=current_user,
        )
        await record_audit_if_session(
            session=getattr(solicitacao_repo, "session", None),
            action="SOLICITATION_CANCELLED",
            resource_type="Solicitação",
            resource_id=getattr(cancelada, "id", solicitacao_id),
            tenant_id=tenant_id,
            user_id=current_user.id,
            detalhes={
                "userNome": current_user.nome,
                "userRole": current_user.perfil.value if hasattr(current_user.perfil, "value") else str(current_user.perfil),
                "detalhes": f"Solicitação '{getattr(cancelada, 'titulo', '')}' cancelada.",
                "status": "SUCCESS",
            },
        )
        return _to_solicitacao_read(cancelada)
    except SolicitacaoNaoEncontradaError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        )
    except SolicitacaoBloqueadaError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        )
    except SolicitacaoPrazoInvalidoError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        )
