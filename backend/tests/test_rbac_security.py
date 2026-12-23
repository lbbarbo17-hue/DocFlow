import uuid
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock
import pytest
import httpx
from app.main import app
from app.domain.enums import PerfilUsuario
from app.infrastructure.api.dependencies import (
    get_aluno_repository,
    get_current_user,
    get_db,
    get_documento_repository,
    get_empresa_repository,
    get_storage_service,
    get_usuario_repository,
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


@pytest.mark.asyncio
async def test_estudante_cannot_create_audit_log(
    async_client: httpx.AsyncClient,
    sample_tenant_id: uuid.UUID,
    auth_headers: dict,
):
    estudante = _make_user(PerfilUsuario.ESTUDANTE, tenant_id=sample_tenant_id, email="aluno@docflow.test")
    mock_db = AsyncMock()
    app.dependency_overrides[get_current_user] = lambda: estudante
    app.dependency_overrides[get_db] = lambda: mock_db
    try:
        res = await async_client.post(
            "/api/v1/auditoria",
            json={
                "action": "FORGED_ACTION",
                "resource_type": "Documento",
                "user_id": str(uuid.uuid4()),
            },
            headers=auth_headers,
        )
        assert res.status_code == 403
    finally:
        app.dependency_overrides.pop(get_current_user, None)
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_login_nonexistent_email_returns_401_generic(
    async_client: httpx.AsyncClient,
):
    mock_user_repo = AsyncMock()
    mock_user_repo.get_by_email.return_value = None
    app.dependency_overrides[get_usuario_repository] = lambda: mock_user_repo
    try:
        res = await async_client.post(
            "/api/v1/auth/login",
            json={"email": "naoexiste@docflow.com.br", "senha": "Password123!"},
        )
        assert res.status_code == 401
        assert res.json()["detail"] == "E-mail ou senha inválidos."
    finally:
        app.dependency_overrides.pop(get_usuario_repository, None)


@pytest.mark.asyncio
async def test_list_empresas_returns_200_with_legacy_cnpj(
    async_client: httpx.AsyncClient,
    sample_tenant_id: uuid.UUID,
    auth_headers: dict,
):
    now = datetime.now(timezone.utc)
    empresa = MagicMock()
    empresa.id = uuid.uuid4()
    empresa.tenant_id = sample_tenant_id
    empresa.razao_social = "TechCorp Legada"
    empresa.nome_fantasia = "TechCorp"
    empresa.cnpj = "12.345.678/0001-90"
    empresa.cidade = "Sao Paulo/SP"
    empresa.ramo_atividade = "Tecnologia"
    empresa.ativo = True
    empresa.created_at = now
    empresa.updated_at = now

    mock_repo = AsyncMock()
    mock_repo.list_all.return_value = [empresa]
    app.dependency_overrides[get_empresa_repository] = lambda: mock_repo
    try:
        res = await async_client.get("/api/v1/empresas", headers=auth_headers)
        assert res.status_code == 200
        assert res.json()[0]["cnpj"] == "12.345.678/0001-90"
    finally:
        app.dependency_overrides.pop(get_empresa_repository, None)


@pytest.mark.asyncio
async def test_forgot_password_returns_generic_message(
    async_client: httpx.AsyncClient,
    monkeypatch,
):
    from app.application.services.auth_service import SupabaseAuthService

    async def fake_recover(email: str):
        return None

    monkeypatch.setattr(SupabaseAuthService, "recover_password", fake_recover)
    res = await async_client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "qualquer@docflow.com.br"},
    )
    assert res.status_code == 200
    assert "Se o e-mail estiver cadastrado" in res.json()["message"]


@pytest.mark.asyncio
async def test_update_me_and_change_password(
    async_client: httpx.AsyncClient,
    sample_tenant_id: uuid.UUID,
    auth_headers: dict,
    monkeypatch,
):
    from app.application.services.auth_service import SupabaseAuthService

    now = datetime.now(timezone.utc)
    user = _make_user(PerfilUsuario.COORDENADOR, tenant_id=sample_tenant_id, email="coord@docflow.com.br")
    user.created_at = now
    user.updated_at = now
    mock_user_repo = AsyncMock()
    mock_user_repo.session = MagicMock()
    mock_user_repo.update.side_effect = lambda u: u

    async def fake_change(email: str, current_password: str, new_password: str):
        assert current_password == "Antiga@123"
        assert new_password == "Nova@1234"
        return None

    monkeypatch.setattr(SupabaseAuthService, "change_password", fake_change)
    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_usuario_repository] = lambda: mock_user_repo
    try:
        res_patch = await async_client.patch(
            "/api/v1/auth/me",
            json={"nome": "Coord Atualizado"},
            headers=auth_headers,
        )
        assert res_patch.status_code == 200
        assert res_patch.json()["nome"] == "Coord Atualizado"

        res_pwd = await async_client.post(
            "/api/v1/auth/me/password",
            json={"senha_atual": "Antiga@123", "nova_senha": "Nova@1234"},
            headers=auth_headers,
        )
        assert res_pwd.status_code == 200
        assert res_pwd.json()["message"] == "Senha alterada com sucesso."
    finally:
        app.dependency_overrides.pop(get_current_user, None)
        app.dependency_overrides.pop(get_usuario_repository, None)


@pytest.mark.asyncio
async def test_documento_download_url_redacted_flag(
    async_client: httpx.AsyncClient,
    sample_tenant_id: uuid.UUID,
    auth_headers: dict,
):
    doc = MagicMock()
    doc.id = uuid.uuid4()
    doc.aluno_id = uuid.uuid4()
    doc.storage_path = "tenants/t/alunos/a/doc.pdf"

    mock_doc_repo = AsyncMock()
    mock_doc_repo.get_by_id.return_value = doc
    mock_storage = MagicMock()
    mock_storage.generate_download_url.return_value = "https://storage.local/signed"

    app.dependency_overrides[get_documento_repository] = lambda: mock_doc_repo
    app.dependency_overrides[get_storage_service] = lambda: mock_storage
    try:
        r_red = await async_client.get(
            f"/api/v1/documentos/{doc.id}/download-url?redacted=true",
            headers=auth_headers,
        )
        assert r_red.status_code == 200
        assert r_red.json()["redacted"] is True
        assert r_red.json()["download_url"] == "https://storage.local/signed"

        r_full = await async_client.get(
            f"/api/v1/documentos/{doc.id}/download-url?redacted=false",
            headers=auth_headers,
        )
        assert r_full.status_code == 200
        assert r_full.json()["redacted"] is False
    finally:
        app.dependency_overrides.pop(get_documento_repository, None)
        app.dependency_overrides.pop(get_storage_service, None)


@pytest.mark.asyncio
async def test_admin_user_crud_rbac_and_self_delete(
    async_client: httpx.AsyncClient,
    sample_tenant_id: uuid.UUID,
    auth_headers: dict,
    monkeypatch,
):
    from app.application.services.auth_service import SupabaseAuthService

    coord = _make_user(PerfilUsuario.COORDENADOR, tenant_id=sample_tenant_id, email="c@docflow.com.br")
    app.dependency_overrides[get_current_user] = lambda: coord
    try:
        r_forb_patch = await async_client.patch(
            f"/api/v1/auth/users/{uuid.uuid4()}",
            json={"nome": "Novo Nome"},
            headers=auth_headers,
        )
        assert r_forb_patch.status_code == 403
        r_forb_del = await async_client.delete(
            f"/api/v1/auth/users/{uuid.uuid4()}",
            headers=auth_headers,
        )
        assert r_forb_del.status_code == 403
    finally:
        app.dependency_overrides.pop(get_current_user, None)

    now = datetime.now(timezone.utc)
    admin = _make_user(PerfilUsuario.ADMIN, tenant_id=sample_tenant_id, email="admin@docflow.com.br")
    admin.created_at = now
    admin.updated_at = now

    target = _make_user(PerfilUsuario.COORDENADOR, tenant_id=sample_tenant_id, email="alvo@docflow.com.br")
    target.supabase_user_id = uuid.uuid4()
    target.created_at = now
    target.updated_at = now

    mock_repo = AsyncMock()
    mock_repo.get_by_id.return_value = target
    mock_repo.update.side_effect = lambda u: u
    mock_repo.delete.return_value = True

    deleted_uids = []

    async def fake_delete_sb(uid: uuid.UUID):
        deleted_uids.append(uid)
        return True

    monkeypatch.setattr(SupabaseAuthService, "delete_user", fake_delete_sb)
    app.dependency_overrides[get_current_user] = lambda: admin
    app.dependency_overrides[get_usuario_repository] = lambda: mock_repo
    try:
        r_self = await async_client.delete(f"/api/v1/auth/users/{admin.id}", headers=auth_headers)
        assert r_self.status_code == 400

        r_upd = await async_client.patch(
            f"/api/v1/auth/users/{target.id}",
            json={"nome": "Alvo Atualizado"},
            headers=auth_headers,
        )
        assert r_upd.status_code == 200
        assert r_upd.json()["nome"] == "Alvo Atualizado"

        r_del = await async_client.delete(f"/api/v1/auth/users/{target.id}", headers=auth_headers)
        assert r_del.status_code == 204
        assert target.supabase_user_id in deleted_uids
    finally:
        app.dependency_overrides.pop(get_current_user, None)
        app.dependency_overrides.pop(get_usuario_repository, None)
