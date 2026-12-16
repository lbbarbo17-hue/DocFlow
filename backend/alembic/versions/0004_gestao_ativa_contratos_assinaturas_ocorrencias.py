from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0004_gestao_ativa_contratos_assinaturas_ocorrencias"
down_revision: Union[str, None] = "0003_vinculo_dados_especificos"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    etapa_contrato_enum = postgresql.ENUM(
        "CONTRATACAO",
        "VIGENTE",
        "RENOVACAO",
        "ENCERRADO",
        "RESCINDIDO",
        name="etapa_contrato_enum",
    )
    etapa_contrato_enum.create(op.get_bind(), checkfirst=True)

    fase_doc_enum = postgresql.ENUM(
        "CONTRATACAO",
        "DURANTE_CONTRATO",
        name="fase_documento_contrato_enum",
    )
    fase_doc_enum.create(op.get_bind(), checkfirst=True)

    status_solicitacao_enum = postgresql.ENUM(
        "PENDENTE",
        "ENVIADO",
        "RECUSADO",
        "CONCLUIDO",
        "CANCELADO",
        name="status_solicitacao_documento_enum",
    )
    status_solicitacao_enum.create(op.get_bind(), checkfirst=True)

    status_assinatura_enum = postgresql.ENUM(
        "PENDENTE",
        "ASSINADO",
        "RECUSADO",
        name="status_assinatura_papel_enum",
    )
    status_assinatura_enum.create(op.get_bind(), checkfirst=True)

    tipo_observacao_enum = postgresql.ENUM(
        "OBSERVACAO",
        "OCORRENCIA",
        "ADVERTENCIA",
        "ELOGIO",
        "ACOMPANHAMENTO",
        name="tipo_observacao_enum",
    )
    tipo_observacao_enum.create(op.get_bind(), checkfirst=True)

    op.add_column(
        "contratos",
        sa.Column(
            "tipo_vinculo",
            postgresql.ENUM("APRENDIZ", "ESTAGIARIO", name="tipo_vinculo_enum", create_type=False),
            nullable=True,
        ),
    )
    op.add_column(
        "contratos",
        sa.Column(
            "etapa",
            postgresql.ENUM(
                "CONTRATACAO",
                "VIGENTE",
                "RENOVACAO",
                "ENCERRADO",
                "RESCINDIDO",
                name="etapa_contrato_enum",
                create_type=False,
            ),
            server_default="CONTRATACAO",
            nullable=False,
        ),
    )
    op.add_column(
        "contratos",
        sa.Column("observacoes_contratacao", sa.Text(), nullable=True),
    )

    op.create_table(
        "solicitacoes_documentos",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("aluno_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("contrato_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("criado_por_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "tipo_documento",
            postgresql.ENUM(
                "RG",
                "CPF",
                "COMPROVANTE_RESIDENCIA",
                "COMPROVANTE_MATRICULA",
                "CONTRATO_APRENDIZAGEM",
                "TERMO_COMPROMISSO_ESTAGIO",
                "APOLICE_SEGURO",
                "OUTROS",
                name="tipo_documento_enum",
                create_type=False,
            ),
            nullable=False,
        ),
        sa.Column(
            "fase_contrato",
            postgresql.ENUM(
                "CONTRATACAO",
                "DURANTE_CONTRATO",
                name="fase_documento_contrato_enum",
                create_type=False,
            ),
            server_default="CONTRATACAO",
            nullable=False,
        ),
        sa.Column("titulo", sa.String(length=255), nullable=False),
        sa.Column("descricao", sa.Text(), nullable=True),
        sa.Column("prazo_limite", sa.Date(), nullable=False),
        sa.Column(
            "status",
            postgresql.ENUM(
                "PENDENTE",
                "ENVIADO",
                "RECUSADO",
                "CONCLUIDO",
                "CANCELADO",
                name="status_solicitacao_documento_enum",
                create_type=False,
            ),
            server_default="PENDENTE",
            nullable=False,
        ),
        sa.Column("documento_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("justificativa_recusa", sa.Text(), nullable=True),
        sa.Column("historico_prazos", postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'[]'::jsonb"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["aluno_id"], ["alunos.id"], name=op.f("fk_solicitacoes_documentos_aluno_id_alunos"), ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["contrato_id"], ["contratos.id"], name=op.f("fk_solicitacoes_documentos_contrato_id_contratos"), ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["criado_por_user_id"], ["usuarios.id"], name=op.f("fk_solicitacoes_documentos_criado_por_user_id_usuarios"), ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], name=op.f("fk_solicitacoes_documentos_tenant_id_tenants"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_solicitacoes_documentos")),
    )
    op.create_index(op.f("ix_solicitacoes_documentos_tenant_id"), "solicitacoes_documentos", ["tenant_id"], unique=False)
    op.create_index(op.f("ix_solicitacoes_documentos_aluno_id"), "solicitacoes_documentos", ["aluno_id"], unique=False)
    op.create_index(op.f("ix_solicitacoes_documentos_prazo_limite"), "solicitacoes_documentos", ["prazo_limite"], unique=False)
    op.create_index(op.f("ix_solicitacoes_documentos_status"), "solicitacoes_documentos", ["status"], unique=False)

    op.add_column("documentos", sa.Column("contrato_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("documentos", sa.Column("solicitacao_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column(
        "documentos",
        sa.Column(
            "fase_contrato",
            postgresql.ENUM(
                "CONTRATACAO",
                "DURANTE_CONTRATO",
                name="fase_documento_contrato_enum",
                create_type=False,
            ),
            server_default="CONTRATACAO",
            nullable=False,
        ),
    )
    op.create_foreign_key(op.f("fk_documentos_contrato_id_contratos"), "documentos", "contratos", ["contrato_id"], ["id"], ondelete="SET NULL")
    op.create_foreign_key(op.f("fk_documentos_solicitacao_id_solicitacoes_documentos"), "documentos", "solicitacoes_documentos", ["solicitacao_id"], ["id"], ondelete="SET NULL")
    op.create_index(op.f("ix_documentos_contrato_id"), "documentos", ["contrato_id"], unique=False)
    op.create_index(op.f("ix_documentos_solicitacao_id"), "documentos", ["solicitacao_id"], unique=False)

    op.create_table(
        "assinaturas_ciclo_modulo",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("aluno_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("contrato_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("documento_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("modulo_semestre", sa.String(length=80), nullable=False),
        sa.Column("titulo", sa.String(length=255), nullable=False),
        sa.Column(
            "status_professor",
            postgresql.ENUM("PENDENTE", "ASSINADO", "RECUSADO", name="status_assinatura_papel_enum", create_type=False),
            server_default="PENDENTE",
            nullable=False,
        ),
        sa.Column("assinado_professor_por", sa.String(length=255), nullable=True),
        sa.Column("assinado_professor_em", sa.DateTime(timezone=True), nullable=True),
        sa.Column("justificativa_professor", sa.Text(), nullable=True),
        sa.Column(
            "status_gestor",
            postgresql.ENUM("PENDENTE", "ASSINADO", "RECUSADO", name="status_assinatura_papel_enum", create_type=False),
            server_default="PENDENTE",
            nullable=False,
        ),
        sa.Column("assinado_gestor_por", sa.String(length=255), nullable=True),
        sa.Column("assinado_gestor_em", sa.DateTime(timezone=True), nullable=True),
        sa.Column("justificativa_gestor", sa.Text(), nullable=True),
        sa.Column(
            "status_aluno",
            postgresql.ENUM("PENDENTE", "ASSINADO", "RECUSADO", name="status_assinatura_papel_enum", create_type=False),
            server_default="PENDENTE",
            nullable=False,
        ),
        sa.Column("assinado_aluno_por", sa.String(length=255), nullable=True),
        sa.Column("assinado_aluno_em", sa.DateTime(timezone=True), nullable=True),
        sa.Column("justificativa_aluno", sa.Text(), nullable=True),
        sa.Column("registro_historico", postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'[]'::jsonb"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["aluno_id"], ["alunos.id"], name=op.f("fk_assinaturas_ciclo_modulo_aluno_id_alunos"), ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["contrato_id"], ["contratos.id"], name=op.f("fk_assinaturas_ciclo_modulo_contrato_id_contratos"), ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["documento_id"], ["documentos.id"], name=op.f("fk_assinaturas_ciclo_modulo_documento_id_documentos"), ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], name=op.f("fk_assinaturas_ciclo_modulo_tenant_id_tenants"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_assinaturas_ciclo_modulo")),
    )
    op.create_index(op.f("ix_assinaturas_ciclo_modulo_tenant_id"), "assinaturas_ciclo_modulo", ["tenant_id"], unique=False)
    op.create_index(op.f("ix_assinaturas_ciclo_modulo_aluno_id"), "assinaturas_ciclo_modulo", ["aluno_id"], unique=False)
    op.create_index(op.f("ix_assinaturas_ciclo_modulo_modulo_semestre"), "assinaturas_ciclo_modulo", ["modulo_semestre"], unique=False)

    op.create_table(
        "observacoes_ocorrencias",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("aluno_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("contrato_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("autor_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("autor_nome", sa.String(length=255), nullable=False),
        sa.Column(
            "tipo",
            postgresql.ENUM("OBSERVACAO", "OCORRENCIA", "ADVERTENCIA", "ELOGIO", "ACOMPANHAMENTO", name="tipo_observacao_enum", create_type=False),
            server_default="OBSERVACAO",
            nullable=False,
        ),
        sa.Column("ciclo_referencia", sa.String(length=80), nullable=True),
        sa.Column("titulo", sa.String(length=255), nullable=False),
        sa.Column("descricao", sa.Text(), nullable=False),
        sa.Column("data_evento", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["aluno_id"], ["alunos.id"], name=op.f("fk_observacoes_ocorrencias_aluno_id_alunos"), ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["autor_user_id"], ["usuarios.id"], name=op.f("fk_observacoes_ocorrencias_autor_user_id_usuarios"), ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["contrato_id"], ["contratos.id"], name=op.f("fk_observacoes_ocorrencias_contrato_id_contratos"), ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], name=op.f("fk_observacoes_ocorrencias_tenant_id_tenants"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_observacoes_ocorrencias")),
    )
    op.create_index(op.f("ix_observacoes_ocorrencias_tenant_id"), "observacoes_ocorrencias", ["tenant_id"], unique=False)
    op.create_index(op.f("ix_observacoes_ocorrencias_aluno_id"), "observacoes_ocorrencias", ["aluno_id"], unique=False)
    op.create_index(op.f("ix_observacoes_ocorrencias_data_evento"), "observacoes_ocorrencias", ["data_evento"], unique=False)

    op.execute("ALTER TABLE solicitacoes_documentos ENABLE ROW LEVEL SECURITY;")
    op.execute("ALTER TABLE assinaturas_ciclo_modulo ENABLE ROW LEVEL SECURITY;")
    op.execute("ALTER TABLE observacoes_ocorrencias ENABLE ROW LEVEL SECURITY;")


def downgrade() -> None:
    op.drop_table("observacoes_ocorrencias")
    op.drop_table("assinaturas_ciclo_modulo")
    op.drop_index(op.f("ix_documentos_solicitacao_id"), table_name="documentos")
    op.drop_index(op.f("ix_documentos_contrato_id"), table_name="documentos")
    op.drop_constraint(op.f("fk_documentos_solicitacao_id_solicitacoes_documentos"), "documentos", type_="foreignkey")
    op.drop_constraint(op.f("fk_documentos_contrato_id_contratos"), "documentos", type_="foreignkey")
    op.drop_column("documentos", "fase_contrato")
    op.drop_column("documentos", "solicitacao_id")
    op.drop_column("documentos", "contrato_id")
    op.drop_table("solicitacoes_documentos")
    op.drop_column("contratos", "observacoes_contratacao")
    op.drop_column("contratos", "etapa")
    op.drop_column("contratos", "tipo_vinculo")
    postgresql.ENUM(name="tipo_observacao_enum").drop(op.get_bind(), checkfirst=True)
    postgresql.ENUM(name="status_assinatura_papel_enum").drop(op.get_bind(), checkfirst=True)
    postgresql.ENUM(name="status_solicitacao_documento_enum").drop(op.get_bind(), checkfirst=True)
    postgresql.ENUM(name="fase_documento_contrato_enum").drop(op.get_bind(), checkfirst=True)
    postgresql.ENUM(name="etapa_contrato_enum").drop(op.get_bind(), checkfirst=True)
