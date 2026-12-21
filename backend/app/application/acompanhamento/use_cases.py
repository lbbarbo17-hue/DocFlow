import uuid
from datetime import datetime, timezone
from typing import List
from app.domain.repositories.acompanhamento import IObservacaoRepository
from app.domain.repositories.aluno import IAlunoRepository
from app.domain.schemas.acompanhamento import ObservacaoCreate
from app.domain.vinculos.exceptions import EntidadeVinculoNaoEncontradaError
from app.infrastructure.database.models.observacao_ocorrencia import ObservacaoOcorrencia
from app.infrastructure.database.models.usuario import Usuario


class RegistrarObservacaoUseCase:
    def __init__(
        self,
        obs_repo: IObservacaoRepository,
        aluno_repo: IAlunoRepository,
    ) -> None:
        self._obs_repo = obs_repo
        self._aluno_repo = aluno_repo

    async def execute(
        self,
        tenant_id: uuid.UUID,
        payload: ObservacaoCreate,
        autor: Usuario,
    ) -> ObservacaoOcorrencia:
        aluno = await self._aluno_repo.get_by_id(entity_id=payload.aluno_id, tenant_id=tenant_id)
        if not aluno:
            raise EntidadeVinculoNaoEncontradaError("Aluno nao encontrado neste Tenant.")

        observacao = ObservacaoOcorrencia(
            tenant_id=tenant_id,
            aluno_id=payload.aluno_id,
            contrato_id=payload.contrato_id,
            autor_user_id=autor.id,
            autor_nome=autor.nome,
            tipo=payload.tipo,
            ciclo_referencia=payload.ciclo_referencia.strip()
            if payload.ciclo_referencia
            else None,
            titulo=payload.titulo.strip(),
            descricao=payload.descricao.strip(),
            data_evento=payload.data_evento or datetime.now(timezone.utc),
        )
        return await self._obs_repo.create(observacao)


class ListarObservacoesAlunoUseCase:
    def __init__(self, obs_repo: IObservacaoRepository) -> None:
        self._obs_repo = obs_repo

    async def execute(
        self, aluno_id: uuid.UUID, tenant_id: uuid.UUID
    ) -> List[ObservacaoOcorrencia]:
        return await self._obs_repo.list_by_aluno(aluno_id=aluno_id, tenant_id=tenant_id)
