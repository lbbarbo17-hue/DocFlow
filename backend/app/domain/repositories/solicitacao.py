import uuid
from abc import abstractmethod
from typing import List, Optional
from app.domain.repositories.base import IRepository
from app.infrastructure.database.models.solicitacao_documento import SolicitacaoDocumento


class ISolicitacaoRepository(IRepository[SolicitacaoDocumento]):
    @abstractmethod
    async def list_by_aluno(
        self, aluno_id: uuid.UUID, tenant_id: uuid.UUID
    ) -> List[SolicitacaoDocumento]:
        pass

    @abstractmethod
    async def find_ativa_para_envio(
        self,
        aluno_id: uuid.UUID,
        tipo_documento: str,
        tenant_id: uuid.UUID,
    ) -> Optional[SolicitacaoDocumento]:
        pass
