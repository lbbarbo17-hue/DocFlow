import uuid
from typing import List, Optional
from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession
from app.domain.repositories.acompanhamento import IObservacaoRepository
from app.infrastructure.database.models.observacao_ocorrencia import ObservacaoOcorrencia


class SQLAlchemyObservacaoRepository(IObservacaoRepository):
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_id(
        self, entity_id: uuid.UUID, tenant_id: uuid.UUID
    ) -> Optional[ObservacaoOcorrencia]:
        query = select(ObservacaoOcorrencia).where(
            and_(
                ObservacaoOcorrencia.id == entity_id,
                ObservacaoOcorrencia.tenant_id == tenant_id,
            )
        )
        result = await self._session.execute(query)
        return result.scalar_one_or_none()

    async def list_by_aluno(
        self, aluno_id: uuid.UUID, tenant_id: uuid.UUID
    ) -> List[ObservacaoOcorrencia]:
        query = (
            select(ObservacaoOcorrencia)
            .where(
                and_(
                    ObservacaoOcorrencia.aluno_id == aluno_id,
                    ObservacaoOcorrencia.tenant_id == tenant_id,
                )
            )
            .order_by(ObservacaoOcorrencia.data_evento.desc())
        )
        result = await self._session.execute(query)
        return list(result.scalars().all())

    async def list_all(
        self, tenant_id: uuid.UUID, skip: int = 0, limit: int = 100
    ) -> List[ObservacaoOcorrencia]:
        query = (
            select(ObservacaoOcorrencia)
            .where(ObservacaoOcorrencia.tenant_id == tenant_id)
            .order_by(ObservacaoOcorrencia.data_evento.desc())
            .offset(skip)
            .limit(limit)
        )
        result = await self._session.execute(query)
        return list(result.scalars().all())

    async def create(self, entity: ObservacaoOcorrencia) -> ObservacaoOcorrencia:
        self._session.add(entity)
        await self._session.flush()
        await self._session.refresh(entity)
        return entity

    async def update(self, entity: ObservacaoOcorrencia) -> ObservacaoOcorrencia:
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
