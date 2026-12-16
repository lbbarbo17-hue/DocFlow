import os
import uuid
from typing import AsyncGenerator, Callable, Optional
import httpx
from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from app.domain.enums import PerfilUsuario
from app.infrastructure.database.session import get_db_session
from app.infrastructure.database.audit import set_audit_context
from app.infrastructure.database.models.usuario import Usuario
from app.infrastructure.repositories.aluno_repository import SQLAlchemyAlunoRepository
from app.infrastructure.repositories.documento_repository import SQLAlchemyDocumentoRepository
from app.infrastructure.repositories.turma_repository import SQLAlchemyTurmaRepository
from app.infrastructure.repositories.usuario_repository import SQLAlchemyUsuarioRepository
from app.infrastructure.repositories.catalogo_repository import SQLAlchemyInstituicaoRepository, SQLAlchemyEmpresaRepository
from app.infrastructure.repositories.contrato_repository import SQLAlchemyContratoRepository
from app.infrastructure.repositories.solicitacao_repository import SQLAlchemySolicitacaoRepository
from app.infrastructure.repositories.assinatura_repository import SQLAlchemyAssinaturaCicloRepository
from app.infrastructure.repositories.acompanhamento_repository import SQLAlchemyObservacaoRepository
from app.application.services.storage_service import R2StorageService

SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "")

async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async for session in get_db_session():
        yield session

async def get_current_tenant_id(
    x_tenant_id: Optional[str] = Header(None, alias="X-Tenant-ID")
) -> uuid.UUID:
    if not x_tenant_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Header X-Tenant-ID e obrigatorio para isolamento multi-tenant."
        )
    try:
        tenant_uuid = uuid.UUID(x_tenant_id)
        set_audit_context(tenant_id=tenant_uuid)
        return tenant_uuid
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Header X-Tenant-ID invalido. Deve ser um UUID valido."
        )

async def get_aluno_repository(
    session: AsyncSession = Depends(get_db)
) -> SQLAlchemyAlunoRepository:
    return SQLAlchemyAlunoRepository(session)

async def get_documento_repository(
    session: AsyncSession = Depends(get_db)
) -> SQLAlchemyDocumentoRepository:
    return SQLAlchemyDocumentoRepository(session)

async def get_turma_repository(
    session: AsyncSession = Depends(get_db)
) -> SQLAlchemyTurmaRepository:
    return SQLAlchemyTurmaRepository(session)

async def get_usuario_repository(
    session: AsyncSession = Depends(get_db)
) -> SQLAlchemyUsuarioRepository:
    return SQLAlchemyUsuarioRepository(session)

async def get_instituicao_repository(
    session: AsyncSession = Depends(get_db)
) -> SQLAlchemyInstituicaoRepository:
    return SQLAlchemyInstituicaoRepository(session)

async def get_empresa_repository(
    session: AsyncSession = Depends(get_db)
) -> SQLAlchemyEmpresaRepository:
    return SQLAlchemyEmpresaRepository(session)

async def get_contrato_repository(
    session: AsyncSession = Depends(get_db)
) -> SQLAlchemyContratoRepository:
    return SQLAlchemyContratoRepository(session)


async def get_solicitacao_repository(
    session: AsyncSession = Depends(get_db)
) -> SQLAlchemySolicitacaoRepository:
    return SQLAlchemySolicitacaoRepository(session)


async def get_assinatura_repository(
    session: AsyncSession = Depends(get_db)
) -> SQLAlchemyAssinaturaCicloRepository:
    return SQLAlchemyAssinaturaCicloRepository(session)


async def get_observacao_repository(
    session: AsyncSession = Depends(get_db)
) -> SQLAlchemyObservacaoRepository:
    return SQLAlchemyObservacaoRepository(session)

async def get_current_user(
    authorization: Optional[str] = Header(None),
    user_repo: SQLAlchemyUsuarioRepository = Depends(get_usuario_repository)
) -> Optional[Usuario]:
    if not authorization or not authorization.startswith("Bearer "):
        return None

    token = authorization.split(" ")[1]
    if not SUPABASE_URL or not SUPABASE_ANON_KEY:
        return None

    url = f"{SUPABASE_URL}/auth/v1/user"
    headers = {
        "apikey": SUPABASE_ANON_KEY,
        "Authorization": f"Bearer {token}"
    }

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            res = await client.get(url, headers=headers)
            if res.status_code == 200:
                user_data = res.json()
                supabase_uid = uuid.UUID(user_data["id"])
                user = await user_repo.get_by_supabase_id(supabase_uid)
                if not user and "email" in user_data:
                    user = await user_repo.get_by_email(user_data["email"])
                if user:
                    set_audit_context(tenant_id=user.tenant_id, user_id=user.id)
                return user
    except Exception:
        pass
    return None

def get_storage_service() -> R2StorageService:
    return R2StorageService()


STAFF_ROLES = (PerfilUsuario.ADMIN, PerfilUsuario.COORDENADOR, PerfilUsuario.RH)


async def require_authenticated_user(
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Optional[Usuario] = Depends(get_current_user),
) -> Usuario:
    if not current_user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token de autenticacao invalido ou ausente.",
        )
    if current_user.tenant_id != tenant_id and current_user.perfil != PerfilUsuario.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Usuario nao pertence ao Tenant informado.",
        )
    return current_user


async def require_admin_user(
    current_user: Optional[Usuario] = Depends(get_current_user),
) -> Usuario:
    if not current_user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token de autenticacao invalido ou ausente.",
        )
    if current_user.perfil != PerfilUsuario.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permissao insuficiente. Acesso restrito a administradores.",
        )
    return current_user


def require_roles(*allowed_roles: PerfilUsuario) -> Callable[..., Usuario]:
    async def _role_guard(
        current_user: Usuario = Depends(require_authenticated_user),
    ) -> Usuario:
        if current_user.perfil not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Permissao insuficiente para executar esta operacao.",
            )
        return current_user

    return _role_guard
