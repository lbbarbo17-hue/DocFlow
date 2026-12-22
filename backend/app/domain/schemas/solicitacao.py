import uuid
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator
from app.domain.enums import (
    FaseDocumentoContrato,
    StatusSolicitacaoDocumento,
    TipoDocumento,
    TipoVinculo,
)


def _coerce_prazo_datetime(value: Any) -> datetime:
    if isinstance(value, datetime):
        return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)
    if isinstance(value, date):
        return datetime(value.year, value.month, value.day, 23, 59, 59, tzinfo=timezone.utc)
    if isinstance(value, str):
        raw = value.strip()
        if not raw:
            raise ValueError("Data e hora limite sao obrigatorias.")
        if len(raw) == 10 and raw[4] == "-" and raw[7] == "-":
            parsed_date = date.fromisoformat(raw)
            return datetime(
                parsed_date.year,
                parsed_date.month,
                parsed_date.day,
                23,
                59,
                59,
                tzinfo=timezone.utc,
            )
        normalized = raw[:-1] + "+00:00" if raw.endswith("Z") else raw
        parsed_dt = datetime.fromisoformat(normalized)
        return (
            parsed_dt.replace(tzinfo=timezone.utc)
            if parsed_dt.tzinfo is None
            else parsed_dt.astimezone(timezone.utc)
        )
    raise ValueError("Formato invalido para data e hora limite.")


class SolicitacaoCreateBatch(BaseModel):
    aluno_id: Optional[uuid.UUID] = None
    turma_id: Optional[uuid.UUID] = None
    tipo_vinculo: Optional[TipoVinculo] = None
    contrato_id: Optional[uuid.UUID] = None
    tipo_documento: TipoDocumento
    fase_contrato: FaseDocumentoContrato = FaseDocumentoContrato.CONTRATACAO
    titulo: str = Field(min_length=3, max_length=255)
    descricao: Optional[str] = None
    prazo_limite: datetime

    @field_validator("prazo_limite", mode="before")
    @classmethod
    def validate_prazo_limite(cls, value: Any) -> datetime:
        return _coerce_prazo_datetime(value)


class SolicitacaoPrazoUpdate(BaseModel):
    prazo_limite: datetime
    motivo: Optional[str] = Field(default=None, max_length=500)

    @field_validator("prazo_limite", mode="before")
    @classmethod
    def validate_prazo_limite(cls, value: Any) -> datetime:
        return _coerce_prazo_datetime(value)


class SolicitacaoCancelar(BaseModel):
    motivo: Optional[str] = Field(default=None, max_length=500)


class SolicitacaoRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    tenant_id: uuid.UUID
    aluno_id: uuid.UUID
    contrato_id: Optional[uuid.UUID] = None
    criado_por_user_id: Optional[uuid.UUID] = None
    criado_por_nome: Optional[str] = None
    tipo_documento: TipoDocumento
    fase_contrato: FaseDocumentoContrato
    titulo: str
    descricao: Optional[str] = None
    prazo_limite: datetime
    status: StatusSolicitacaoDocumento
    situacao_prazo: str = "PENDENTE"
    pode_enviar: bool = True
    documento_id: Optional[uuid.UUID] = None
    enviado_em: Optional[datetime] = None
    entregue_em_atraso: Optional[bool] = None
    situacao_entrega: Optional[str] = None
    justificativa_recusa: Optional[str] = None
    historico_prazos: List[Dict[str, Any]] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime
