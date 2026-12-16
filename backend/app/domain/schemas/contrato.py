import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field, model_validator
from app.domain.enums import EtapaContrato, TipoVinculo

class ContratoBase(BaseModel):
    aluno_id: uuid.UUID
    empresa_id: Optional[uuid.UUID] = None
    instituicao_id: Optional[uuid.UUID] = None
    numero_contrato: str = Field(min_length=1, max_length=100)
    tipo_vinculo: Optional[TipoVinculo] = None
    etapa: EtapaContrato = EtapaContrato.CONTRATACAO
    observacoes_contratacao: Optional[str] = None
    data_inicio: date
    data_fim: date
    valor_bolsa: Optional[Decimal] = Field(default=None, ge=0)

    @model_validator(mode="after")
    def validate_vigencia(self) -> "ContratoBase":
        if self.data_inicio > self.data_fim:
            raise ValueError("Data de inicio nao pode ser posterior a data de termino.")
        return self

class ContratoCreate(ContratoBase):
    pass

class ContratoUpdate(BaseModel):
    empresa_id: Optional[uuid.UUID] = None
    instituicao_id: Optional[uuid.UUID] = None
    numero_contrato: Optional[str] = Field(default=None, min_length=1, max_length=100)
    tipo_vinculo: Optional[TipoVinculo] = None
    etapa: Optional[EtapaContrato] = None
    observacoes_contratacao: Optional[str] = None
    data_inicio: Optional[date] = None
    data_fim: Optional[date] = None
    valor_bolsa: Optional[Decimal] = Field(default=None, ge=0)
    ativo: Optional[bool] = None

    @model_validator(mode="after")
    def validate_vigencia_parcial(self) -> "ContratoUpdate":
        if self.data_inicio and self.data_fim and self.data_inicio > self.data_fim:
            raise ValueError("Data de inicio nao pode ser posterior a data de termino.")
        return self

class ContratoRead(ContratoBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    tenant_id: uuid.UUID
    etapa: Optional[EtapaContrato] = EtapaContrato.CONTRATACAO
    ativo: bool
    created_at: datetime
    updated_at: datetime
