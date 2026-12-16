import uuid
from typing import List
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from app.application.assinaturas.use_cases import (
    AnexarRegistroFisicoCicloUseCase,
    CriarCicloAssinaturaUseCase,
    RegistrarAssinaturaPapelUseCase,
)
from app.domain.assinaturas.policies import (
    AssinaturaInvalidaError,
    AssinaturaNaoEncontradaError,
)
from app.domain.enums import PerfilUsuario
from app.domain.schemas.assinatura import (
    AssinaturaCicloCreate,
    AssinaturaCicloRead,
    AssinaturaPapelAction,
)
from app.infrastructure.api.dependencies import (
    STAFF_ROLES,
    get_aluno_repository,
    get_assinatura_repository,
    get_current_tenant_id,
    get_documento_repository,
    get_storage_service,
    require_authenticated_user,
    require_roles,
)
from app.application.services.storage_service import R2StorageService
from app.infrastructure.database.models.usuario import Usuario
from app.infrastructure.repositories.aluno_repository import SQLAlchemyAlunoRepository
from app.infrastructure.repositories.assinatura_repository import (
    SQLAlchemyAssinaturaCicloRepository,
)
from app.infrastructure.repositories.documento_repository import SQLAlchemyDocumentoRepository

router = APIRouter(prefix="/assinaturas-ciclo", tags=["Assinaturas Digitais"])


@router.post("", response_model=AssinaturaCicloRead, status_code=status.HTTP_201_CREATED)
async def create_ciclo_assinatura(
    payload: AssinaturaCicloCreate,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_roles(*STAFF_ROLES)),
    ciclo_repo: SQLAlchemyAssinaturaCicloRepository = Depends(get_assinatura_repository),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
):
    use_case = CriarCicloAssinaturaUseCase(ciclo_repo=ciclo_repo, aluno_repo=aluno_repo)
    try:
        return await use_case.execute(
            tenant_id=tenant_id,
            payload=payload,
            criador_nome=current_user.nome,
        )
    except AssinaturaNaoEncontradaError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))


@router.get("", response_model=List[AssinaturaCicloRead], status_code=status.HTTP_200_OK)
async def list_ciclos_assinatura(
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    ciclo_repo: SQLAlchemyAssinaturaCicloRepository = Depends(get_assinatura_repository),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
):
    if current_user.perfil == PerfilUsuario.ESTUDANTE:
        aluno = await aluno_repo.get_by_email(email=current_user.email, tenant_id=tenant_id)
        if not aluno:
            return []
        return await ciclo_repo.list_by_aluno(aluno_id=aluno.id, tenant_id=tenant_id)
    return await ciclo_repo.list_all(tenant_id=tenant_id)


@router.get("/aluno/{aluno_id}", response_model=List[AssinaturaCicloRead], status_code=status.HTTP_200_OK)
async def list_ciclos_aluno(
    aluno_id: uuid.UUID,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    ciclo_repo: SQLAlchemyAssinaturaCicloRepository = Depends(get_assinatura_repository),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
):
    if current_user.perfil == PerfilUsuario.ESTUDANTE:
        aluno = await aluno_repo.get_by_id(entity_id=aluno_id, tenant_id=tenant_id)
        if not aluno or aluno.email.lower() != current_user.email.lower():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Estudante so pode acessar os proprios ciclos de assinatura.",
            )
    return await ciclo_repo.list_by_aluno(aluno_id=aluno_id, tenant_id=tenant_id)


@router.post("/{ciclo_id}/assinar", response_model=AssinaturaCicloRead, status_code=status.HTTP_200_OK)
async def assinar_papel_ciclo(
    ciclo_id: uuid.UUID,
    payload: AssinaturaPapelAction,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    ciclo_repo: SQLAlchemyAssinaturaCicloRepository = Depends(get_assinatura_repository),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
):
    if current_user.perfil == PerfilUsuario.ESTUDANTE:
        ciclo = await ciclo_repo.get_by_id(entity_id=ciclo_id, tenant_id=tenant_id)
        if not ciclo:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Ciclo de assinatura nao encontrado.",
            )
        aluno = await aluno_repo.get_by_id(entity_id=ciclo.aluno_id, tenant_id=tenant_id)
        if not aluno or aluno.email.lower() != current_user.email.lower():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Estudante so pode assinar o proprio documento.",
            )

    use_case = RegistrarAssinaturaPapelUseCase(ciclo_repo=ciclo_repo)
    try:
        return await use_case.execute(
            ciclo_id=ciclo_id,
            tenant_id=tenant_id,
            payload=payload,
            current_user=current_user,
        )
    except AssinaturaNaoEncontradaError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except AssinaturaInvalidaError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        )


@router.post("/{ciclo_id}/anexo-fisico", response_model=AssinaturaCicloRead, status_code=status.HTTP_200_OK)
async def anexar_registro_fisico_ciclo(
    ciclo_id: uuid.UUID,
    file: UploadFile = File(...),
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    ciclo_repo: SQLAlchemyAssinaturaCicloRepository = Depends(get_assinatura_repository),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
    doc_repo: SQLAlchemyDocumentoRepository = Depends(get_documento_repository),
    storage_service: R2StorageService = Depends(get_storage_service),
):
    if current_user.perfil == PerfilUsuario.ESTUDANTE:
        ciclo = await ciclo_repo.get_by_id(entity_id=ciclo_id, tenant_id=tenant_id)
        if not ciclo:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Ciclo de assinatura nao encontrado.",
            )
        aluno = await aluno_repo.get_by_id(entity_id=ciclo.aluno_id, tenant_id=tenant_id)
        if not aluno or aluno.email.lower() != current_user.email.lower():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Estudante so pode anexar registro fisico ao proprio ciclo.",
            )

    content = await file.read()
    use_case = AnexarRegistroFisicoCicloUseCase(
        ciclo_repo=ciclo_repo,
        doc_repo=doc_repo,
        storage_service=storage_service,
    )
    try:
        return await use_case.execute(
            ciclo_id=ciclo_id,
            tenant_id=tenant_id,
            file_bytes=content,
            filename=file.filename or "registro_fisico.pdf",
            ator_nome=current_user.nome,
        )
    except AssinaturaNaoEncontradaError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
