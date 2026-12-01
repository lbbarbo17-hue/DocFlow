import uuid
from unittest.mock import AsyncMock, MagicMock
import pytest
import httpx
from app.main import app
from app.domain.enums import PerfilUsuario
from app.infrastructure.api.dependencies import (
    get_aluno_repository,
    get_current_user,
    get_documento_repository,
)
from app.infrastructure.database.models.usuario import Usuario


def _make_user(perfil: PerfilUsuario, tenant_id: uuid.UUID, email: str = "user@docflow.test") -> Usuario:
    user = Usuario()
    user.id = uuid.uuid4()
    user.tenant_id = tenant_id
    user.email = email
    user.nome = "Usuario Teste"
    user.perfil = perfil
    user.ativo = True
    return user


@pytest.mark.asyncio
async def test_unauthenticated_request_returns_401(
    async_client: httpx.AsyncClient,
    auth_headers: dict,
):
    app.dependency_overrides[get_current_user] = lambda: None
    try:
        res_alunos = await async_client.get("/api/v1/alunos", headers=auth_headers)
        assert res_alunos.status_code == 401

        res_validate = await async_client.post(
            f"/api/v1/documentos/{uuid.uuid4()}/validate",
            json={"status": "APROVADO"},
            headers=auth_headers,
        )
        assert res_validate.status_code == 401
    finally:
        app.dependency_overrides.pop(get_current_user, None)


@pytest.mark.asyncio
async def test_cross_tenant_user_returns_403(
    async_client: httpx.AsyncClient,
    auth_headers: dict,
):
    other_tenant_coord = _make_user(PerfilUsuario.COORDENADOR, tenant_id=uuid.uuid4())
    app.dependency_overrides[get_current_user] = lambda: other_tenant_coord
    try:
        res = await async_client.get("/api/v1/alunos", headers=auth_headers)
        assert res.status_code == 403
        assert "Tenant" in res.json()["detail"]
    finally:
        app.dependency_overrides.pop(get_current_user, None)


@pytest.mark.asyncio
async def test_estudante_cannot_validate_documento_or_create_aluno(
    async_client: httpx.AsyncClient,
    sample_tenant_id: uuid.UUID,
    auth_headers: dict,
):
    estudante = _make_user(PerfilUsuario.ESTUDANTE, tenant_id=sample_tenant_id, email="aluno@docflow.test")
    app.dependency_overrides[get_current_user] = lambda: estudante
    app.dependency_overrides[get_documento_repository] = lambda: AsyncMock()
    try:
        res_validate = await async_client.post(
            f"/api/v1/documentos/{uuid.uuid4()}/validate",
            json={"status": "APROVADO"},
            headers=auth_headers,
        )
        assert res_validate.status_code == 403

        res_create = await async_client.post(
            "/api/v1/alunos",
            json={
                "nome": "Outro Aluno",
                "cpf": "11144477735",
                "email": "outro@docflow.test",
                "matricula": "MAT-999",
            },
            headers=auth_headers,
        )
        assert res_create.status_code == 403
    finally:
        app.dependency_overrides.pop(get_current_user, None)
        app.dependency_overrides.pop(get_documento_repository, None)


@pytest.mark.asyncio
async def test_estudante_cannot_read_another_estudante(
    async_client: httpx.AsyncClient,
    sample_tenant_id: uuid.UUID,
    auth_headers: dict,
):
    estudante = _make_user(PerfilUsuario.ESTUDANTE, tenant_id=sample_tenant_id, email="meu@docflow.test")
    outro_aluno = MagicMock()
    outro_aluno.email = "terceiro@docflow.test"

    mock_repo = AsyncMock()
    mock_repo.get_by_id.return_value = outro_aluno

    app.dependency_overrides[get_current_user] = lambda: estudante
    app.dependency_overrides[get_aluno_repository] = lambda: mock_repo
    try:
        res = await async_client.get(f"/api/v1/alunos/{uuid.uuid4()}", headers=auth_headers)
        assert res.status_code == 403
    finally:
        app.dependency_overrides.pop(get_current_user, None)
        app.dependency_overrides.pop(get_aluno_repository, None)
