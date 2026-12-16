import uuid
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field
from app.domain.enums import TipoObservacao


class ObservacaoCreate(BaseModel):
    aluno_id: uuid.UUID
    contrato_id: Optional[uuid.UUID] = None
    tipo: TipoObservacao = TipoObservacao.OBSERVACAO
    ciclo_referencia: Optional[str] = Field(default=None, max_length=80)
    titulo: str = Field(min_length=3, max_length=255)
    descricao: str = Field(min_length=3)
    data_evento: Optional[datetime] = None


class ObservacaoRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    tenant_id: uuid.UUID
    aluno_id: uuid.UUID
    contrato_id: Optional[uuid.UUID] = None
    autor_user_id: Optional[uuid.UUID] = None
    autor_nome: str
    tipo: TipoObservacao
    ciclo_referencia: Optional[str] = None
    titulo: str
    descricao: str
    data_evento: datetime
    created_at: datetime
    updated_at: datetime
