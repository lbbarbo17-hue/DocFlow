import uuid
from abc import abstractmethod
from typing import List
from app.domain.repositories.base import IRepository
from app.infrastructure.database.models.observacao_ocorrencia import ObservacaoOcorrencia


class IObservacaoRepository(IRepository[ObservacaoOcorrencia]):
    @abstractmethod
    async def list_by_aluno(
        self, aluno_id: uuid.UUID, tenant_id: uuid.UUID
    ) -> List[ObservacaoOcorrencia]:
        pass
