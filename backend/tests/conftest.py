import uuid
from typing import AsyncGenerator
import pytest
import pytest_asyncio
import httpx
from app.main import app
from app.domain.enums import PerfilUsuario
from app.infrastructure.api.dependencies import get_current_user
from app.infrastructure.database.models.usuario import Usuario


@pytest.fixture
def sample_tenant_id() -> uuid.UUID:
    return uuid.UUID("11111111-1111-1111-1111-111111111111")


@pytest.fixture
def auth_headers(sample_tenant_id: uuid.UUID) -> dict:
    return {
        "X-Tenant-ID": str(sample_tenant_id),
        "Content-Type": "application/json",
    }


@pytest.fixture
def default_coordinator_user(sample_tenant_id: uuid.UUID) -> Usuario:
    user = Usuario()
    user.id = uuid.UUID("22222222-2222-2222-2222-222222222222")
    user.tenant_id = sample_tenant_id
    user.email = "coord@docflow.test"
    user.nome = "Coordenador Teste"
    user.perfil = PerfilUsuario.COORDENADOR
    user.ativo = True
    return user


@pytest_asyncio.fixture
async def async_client(
    default_coordinator_user: Usuario,
) -> AsyncGenerator[httpx.AsyncClient, None]:
    app.dependency_overrides[get_current_user] = lambda: default_coordinator_user
    transport = httpx.ASGITransport(app=app)
    try:
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            yield client
    finally:
        app.dependency_overrides.pop(get_current_user, None)
