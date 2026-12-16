import uuid
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from app.application.acompanhamento.use_cases import (
    ListarObservacoesAlunoUseCase,
    RegistrarObservacaoUseCase,
)
from app.domain.enums import PerfilUsuario
from app.domain.schemas.acompanhamento import ObservacaoCreate, ObservacaoRead
from app.domain.vinculos.exceptions import EntidadeVinculoNaoEncontradaError
from app.infrastructure.api.dependencies import (
    STAFF_ROLES,
    get_aluno_repository,
    get_current_tenant_id,
    get_observacao_repository,
    require_authenticated_user,
    require_roles,
)
from app.infrastructure.database.models.usuario import Usuario
from app.infrastructure.repositories.acompanhamento_repository import (
    SQLAlchemyObservacaoRepository,
)
from app.infrastructure.repositories.aluno_repository import SQLAlchemyAlunoRepository

router = APIRouter(prefix="/acompanhamento", tags=["Observações e Ocorrências"])


@router.post("/observacoes", response_model=ObservacaoRead, status_code=status.HTTP_201_CREATED)
async def create_observacao(
    payload: ObservacaoCreate,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_roles(*STAFF_ROLES)),
    obs_repo: SQLAlchemyObservacaoRepository = Depends(get_observacao_repository),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
):
    use_case = RegistrarObservacaoUseCase(obs_repo=obs_repo, aluno_repo=aluno_repo)
    try:
        return await use_case.execute(
            tenant_id=tenant_id,
            payload=payload,
            autor=current_user,
        )
    except EntidadeVinculoNaoEncontradaError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))


@router.get("/observacoes/aluno/{aluno_id}", response_model=List[ObservacaoRead], status_code=status.HTTP_200_OK)
async def list_observacoes_aluno(
    aluno_id: uuid.UUID,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    obs_repo: SQLAlchemyObservacaoRepository = Depends(get_observacao_repository),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
):
    if current_user.perfil == PerfilUsuario.ESTUDANTE:
        aluno = await aluno_repo.get_by_id(entity_id=aluno_id, tenant_id=tenant_id)
        if not aluno or aluno.email.lower() != current_user.email.lower():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Estudante so pode visualizar suas proprias observacoes.",
            )
    use_case = ListarObservacoesAlunoUseCase(obs_repo=obs_repo)
    return await use_case.execute(aluno_id=aluno_id, tenant_id=tenant_id)
