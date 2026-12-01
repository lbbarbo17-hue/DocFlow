import uuid
from unittest.mock import AsyncMock, MagicMock
import pytest
from app.application.vinculos.use_cases import CadastrarEstudanteUseCase
from app.domain.enums import PerfilUsuario, TipoVinculo
from app.domain.schemas.aluno import AlunoCreate, DadosEstagiarioSchema
from app.domain.vinculos.exceptions import (
    ConflitoCadastroError,
    EntidadeVinculoNaoEncontradaError,
)


@pytest.mark.asyncio
async def test_cadastrar_estudante_permite_usuario_mesmo_email_perfil_estudante():
    tenant_id = uuid.uuid4()
    usuario_estudante = MagicMock()
    usuario_estudante.perfil = PerfilUsuario.ESTUDANTE

    aluno_repo = AsyncMock()
    aluno_repo.get_by_email.return_value = None
    aluno_repo.get_by_cpf.return_value = None
    aluno_repo.get_by_matricula.return_value = None
    aluno_repo.create.side_effect = lambda entity: entity

    usuario_repo = AsyncMock()
    usuario_repo.get_by_email.return_value = usuario_estudante

    use_case = CadastrarEstudanteUseCase(aluno_repo=aluno_repo, usuario_repo=usuario_repo)
    payload = AlunoCreate(
        nome="Lucas Estagiario",
        cpf="11144477735",
        email="lucas@aluno.sp.gov.br",
        matricula="EST-2026-001",
        tipo_vinculo=TipoVinculo.ESTAGIARIO,
        dados_estagiario=DadosEstagiarioSchema(numero_tce="TCE-001"),
    )

    criado = await use_case.execute(tenant_id=tenant_id, aluno_in=payload)
    assert criado.tipo_vinculo == TipoVinculo.ESTAGIARIO
    assert criado.dados_estagiario is not None
    assert criado.dados_aprendiz is None


@pytest.mark.asyncio
async def test_cadastrar_estudante_bloqueia_usuario_coordenador():
    usuario_coord = MagicMock()
    usuario_coord.perfil = PerfilUsuario.COORDENADOR

    use_case = CadastrarEstudanteUseCase(
        aluno_repo=AsyncMock(),
        usuario_repo=AsyncMock(get_by_email=AsyncMock(return_value=usuario_coord)),
    )
    payload = AlunoCreate(
        nome="Coordenador",
        cpf="11144477735",
        email="coord@escola.sp.gov.br",
        matricula="MAT-01",
    )

    with pytest.raises(ConflitoCadastroError, match="coordenador ou administrador"):
        await use_case.execute(tenant_id=uuid.uuid4(), aluno_in=payload)


@pytest.mark.asyncio
async def test_cadastrar_estudante_valida_instituicao_no_tenant():
    inst_id = uuid.uuid4()
    aluno_repo = AsyncMock()
    aluno_repo.get_by_email.return_value = None
    aluno_repo.get_by_cpf.return_value = None
    aluno_repo.get_by_matricula.return_value = None

    inst_repo = AsyncMock()
    inst_repo.get_by_id.return_value = None

    use_case = CadastrarEstudanteUseCase(
        aluno_repo=aluno_repo,
        usuario_repo=AsyncMock(get_by_email=AsyncMock(return_value=None)),
        instituicao_repo=inst_repo,
    )
    payload = AlunoCreate(
        nome="Aluno Teste",
        cpf="11144477735",
        email="aluno@teste.com",
        matricula="MAT-02",
        instituicao_id=inst_id,
    )

    with pytest.raises(EntidadeVinculoNaoEncontradaError, match="Instituicao"):
        await use_case.execute(tenant_id=uuid.uuid4(), aluno_in=payload)
