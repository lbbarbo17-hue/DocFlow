import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional
from sqlalchemy import DateTime, Enum as SQLEnum, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column
from app.domain.enums import StatusAssinaturaPapel
from app.infrastructure.database.models.base import (
    Base,
    TenantScopedMixin,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
)


class AssinaturaCicloModulo(Base, UUIDPrimaryKeyMixin, TimestampMixin, TenantScopedMixin):
    __tablename__ = "assinaturas_ciclo_modulo"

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
    documento_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("documentos.id", ondelete="SET NULL"),
        nullable=True,
    )
    modulo_semestre: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    titulo: Mapped[str] = mapped_column(String(255), nullable=False)

    status_professor: Mapped[StatusAssinaturaPapel] = mapped_column(
        SQLEnum(StatusAssinaturaPapel, name="status_assinatura_papel_enum", native_enum=True),
        default=StatusAssinaturaPapel.PENDENTE,
        nullable=False,
    )
    assinado_professor_por: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    assinado_professor_em: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    justificativa_professor: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    status_gestor: Mapped[StatusAssinaturaPapel] = mapped_column(
        SQLEnum(StatusAssinaturaPapel, name="status_assinatura_papel_enum", create_type=False),
        default=StatusAssinaturaPapel.PENDENTE,
        nullable=False,
    )
    assinado_gestor_por: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    assinado_gestor_em: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    justificativa_gestor: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    status_aluno: Mapped[StatusAssinaturaPapel] = mapped_column(
        SQLEnum(StatusAssinaturaPapel, name="status_assinatura_papel_enum", create_type=False),
        default=StatusAssinaturaPapel.PENDENTE,
        nullable=False,
    )
    assinado_aluno_por: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    assinado_aluno_em: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    justificativa_aluno: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    registro_historico: Mapped[List[Dict[str, Any]]] = mapped_column(
        JSONB,
        default=list,
        nullable=False,
    )
