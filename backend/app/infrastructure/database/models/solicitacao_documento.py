import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional
from sqlalchemy import Boolean, DateTime, Enum as SQLEnum, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column
from app.domain.enums import (
    FaseDocumentoContrato,
    StatusSolicitacaoDocumento,
    TipoDocumento,
)
from app.infrastructure.database.models.base import (
    Base,
    TenantScopedMixin,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
)


class SolicitacaoDocumento(Base, UUIDPrimaryKeyMixin, TimestampMixin, TenantScopedMixin):
    __tablename__ = "solicitacoes_documentos"

    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    aluno_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("alunos.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    contrato_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("contratos.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    criado_por_user_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("usuarios.id", ondelete="SET NULL"),
        nullable=True,
    )
    criado_por_nome: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    tipo_documento: Mapped[TipoDocumento] = mapped_column(
        SQLEnum(TipoDocumento, name="tipo_documento_enum", create_type=False),
        nullable=False,
    )
    fase_contrato: Mapped[FaseDocumentoContrato] = mapped_column(
        SQLEnum(FaseDocumentoContrato, name="fase_documento_contrato_enum", create_type=False),
        default=FaseDocumentoContrato.CONTRATACAO,
        nullable=False,
    )
    titulo: Mapped[str] = mapped_column(String(255), nullable=False)
    descricao: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    prazo_limite: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    status: Mapped[StatusSolicitacaoDocumento] = mapped_column(
        SQLEnum(
            StatusSolicitacaoDocumento,
            name="status_solicitacao_documento_enum",
            native_enum=True,
        ),
        default=StatusSolicitacaoDocumento.PENDENTE,
        nullable=False,
        index=True,
    )
    documento_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        nullable=True,
        index=True,
    )
    enviado_em: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    entregue_em_atraso: Mapped[Optional[bool]] = mapped_column(
        Boolean,
        nullable=True,
        index=True,
    )
    justificativa_recusa: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    historico_prazos: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSONB,
        default=list,
        nullable=False,
    )
