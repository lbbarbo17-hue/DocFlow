import uuid
from typing import List, Optional
from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession
from app.domain.enums import StatusSolicitacaoDocumento
from app.domain.repositories.solicitacao import ISolicitacaoRepository
from app.infrastructure.database.models.solicitacao_documento import SolicitacaoDocumento


class SQLAlchemySolicitacaoRepository(ISolicitacaoRepository):
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_id(
        self, entity_id: uuid.UUID, tenant_id: uuid.UUID
    ) -> Optional[SolicitacaoDocumento]:
        query = select(SolicitacaoDocumento).where(
            and_(
                SolicitacaoDocumento.id == entity_id,
                SolicitacaoDocumento.tenant_id == tenant_id,
            )
        )
        result = await self._session.execute(query)
        return result.scalar_one_or_none()

    async def list_by_aluno(
        self, aluno_id: uuid.UUID, tenant_id: uuid.UUID
    ) -> List[SolicitacaoDocumento]:
        query = (
            select(SolicitacaoDocumento)
            .where(
                and_(
                    SolicitacaoDocumento.aluno_id == aluno_id,
                    SolicitacaoDocumento.tenant_id == tenant_id,
                )
            )
            .order_by(SolicitacaoDocumento.prazo_limite.asc())
        )
        result = await self._session.execute(query)
        return list(result.scalars().all())

    async def find_ativa_para_envio(
        self,
        aluno_id: uuid.UUID,
        tipo_documento: str,
        tenant_id: uuid.UUID,
    ) -> Optional[SolicitacaoDocumento]:
        query = (
            select(SolicitacaoDocumento)
            .where(
                and_(
                    SolicitacaoDocumento.aluno_id == aluno_id,
                    SolicitacaoDocumento.tenant_id == tenant_id,
                    SolicitacaoDocumento.tipo_documento == tipo_documento,
                    SolicitacaoDocumento.status.in_(
                        [
                            StatusSolicitacaoDocumento.PENDENTE,
                            StatusSolicitacaoDocumento.RECUSADO,
                        ]
                    ),
                )
            )
            .order_by(SolicitacaoDocumento.prazo_limite.asc())
        )
        result = await self._session.execute(query)
        return result.scalars().first()

    async def list_all(
        self, tenant_id: uuid.UUID, skip: int = 0, limit: int = 100
    ) -> List[SolicitacaoDocumento]:
        query = (
            select(SolicitacaoDocumento)
            .where(SolicitacaoDocumento.tenant_id == tenant_id)
            .order_by(SolicitacaoDocumento.prazo_limite.asc())
            .offset(skip)
            .limit(limit)
        )
        result = await self._session.execute(query)
        return list(result.scalars().all())

    async def create(self, entity: SolicitacaoDocumento) -> SolicitacaoDocumento:
        self._session.add(entity)
        await self._session.flush()
        await self._session.refresh(entity)
        return entity

    async def update(self, entity: SolicitacaoDocumento) -> SolicitacaoDocumento:
        merged = await self._session.merge(entity)
        await self._session.flush()
        return merged

    async def delete(self, entity_id: uuid.UUID, tenant_id: uuid.UUID) -> bool:
        entity = await self.get_by_id(entity_id=entity_id, tenant_id=tenant_id)
        if not entity:
            return False
        await self._session.delete(entity)
        await self._session.flush()
        return True
