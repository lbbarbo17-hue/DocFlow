import enum

class TipoTenant(str, enum.Enum):
    INSTITUICAO = "INSTITUICAO"
    EMPRESA = "EMPRESA"

class TipoVinculo(str, enum.Enum):
    APRENDIZ = "APRENDIZ"
    ESTAGIARIO = "ESTAGIARIO"

class PerfilUsuario(str, enum.Enum):
    ADMIN = "ADMIN"
    COORDENADOR = "COORDENADOR"
    RH = "RH"
    ESTUDANTE = "ESTUDANTE"

class StatusAluno(str, enum.Enum):
    ATIVO = "ATIVO"
    INATIVO = "INATIVO"
    CONCLUIDO = "CONCLUIDO"
    TRANCADO = "TRANCADO"

class StatusDocumento(str, enum.Enum):
    PENDENTE = "PENDENTE"
    EM_ANALISE = "EM_ANALISE"
    APROVADO = "APROVADO"
    RECUSADO = "RECUSADO"
    EXPIRADO = "EXPIRADO"

class TipoDocumento(str, enum.Enum):
    RG = "RG"
    CPF = "CPF"
    COMPROVANTE_RESIDENCIA = "COMPROVANTE_RESIDENCIA"
    COMPROVANTE_MATRICULA = "COMPROVANTE_MATRICULA"
    CONTRATO_APRENDIZAGEM = "CONTRATO_APRENDIZAGEM"
    TERMO_COMPROMISSO_ESTAGIO = "TERMO_COMPROMISSO_ESTAGIO"
    APOLICE_SEGURO = "APOLICE_SEGURO"
    OUTROS = "OUTROS"

class AcaoAuditoria(str, enum.Enum):
    INSERT = "INSERT"
    UPDATE = "UPDATE"
    DELETE = "DELETE"
    LOGIN = "LOGIN"
    UPLOAD = "UPLOAD"
    APROVACAO = "APROVACAO"
    RECUSA = "RECUSA"
    DOWNLOAD = "DOWNLOAD"


class EtapaContrato(str, enum.Enum):
    CONTRATACAO = "CONTRATACAO"
    VIGENTE = "VIGENTE"
    RENOVACAO = "RENOVACAO"
    ENCERRADO = "ENCERRADO"
    RESCINDIDO = "RESCINDIDO"


class FaseDocumentoContrato(str, enum.Enum):
    CONTRATACAO = "CONTRATACAO"
    DURANTE_CONTRATO = "DURANTE_CONTRATO"


class StatusSolicitacaoDocumento(str, enum.Enum):
    PENDENTE = "PENDENTE"
    ENVIADO = "ENVIADO"
    RECUSADO = "RECUSADO"
    CONCLUIDO = "CONCLUIDO"
    CANCELADO = "CANCELADO"


class PapelAssinatura(str, enum.Enum):
    PROFESSOR = "PROFESSOR"
    GESTOR_COORDENADOR = "GESTOR_COORDENADOR"
    ALUNO = "ALUNO"


class StatusAssinaturaPapel(str, enum.Enum):
    PENDENTE = "PENDENTE"
    ASSINADO = "ASSINADO"
    RECUSADO = "RECUSADO"


class TipoObservacao(str, enum.Enum):
    OBSERVACAO = "OBSERVACAO"
    OCORRENCIA = "OCORRENCIA"
    ADVERTENCIA = "ADVERTENCIA"
    ELOGIO = "ELOGIO"
    ACOMPANHAMENTO = "ACOMPANHAMENTO"
