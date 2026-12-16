from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0005_solicitacoes_datetime_e_registro_entrega"
down_revision: Union[str, None] = "0004_gestao_ativa_contratos_assinaturas_ocorrencias"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.alter_column(
        "solicitacoes_documentos",
        "prazo_limite",
        existing_type=sa.Date(),
        type_=sa.DateTime(timezone=True),
        postgresql_using="(prazo_limite::timestamp AT TIME ZONE 'UTC') + interval '23 hours 59 minutes 59 seconds'",
        existing_nullable=False,
    )
    op.add_column(
        "solicitacoes_documentos",
        sa.Column("criado_por_nome", sa.String(length=255), nullable=True),
    )
    op.add_column(
        "solicitacoes_documentos",
        sa.Column("enviado_em", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "solicitacoes_documentos",
        sa.Column("entregue_em_atraso", sa.Boolean(), nullable=True),
    )
    op.create_index(
        op.f("ix_solicitacoes_documentos_entregue_em_atraso"),
        "solicitacoes_documentos",
        ["entregue_em_atraso"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_solicitacoes_documentos_entregue_em_atraso"),
        table_name="solicitacoes_documentos",
    )
    op.drop_column("solicitacoes_documentos", "entregue_em_atraso")
    op.drop_column("solicitacoes_documentos", "enviado_em")
    op.drop_column("solicitacoes_documentos", "criado_por_nome")
    op.alter_column(
        "solicitacoes_documentos",
        "prazo_limite",
        existing_type=sa.DateTime(timezone=True),
        type_=sa.Date(),
        postgresql_using="(prazo_limite AT TIME ZONE 'UTC')::date",
        existing_nullable=False,
    )
