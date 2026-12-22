import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field
from app.domain.enums import PapelAssinatura, StatusAssinaturaPapel


class AssinaturaCicloCreate(BaseModel):
    aluno_id: uuid.UUID
    contrato_id: Optional[uuid.UUID] = None
    modulo_semestre: str = Field(min_length=2, max_length=80)
    titulo: str = Field(min_length=3, max_length=255)


class AssinaturaPapelAction(BaseModel):
    papel: PapelAssinatura
    status: StatusAssinaturaPapel
    justificativa: Optional[str] = None
    assinante_nome: Optional[str] = Field(default=None, max_length=255)


class AssinaturaCicloRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    tenant_id: uuid.UUID
    aluno_id: uuid.UUID
    contrato_id: Optional[uuid.UUID] = None
    documento_id: Optional[uuid.UUID] = None
    modulo_semestre: str
    titulo: str
    status_professor: StatusAssinaturaPapel
    assinado_professor_por: Optional[str] = None
    assinado_professor_em: Optional[datetime] = None
    justificativa_professor: Optional[str] = None
    status_gestor: StatusAssinaturaPapel
    assinado_gestor_por: Optional[str] = None
    assinado_gestor_em: Optional[datetime] = None
    justificativa_gestor: Optional[str] = None
    status_aluno: StatusAssinaturaPapel
    assinado_aluno_por: Optional[str] = None
    assinado_aluno_em: Optional[datetime] = None
    justificativa_aluno: Optional[str] = None
    registro_historico: List[Dict[str, Any]] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime
