import uuid
from typing import List
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, status
from app.domain.enums import PerfilUsuario
from app.domain.schemas.usuario import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    TokenResponse,
    UpdateProfileRequest,
    UsuarioAdminUpdate,
    UsuarioCreate,
    UsuarioRead,
)
from app.infrastructure.database.audit import record_audit_if_session
from app.infrastructure.database.models.usuario import Usuario
from app.infrastructure.repositories.usuario_repository import SQLAlchemyUsuarioRepository
from app.infrastructure.repositories.aluno_repository import SQLAlchemyAlunoRepository
from app.application.services.auth_service import SupabaseAuthService
from app.infrastructure.api.dependencies import (
    STAFF_ROLES,
    get_usuario_repository,
    get_aluno_repository,
    get_current_user,
    get_storage_service,
    get_current_tenant_id,
    require_authenticated_user,
    require_roles,
)
from app.application.services.file_validator import compute_file_hash_and_size
from app.application.services.storage_service import R2StorageService

router = APIRouter(prefix="/auth", tags=["Autenticação"])

@router.post("/register", response_model=UsuarioRead, status_code=status.HTTP_201_CREATED)
async def register(
    user_in: UsuarioCreate,
    current_user: Usuario = Depends(require_roles(*STAFF_ROLES)),
    user_repo: SQLAlchemyUsuarioRepository = Depends(get_usuario_repository),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository)
):
    if user_in.perfil != PerfilUsuario.ESTUDANTE and current_user.perfil != PerfilUsuario.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Somente administradores podem cadastrar coordenadores ou administradores.",
        )
    existing = await user_repo.get_by_email(user_in.email)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ja existe um usuario cadastrado com este e-mail."
        )

    if user_in.perfil != PerfilUsuario.ESTUDANTE:
        aluno_existente = await aluno_repo.get_by_email(email=user_in.email, tenant_id=user_in.tenant_id)
        if aluno_existente:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Este e-mail ja esta registrado como aluno aprendiz ou estagiario. Um mesmo e-mail nao pode pertencer a aluno e usuario simultaneamente."
            )

    supabase_uid = None
    if user_in.senha:
        supabase_uid = await SupabaseAuthService.signup(user_in.email, user_in.senha)

    novo_usuario = Usuario(
        tenant_id=user_in.tenant_id,
        instituicao_id=user_in.instituicao_id,
        empresa_id=user_in.empresa_id,
        email=user_in.email,
        nome=user_in.nome,
        perfil=user_in.perfil,
        supabase_user_id=supabase_uid or user_in.supabase_user_id
    )

    return await user_repo.create(novo_usuario)

@router.post("/login", response_model=TokenResponse, status_code=status.HTTP_200_OK)
async def login(
    credentials: LoginRequest,
    user_repo: SQLAlchemyUsuarioRepository = Depends(get_usuario_repository)
):
    user = await user_repo.get_by_email(credentials.email)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="E-mail ou senha inválidos."
        )

    auth_data = await SupabaseAuthService.login(credentials.email, credentials.senha)
    access_token = auth_data.get("access_token", "")

    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        user=user
    )

@router.get("/me", response_model=UsuarioRead, status_code=status.HTTP_200_OK)
async def get_me(
    current_user: Usuario = Depends(get_current_user)
):
    if not current_user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token de autenticacao invalido ou ausente."
        )
    return current_user

@router.get("/users", response_model=List[UsuarioRead], status_code=status.HTTP_200_OK)
async def list_users(
    skip: int = 0,
    limit: int = 100,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    _: Usuario = Depends(require_roles(*STAFF_ROLES)),
    user_repo: SQLAlchemyUsuarioRepository = Depends(get_usuario_repository)
):
    return await user_repo.list_all(tenant_id=tenant_id, skip=skip, limit=limit)


@router.patch("/users/{user_id}", response_model=UsuarioRead, status_code=status.HTTP_200_OK)
async def update_user_admin(
    user_id: uuid.UUID,
    payload: UsuarioAdminUpdate,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_roles(PerfilUsuario.ADMIN)),
    user_repo: SQLAlchemyUsuarioRepository = Depends(get_usuario_repository),
):
    target = await user_repo.get_by_id(entity_id=user_id, tenant_id=tenant_id)
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuário não encontrado neste Tenant.",
        )

    if target.id == current_user.id and payload.ativo is False:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Não é possível desativar a própria conta de administrador.",
        )

    update_data = payload.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        if field == "nome" and isinstance(value, str):
            setattr(target, field, value.strip())
        else:
            setattr(target, field, value)

    atualizado = await user_repo.update(target)
    await record_audit_if_session(
        session_or_repo=user_repo,
        action="USER_UPDATED",
        resource_type="Usuário",
        resource_id=atualizado.id,
        tenant_id=tenant_id,
        user_id=current_user.id,
        detalhes={
            "userNome": current_user.nome,
            "userRole": current_user.perfil.value if hasattr(current_user.perfil, "value") else str(current_user.perfil),
            "detalhes": f"Usuário atualizado: {atualizado.nome} ({atualizado.email}).",
            "status": "SUCCESS",
        },
    )
    return atualizado


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user_admin(
    user_id: uuid.UUID,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_roles(PerfilUsuario.ADMIN)),
    user_repo: SQLAlchemyUsuarioRepository = Depends(get_usuario_repository),
):
    if user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Não é possível excluir a própria conta de administrador.",
        )

    target = await user_repo.get_by_id(entity_id=user_id, tenant_id=tenant_id)
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuário não encontrado neste Tenant.",
        )

    supabase_uid = target.supabase_user_id
    target_email = target.email
    removido = await user_repo.delete(entity_id=user_id, tenant_id=tenant_id)
    if not removido:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuário não encontrado neste Tenant.",
        )

    if supabase_uid:
        await SupabaseAuthService.delete_user(supabase_uid)

    await record_audit_if_session(
        session_or_repo=user_repo,
        action="USER_DELETED",
        resource_type="Usuário",
        resource_id=user_id,
        tenant_id=tenant_id,
        user_id=current_user.id,
        detalhes={
            "userNome": current_user.nome,
            "userRole": current_user.perfil.value if hasattr(current_user.perfil, "value") else str(current_user.perfil),
            "detalhes": f"Usuário removido: {target_email}.",
            "status": "SUCCESS",
        },
    )
    return None


@router.post("/me/avatar", response_model=UsuarioRead, status_code=status.HTTP_200_OK)
async def upload_my_avatar(
    file: UploadFile = File(...),
    current_user: Usuario = Depends(get_current_user),
    user_repo: SQLAlchemyUsuarioRepository = Depends(get_usuario_repository),
    storage_service: R2StorageService = Depends(get_storage_service)
):
    if not current_user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token de autenticacao invalido ou ausente."
        )

    content = await file.read()
    try:
        sha256_hash, _, mime_type = compute_file_hash_and_size(content)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc)
        )

    if mime_type not in ["image/jpeg", "image/png"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Foto de perfil deve ser imagem JPEG ou PNG."
        )

    ext = "jpg" if mime_type == "image/jpeg" else "png"
    storage_path = f"tenants/{current_user.tenant_id}/usuarios/{current_user.id}/avatar_{sha256_hash[:8]}.{ext}"

    storage_service.upload_file(
        file_bytes=content,
        file_path=storage_path,
        content_type=mime_type
    )

    current_user.avatar_path = storage_path
    return await user_repo.update(current_user)

@router.get("/me/avatar-url", status_code=status.HTTP_200_OK)
async def get_my_avatar_url(
    current_user: Usuario = Depends(get_current_user),
    storage_service: R2StorageService = Depends(get_storage_service)
):
    if not current_user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token de autenticacao invalido ou ausente."
        )

    if not current_user.avatar_path:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuario nao possui foto de perfil."
        )

    url = storage_service.generate_download_url(file_path=current_user.avatar_path)
    return {"avatar_url": url}


@router.post("/forgot-password", status_code=status.HTTP_200_OK)
async def forgot_password(payload: ForgotPasswordRequest):
    await SupabaseAuthService.recover_password(payload.email)
    return {
        "message": "Se o e-mail estiver cadastrado, enviaremos as instruções de recuperação."
    }


@router.patch("/me", response_model=UsuarioRead, status_code=status.HTTP_200_OK)
async def update_me(
    payload: UpdateProfileRequest,
    current_user: Usuario = Depends(require_authenticated_user),
    user_repo: SQLAlchemyUsuarioRepository = Depends(get_usuario_repository),
):
    if payload.nome is not None:
        current_user.nome = payload.nome.strip()
    atualizado = await user_repo.update(current_user)
    await record_audit_if_session(
        session_or_repo=user_repo,
        action="USER_PROFILE_UPDATED",
        resource_type="Perfil",
        resource_id=atualizado.id,
        tenant_id=atualizado.tenant_id,
        user_id=atualizado.id,
        detalhes={
            "userNome": atualizado.nome,
            "userRole": atualizado.perfil.value if hasattr(atualizado.perfil, "value") else str(atualizado.perfil),
            "detalhes": f"Perfil atualizado por {atualizado.nome}.",
            "status": "SUCCESS",
        },
    )
    return atualizado


@router.post("/me/password", status_code=status.HTTP_200_OK)
async def change_my_password(
    payload: ChangePasswordRequest,
    current_user: Usuario = Depends(require_authenticated_user),
    user_repo: SQLAlchemyUsuarioRepository = Depends(get_usuario_repository),
):
    await SupabaseAuthService.change_password(
        email=current_user.email,
        current_password=payload.senha_atual,
        new_password=payload.nova_senha,
    )
    await record_audit_if_session(
        session_or_repo=user_repo,
        action="USER_PASSWORD_CHANGED",
        resource_type="Credenciais",
        resource_id=current_user.id,
        tenant_id=current_user.tenant_id,
        user_id=current_user.id,
        detalhes={
            "userNome": current_user.nome,
            "userRole": current_user.perfil.value if hasattr(current_user.perfil, "value") else str(current_user.perfil),
            "detalhes": f"Senha alterada com sucesso para {current_user.nome}.",
            "status": "SUCCESS",
        },
    )
    return {"message": "Senha alterada com sucesso."}
