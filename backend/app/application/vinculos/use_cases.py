import uuid
from typing import Optional
from app.domain.enums import PerfilUsuario, TipoVinculo
from app.domain.repositories.aluno import IAlunoRepository
from app.domain.repositories.catalogo import IEmpresaRepository, IInstituicaoRepository
from app.domain.repositories.turma import ITurmaRepository
from app.domain.repositories.usuario import IUsuarioRepository
from app.domain.schemas.aluno import AlunoCreate
from app.domain.vinculos.exceptions import (
    ConflitoCadastroError,
    EntidadeVinculoNaoEncontradaError,
)
from app.infrastructure.database.models.aluno import Aluno, DadosAprendiz, DadosEstagiario


class CadastrarEstudanteUseCase:
    """Caso de uso para cadastro de Aprendiz ou Estagiario com validacao de vinculos no tenant."""

    def __init__(
        self,
        aluno_repo: IAlunoRepository,
        usuario_repo: IUsuarioRepository,
        instituicao_repo: Optional[IInstituicaoRepository] = None,
        empresa_repo: Optional[IEmpresaRepository] = None,
        turma_repo: Optional[ITurmaRepository] = None,
    ) -> None:
        self._aluno_repo = aluno_repo
        self._usuario_repo = usuario_repo
        self._instituicao_repo = instituicao_repo
        self._empresa_repo = empresa_repo
        self._turma_repo = turma_repo

    async def execute(self, tenant_id: uuid.UUID, aluno_in: AlunoCreate) -> Aluno:
        usuario_existente = await self._usuario_repo.get_by_email(str(aluno_in.email))
        if usuario_existente:
            perfil_existente = getattr(usuario_existente, "perfil", None)
            if perfil_existente != PerfilUsuario.ESTUDANTE:
                raise ConflitoCadastroError(
                    "Este e-mail ja esta registrado como usuario coordenador ou administrador. "
                    "Um mesmo e-mail nao pode pertencer a aluno e usuario simultaneamente."
                )

        if await self._aluno_repo.get_by_email(email=str(aluno_in.email), tenant_id=tenant_id):
            raise ConflitoCadastroError("Ja existe um Aluno com este e-mail neste Tenant.")

        if await self._aluno_repo.get_by_cpf(cpf=aluno_in.cpf, tenant_id=tenant_id):
            raise ConflitoCadastroError("Ja existe um Aluno com este CPF neste Tenant.")

        if await self._aluno_repo.get_by_matricula(matricula=aluno_in.matricula, tenant_id=tenant_id):
            raise ConflitoCadastroError("Ja existe um Aluno com esta Matricula neste Tenant.")

        if aluno_in.instituicao_id and self._instituicao_repo:
            inst = await self._instituicao_repo.get_by_id(
                entity_id=aluno_in.instituicao_id, tenant_id=tenant_id
            )
            if not inst:
                raise EntidadeVinculoNaoEncontradaError(
                    "Instituicao de ensino nao encontrada neste Tenant."
                )

        if aluno_in.empresa_id and self._empresa_repo:
            emp = await self._empresa_repo.get_by_id(
                entity_id=aluno_in.empresa_id, tenant_id=tenant_id
            )
            if not emp:
                raise EntidadeVinculoNaoEncontradaError(
                    "Empresa concedente nao encontrada neste Tenant."
                )

        if aluno_in.turma_id and self._turma_repo:
            turma = await self._turma_repo.get_by_id(
                entity_id=aluno_in.turma_id, tenant_id=tenant_id
            )
            if not turma:
                raise EntidadeVinculoNaoEncontradaError("Turma nao encontrada neste Tenant.")

        novo_aluno = Aluno(
            tenant_id=tenant_id,
            nome=aluno_in.nome,
            cpf=aluno_in.cpf,
            email=str(aluno_in.email),
            matricula=aluno_in.matricula,
            tipo_vinculo=aluno_in.tipo_vinculo,
            status=aluno_in.status,
            instituicao_id=aluno_in.instituicao_id,
            empresa_id=aluno_in.empresa_id,
            turma_id=aluno_in.turma_id,
        )

        if aluno_in.tipo_vinculo == TipoVinculo.APRENDIZ:
            ap_data = aluno_in.dados_aprendiz.model_dump() if aluno_in.dados_aprendiz else {}
            novo_aluno.dados_aprendiz = DadosAprendiz(tenant_id=tenant_id, **ap_data)
        elif aluno_in.tipo_vinculo == TipoVinculo.ESTAGIARIO:
            est_data = aluno_in.dados_estagiario.model_dump() if aluno_in.dados_estagiario else {}
            novo_aluno.dados_estagiario = DadosEstagiario(tenant_id=tenant_id, **est_data)

        return await self._aluno_repo.create(novo_aluno)
