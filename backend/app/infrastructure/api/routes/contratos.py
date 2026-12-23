import uuid
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Query, status
from app.domain.enums import PerfilUsuario
from app.domain.schemas.contrato import ContratoCreate, ContratoUpdate, ContratoRead
from app.infrastructure.database.audit import record_audit_if_session
from app.infrastructure.database.models.contrato import Contrato
from app.infrastructure.database.models.usuario import Usuario
from app.infrastructure.repositories.contrato_repository import SQLAlchemyContratoRepository
from app.infrastructure.repositories.aluno_repository import SQLAlchemyAlunoRepository
from app.infrastructure.repositories.catalogo_repository import (
    SQLAlchemyEmpresaRepository,
    SQLAlchemyInstituicaoRepository,
)
from app.infrastructure.api.dependencies import (
    STAFF_ROLES,
    get_current_tenant_id,
    get_contrato_repository,
    get_aluno_repository,
    get_empresa_repository,
    get_instituicao_repository,
    require_authenticated_user,
    require_roles,
)

router = APIRouter(prefix="/contratos", tags=["Contratos"])


async def _ensure_contrato_aluno_access(
    current_user: Usuario,
    aluno_id: uuid.UUID,
    tenant_id: uuid.UUID,
    aluno_repo: SQLAlchemyAlunoRepository,
) -> None:
    if current_user.perfil != PerfilUsuario.ESTUDANTE:
        return
    aluno = await aluno_repo.get_by_id(entity_id=aluno_id, tenant_id=tenant_id)
    if not aluno or aluno.email.lower() != current_user.email.lower():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Estudante so pode acessar seus proprios contratos.",
        )


@router.post("", response_model=ContratoRead, status_code=status.HTTP_201_CREATED)
async def create_contrato(
    payload: ContratoCreate,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_roles(*STAFF_ROLES)),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
    contrato_repo: SQLAlchemyContratoRepository = Depends(get_contrato_repository),
    empresa_repo: SQLAlchemyEmpresaRepository = Depends(get_empresa_repository),
    instituicao_repo: SQLAlchemyInstituicaoRepository = Depends(get_instituicao_repository),
):
    aluno = await aluno_repo.get_by_id(entity_id=payload.aluno_id, tenant_id=tenant_id)
    if not aluno:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Aluno nao encontrado neste Tenant."
        )

    if payload.empresa_id:
        emp = await empresa_repo.get_by_id(entity_id=payload.empresa_id, tenant_id=tenant_id)
        if not emp:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Empresa concedente nao encontrada neste Tenant."
            )

    if payload.instituicao_id:
        inst = await instituicao_repo.get_by_id(entity_id=payload.instituicao_id, tenant_id=tenant_id)
        if not inst:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Instituicao de ensino nao encontrada neste Tenant."
            )

    existing_numero = await contrato_repo.get_by_numero(numero_contrato=payload.numero_contrato, tenant_id=tenant_id)
    if existing_numero:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ja existe um Contrato com este numero neste Tenant."
        )

    novo_contrato = Contrato(
        tenant_id=tenant_id,
        aluno_id=payload.aluno_id,
        empresa_id=payload.empresa_id if payload.empresa_id is not None else aluno.empresa_id,
        instituicao_id=payload.instituicao_id if payload.instituicao_id is not None else aluno.instituicao_id,
        numero_contrato=payload.numero_contrato,
        tipo_vinculo=payload.tipo_vinculo or aluno.tipo_vinculo,
        etapa=payload.etapa,
        observacoes_contratacao=payload.observacoes_contratacao,
        data_inicio=payload.data_inicio,
        data_fim=payload.data_fim,
        valor_bolsa=payload.valor_bolsa
    )

    criado = await contrato_repo.create(novo_contrato)
    await record_audit_if_session(
        session=getattr(contrato_repo, "session", None),
        action="CONTRACT_CREATED",
        resource_type="Contrato",
        resource_id=getattr(criado, "id", None),
        tenant_id=tenant_id,
        user_id=current_user.id,
        detalhes={
            "userNome": current_user.nome,
            "userRole": current_user.perfil.value if hasattr(current_user.perfil, "value") else str(current_user.perfil),
            "detalhes": f"Contrato registrado: {payload.numero_contrato}.",
            "status": "SUCCESS",
        },
    )
    return criado

@router.get("", response_model=List[ContratoRead], status_code=status.HTTP_200_OK)
async def list_contratos(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
    contrato_repo: SQLAlchemyContratoRepository = Depends(get_contrato_repository)
):
    if current_user.perfil == PerfilUsuario.ESTUDANTE:
        aluno = await aluno_repo.get_by_email(email=current_user.email, tenant_id=tenant_id)
        if not aluno:
            return []
        return await contrato_repo.list_by_aluno(aluno_id=aluno.id, tenant_id=tenant_id)
    return await contrato_repo.list_all(tenant_id=tenant_id, skip=skip, limit=limit)

@router.get("/aluno/{aluno_id}", response_model=List[ContratoRead], status_code=status.HTTP_200_OK)
async def list_contratos_por_aluno(
    aluno_id: uuid.UUID,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
    contrato_repo: SQLAlchemyContratoRepository = Depends(get_contrato_repository)
):
    await _ensure_contrato_aluno_access(current_user, aluno_id, tenant_id, aluno_repo)
    return await contrato_repo.list_by_aluno(aluno_id=aluno_id, tenant_id=tenant_id)

@router.get("/{contrato_id}", response_model=ContratoRead, status_code=status.HTTP_200_OK)
async def get_contrato(
    contrato_id: uuid.UUID,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
    contrato_repo: SQLAlchemyContratoRepository = Depends(get_contrato_repository)
):
    contrato = await contrato_repo.get_by_id(entity_id=contrato_id, tenant_id=tenant_id)
    if not contrato:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Contrato nao encontrado."
        )
    await _ensure_contrato_aluno_access(current_user, contrato.aluno_id, tenant_id, aluno_repo)
    return contrato

@router.patch("/{contrato_id}", response_model=ContratoRead, status_code=status.HTTP_200_OK)
async def update_contrato(
    contrato_id: uuid.UUID,
    payload: ContratoUpdate,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_roles(*STAFF_ROLES)),
    contrato_repo: SQLAlchemyContratoRepository = Depends(get_contrato_repository)
):
    contrato = await contrato_repo.get_by_id(entity_id=contrato_id, tenant_id=tenant_id)
    if not contrato:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Contrato nao encontrado."
        )

    update_data = payload.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(contrato, field, value)

    if contrato.data_inicio > contrato.data_fim:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Data de inicio nao pode ser posterior a data de termino."
        )

    atualizado = await contrato_repo.update(contrato)
    await record_audit_if_session(
        session=getattr(contrato_repo, "session", None),
        action="CONTRACT_UPDATED",
        resource_type="Contrato",
        resource_id=getattr(atualizado, "id", contrato_id),
        tenant_id=tenant_id,
        user_id=current_user.id,
        detalhes={
            "userNome": current_user.nome,
            "userRole": current_user.perfil.value if hasattr(current_user.perfil, "value") else str(current_user.perfil),
            "detalhes": f"Contrato atualizado: {getattr(atualizado, 'numero_contrato', contrato_id)}.",
            "status": "SUCCESS",
        },
    )
    return atualizado

@router.delete("/{contrato_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_contrato(
    contrato_id: uuid.UUID,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_roles(*STAFF_ROLES)),
    contrato_repo: SQLAlchemyContratoRepository = Depends(get_contrato_repository)
):
    removido = await contrato_repo.delete(entity_id=contrato_id, tenant_id=tenant_id)
    if not removido:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Contrato nao encontrado."
        )
    await record_audit_if_session(
        session=getattr(contrato_repo, "session", None),
        action="CONTRACT_DELETED",
        resource_type="Contrato",
        resource_id=contrato_id,
        tenant_id=tenant_id,
        user_id=current_user.id,
        detalhes={
            "userNome": current_user.nome,
            "userRole": current_user.perfil.value if hasattr(current_user.perfil, "value") else str(current_user.perfil),
            "detalhes": f"Contrato removido (ID {contrato_id}).",
            "status": "SUCCESS",
        },
    )
    return None
