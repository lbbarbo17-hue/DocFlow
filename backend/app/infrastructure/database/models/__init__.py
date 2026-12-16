from app.infrastructure.database.models.base import Base
from app.infrastructure.database.models.tenant import Tenant
from app.infrastructure.database.models.catalogo import Instituicao, Empresa
from app.infrastructure.database.models.usuario import Usuario
from app.infrastructure.database.models.turma import Turma
from app.infrastructure.database.models.aluno import Aluno, DadosAprendiz, DadosEstagiario
from app.infrastructure.database.models.contrato import Contrato
from app.infrastructure.database.models.documento import Documento
from app.infrastructure.database.models.solicitacao_documento import SolicitacaoDocumento
from app.infrastructure.database.models.assinatura_ciclo import AssinaturaCicloModulo
from app.infrastructure.database.models.observacao_ocorrencia import ObservacaoOcorrencia
from app.infrastructure.database.models.audit_log import AuditLog

__all__ = [
    "Base",
    "Tenant",
    "Instituicao",
    "Empresa",
    "Usuario",
    "Turma",
    "Aluno",
    "DadosAprendiz",
    "DadosEstagiario",
    "Contrato",
    "Documento",
    "SolicitacaoDocumento",
    "AssinaturaCicloModulo",
    "ObservacaoOcorrencia",
    "AuditLog"
]
