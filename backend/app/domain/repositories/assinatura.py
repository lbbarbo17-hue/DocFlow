import uuid
from abc import abstractmethod
from typing import List
from app.domain.repositories.base import IRepository
from app.infrastructure.database.models.assinatura_ciclo import AssinaturaCicloModulo


class IAssinaturaCicloRepository(IRepository[AssinaturaCicloModulo]):
    @abstractmethod
    async def list_by_aluno(
        self, aluno_id: uuid.UUID, tenant_id: uuid.UUID
    ) -> List[AssinaturaCicloModulo]:
        pass
