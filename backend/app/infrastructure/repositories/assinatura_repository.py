import uuid
from typing import List, Optional
from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession
from app.domain.repositories.assinatura import IAssinaturaCicloRepository
from app.infrastructure.database.models.assinatura_ciclo import AssinaturaCicloModulo


class SQLAlchemyAssinaturaCicloRepository(IAssinaturaCicloRepository):
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_id(
        self, entity_id: uuid.UUID, tenant_id: uuid.UUID
    ) -> Optional[AssinaturaCicloModulo]:
        query = select(AssinaturaCicloModulo).where(
            and_(
                AssinaturaCicloModulo.id == entity_id,
                AssinaturaCicloModulo.tenant_id == tenant_id,
            )
        )
        result = await self._session.execute(query)
        return result.scalar_one_or_none()

    async def list_by_aluno(
        self, aluno_id: uuid.UUID, tenant_id: uuid.UUID
    ) -> List[AssinaturaCicloModulo]:
        query = (
            select(AssinaturaCicloModulo)
            .where(
                and_(
                    AssinaturaCicloModulo.aluno_id == aluno_id,
                    AssinaturaCicloModulo.tenant_id == tenant_id,
                )
            )
            .order_by(AssinaturaCicloModulo.created_at.desc())
        )
        result = await self._session.execute(query)
        return list(result.scalars().all())

    async def list_all(
        self, tenant_id: uuid.UUID, skip: int = 0, limit: int = 100
    ) -> List[AssinaturaCicloModulo]:
        query = (
            select(AssinaturaCicloModulo)
            .where(AssinaturaCicloModulo.tenant_id == tenant_id)
            .order_by(AssinaturaCicloModulo.created_at.desc())
            .offset(skip)
            .limit(limit)
        )
        result = await self._session.execute(query)
        return list(result.scalars().all())

    async def create(self, entity: AssinaturaCicloModulo) -> AssinaturaCicloModulo:
        self._session.add(entity)
        await self._session.flush()
        await self._session.refresh(entity)
        return entity

    async def update(self, entity: AssinaturaCicloModulo) -> AssinaturaCicloModulo:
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
