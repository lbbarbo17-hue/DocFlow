export type UserRole = 'ESTUDANTE' | 'COORDENADOR' | 'SUPERADMIN';

export type TipoVinculo = 'ESTAGIARIO' | 'APRENDIZ';

export type TipoDocumento =
  | 'RG'
  | 'CPF'
  | 'COMPROVANTE_RESIDENCIA'
  | 'COMPROVANTE_MATRICULA'
  | 'CONTRATO_TCE'
  | 'DOC_RESPONSAVEL'
  | 'TITULO_ELEITOR'
  | 'CERTIFICADO_RESERVISTA'
  | 'CARTEIRA_TRABALHO'
  | 'DADOS_BANCARIOS'
  | 'APOLICE_SEGURO'
  | 'OUTROS_ANEXOS';

export type StatusDocumento =
  | 'PENDENTE'
  | 'EM_ANALISE'
  | 'APROVADO'
  | 'RECUSADO'
  | 'EXPIRADO'
  | 'VENCENDO';

export type NivelRisco = 'BAIXO' | 'MEDIO' | 'CRITICO';

export type EtapaContrato =
  | 'CONTRATACAO'
  | 'VIGENTE'
  | 'RENOVACAO'
  | 'ENCERRADO'
  | 'RESCINDIDO';

export type FaseDocumentoContrato = 'CONTRATACAO' | 'DURANTE_CONTRATO';

export type StatusSolicitacaoDocumento =
  | 'PENDENTE'
  | 'ENVIADO'
  | 'RECUSADO'
  | 'CONCLUIDO'
  | 'CANCELADO';

export type SituacaoPrazo =
  | 'PENDENTE'
  | 'PROXIMO_PRAZO'
  | 'ATRASADO'
  | 'ENVIADO'
  | 'RECUSADO_REENVIO'
  | 'CONCLUIDO'
  | 'CANCELADO';

export type SituacaoEntrega = 'NO_PRAZO' | 'EM_ATRASO';

export type PapelAssinatura = 'PROFESSOR' | 'GESTOR_COORDENADOR' | 'ALUNO';

export type StatusAssinaturaPapel = 'PENDENTE' | 'ASSINADO' | 'RECUSADO';

export type TipoObservacao =
  | 'OBSERVACAO'
  | 'OCORRENCIA'
  | 'ADVERTENCIA'
  | 'ELOGIO'
  | 'ACOMPANHAMENTO';

export interface PrazoHistoricoEvento {
  evento: string;
  prazo_limite: string;
  ator: string;
  detalhe?: string | null;
  situacao_entrega?: SituacaoEntrega;
  enviado_em?: string;
  registrado_em: string;
}

export interface SolicitacaoDocumentoItem {
  id: string;
  alunoId: string;
  contratoId?: string;
  criadoPorNome?: string;
  tipoDocumento: TipoDocumento | string;
  faseContrato: FaseDocumentoContrato;
  titulo: string;
  descricao?: string;
  prazoLimite: string;
  status: StatusSolicitacaoDocumento;
  situacaoPrazo: SituacaoPrazo;
  podeEnviar: boolean;
  documentoId?: string;
  enviadoEm?: string;
  entregueEmAtraso?: boolean;
  situacaoEntrega?: SituacaoEntrega;
  justificativaRecusa?: string;
  historicoPrazos: PrazoHistoricoEvento[];
  createdAt?: string;
}

export interface CicloAssinaturaItem {
  id: string;
  alunoId: string;
  contratoId?: string;
  documentoId?: string;
  moduloSemestre: string;
  titulo: string;
  statusProfessor: StatusAssinaturaPapel;
  assinadoProfessorPor?: string;
  assinadoProfessorEm?: string;
  justificativaProfessor?: string;
  statusGestor: StatusAssinaturaPapel;
  assinadoGestorPor?: string;
  assinadoGestorEm?: string;
  justificativaGestor?: string;
  statusAluno: StatusAssinaturaPapel;
  assinadoAlunoPor?: string;
  assinadoAlunoEm?: string;
  justificativaAluno?: string;
  registroHistorico: Array<{
    evento: string;
    ator: string;
    detalhe: string;
    registrado_em: string;
  }>;
}

export interface ObservacaoOcorrenciaItem {
  id: string;
  alunoId: string;
  contratoId?: string;
  autorNome: string;
  tipo: TipoObservacao;
  cicloReferencia?: string;
  titulo: string;
  descricao: string;
  dataEvento: string;
}

export interface DocumentItem {
  id: string;
  tipo: TipoDocumento;
  nomeExibicao: string;
  descricao: string;
  obrigatorio: boolean;
  status: StatusDocumento;
  condicional?: string;
  categoria?: 'OBRIGATORIO' | 'IDENTIFICACAO_APOIO' | 'COMPLEMENTAR';
  recorrente?: boolean;
  protecaoLgpd?: boolean;
  observacaoValidade?: string;
  nomeArquivoOriginal?: string;
  storageUuid?: string;
  tamanhoBytes?: number;
  mimeType?: string;
  fileHashSha256?: string;
  dataEnvio?: string;
  validadeAte?: string;
  diasParaVencer?: number;
  justificativaRecusa?: string;
  aprovadoPor?: string;
  dataAvaliacao?: string;
  faseContrato?: FaseDocumentoContrato;
  solicitacaoId?: string;
  contratoId?: string;
  conteudoSensivelSimulado?: {
    rgNumero?: string;
    rgFiliacaoMae?: string;
    rgFiliacaoPai?: string;
    rgDataNascimento?: string;
    cpfNumero?: string;
    enderecoCompleto?: string;
    semestreAtual?: string;
    instituicaoEnsino?: string;
    empresaConcedente?: string;
    valorBolsa?: string;
  };
}

export interface DadosAprendiz {
  numeroCtps?: string;
  serieCtps?: string;
  cbo?: string;
  cursoAprendizagem?: string;
  numeroContratoAprendizagem?: string;
}

export interface DadosEstagiario {
  numeroTce?: string;
  apoliceSeguro?: string;
  seguradora?: string;
  supervisorEmpresa?: string;
  cursoSuperiorTecnico?: string;
  semestreAtual?: string;
}

export interface Student {
  id: string;
  nome: string;
  cpf: string;
  email: string;
  senha?: string;
  telefone?: string;
  matricula: string;
  tipoVinculo: TipoVinculo;
  dataNascimento?: string;
  idade?: number;
  genero?: 'M' | 'F' | 'OUTRO';
  menorDeIdade?: boolean;
  dataAdmissao?: string;
  turmaId: string;
  turmaNome: string;
  curso: string;
  empresa: string;
  empresaId?: string;
  instituicao?: string;
  instituicaoId?: string;
  avatarUrl?: string;
  documentos: DocumentItem[];
  percentualConformidade: number;
  nivelRisco: NivelRisco;
  statusGeral: 'REGULAR' | 'PENDENTE' | 'ALERTA_CRITICO';
  dadosAprendiz?: DadosAprendiz;
  dadosEstagiario?: DadosEstagiario;
  contratoAtivo?: {
    id: string;
    numeroContrato: string;
    dataInicio: string;
    dataFim: string;
    valorBolsa?: string | number | null;
    ativo: boolean;
    etapa?: EtapaContrato;
    tipoVinculo?: TipoVinculo;
    instituicaoId?: string;
    empresaId?: string;
    observacoesContratacao?: string;
  };
}

export interface Instituicao {
  id: string;
  razaoSocial: string;
  nomeFantasia?: string;
  cnpj: string;
  cidade?: string;
  codigoMec?: string;
}

export interface Turma {
  id: string;
  codigo: string;
  nomeCurso: string;
  periodo: string;
  totalAlunos: number;
  conformidadeMedia: number;
  alunosEmRisco: number;
  alunosRegulares: number;
  instituicao?: string;
}

export interface Empresa {
  id: string;
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string;
  ramoAtuacao: string;
  contatoRh: string;
  emailRh: string;
  telefone?: string;
  cidade?: string;
  cidadeUf?: string;
}

export interface SystemUser {
  id: string;
  nome: string;
  email: string;
  senha?: string;
  role: UserRole;
  cargo: string;
  status: 'ATIVO' | 'INATIVO';
  ultimoAcesso: string;
  affiliationType?: 'INSTITUICAO' | 'EMPRESA';
  instituicao?: string;
  instituicaoId?: string;
  empresa?: string;
  empresaId?: string;
  avatarUrl?: string;
  telefone?: string;
  cpf?: string;
}

export interface UserProfileData {
  nome: string;
  email: string;
  telefone?: string;
  cpf?: string;
  avatarUrl?: string;
  cargo?: string;
}

export type AuditAction =
  | 'DOCUMENT_UPLOAD'
  | 'DOCUMENT_APPROVAL'
  | 'DOCUMENT_REJECTION'
  | 'DOCUMENT_VIEW_REDACTED'
  | 'DOCUMENT_VIEW_UNMASKED'
  | 'DOSSIER_BULK_DOWNLOAD'
  | 'USER_ROLE_CHANGED'
  | 'SYSTEM_CONFIG_UPDATED'
  | 'SYSTEM_MAGIC_BYTES_VALIDATION';

export interface AuditLog {
  id: string;
  timestampUtc: string;
  userId: string;
  userNome: string;
  userRole: UserRole;
  action: AuditAction;
  resourceId: string;
  resourceTipo: string;
  ipAddress: string;
  status: 'SUCCESS' | 'FAILURE' | 'BLOCKED';
  detalhes: string;
  sha256Hash: string;
  storageUuid?: string;
}
