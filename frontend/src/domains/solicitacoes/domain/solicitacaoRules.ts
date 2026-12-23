import {
  DocumentItem,
  SituacaoEntrega,
  SituacaoPrazo,
  SolicitacaoDocumentoItem,
  StatusSolicitacaoDocumento,
  TipoVinculo,
} from '@/lib/types';
import { toBackendTipoDocumento } from '@/domains/documentos/domain/documentMapping';
import { SolicitacaoResponse } from '@/lib/api';

function parsePrazoDate(prazoLimite: string): Date {
  if (prazoLimite.length === 10 && prazoLimite[4] === '-' && prazoLimite[7] === '-') {
    return new Date(`${prazoLimite}T23:59:59`);
  }
  return new Date(prazoLimite);
}

export function computeSituacaoPrazo(
  status: StatusSolicitacaoDocumento,
  prazoLimite: string
): SituacaoPrazo {
  if (status === 'CONCLUIDO') return 'CONCLUIDO';
  if (status === 'CANCELADO') return 'CANCELADO';
  if (status === 'ENVIADO') return 'ENVIADO';
  if (status === 'RECUSADO') return 'RECUSADO_REENVIO';

  const now = new Date();
  const deadline = parsePrazoDate(prazoLimite);
  if (isNaN(deadline.getTime())) return 'PENDENTE';

  const diffMs = deadline.getTime() - now.getTime();
  if (diffMs < 0) return 'ATRASADO';
  if (diffMs <= 5 * 24 * 60 * 60 * 1000) return 'PROXIMO_PRAZO';
  return 'PENDENTE';
}

export function computeSituacaoEntrega(
  enviadoEm: string | undefined,
  prazoLimite: string
): SituacaoEntrega | undefined {
  if (!enviadoEm) return undefined;
  const sentAt = new Date(enviadoEm);
  const deadline = parsePrazoDate(prazoLimite);
  if (isNaN(sentAt.getTime()) || isNaN(deadline.getTime())) return undefined;
  return sentAt.getTime() > deadline.getTime() ? 'EM_ATRASO' : 'NO_PRAZO';
}

export function mapSolicitacaoResponseToItem(s: SolicitacaoResponse): SolicitacaoDocumentoItem {
  const situacaoEntrega =
    s.situacao_entrega ||
    (s.enviado_em ? computeSituacaoEntrega(s.enviado_em, s.prazo_limite) : undefined) ||
    (typeof s.entregue_em_atraso === 'boolean'
      ? s.entregue_em_atraso
        ? 'EM_ATRASO'
        : 'NO_PRAZO'
      : undefined);

  return {
    id: s.id,
    alunoId: s.aluno_id,
    contratoId: s.contrato_id || undefined,
    criadoPorNome: s.criado_por_nome || undefined,
    tipoDocumento: s.tipo_documento,
    faseContrato: s.fase_contrato,
    titulo: s.titulo,
    descricao: s.descricao || undefined,
    prazoLimite: s.prazo_limite,
    status: s.status,
    situacaoPrazo: s.situacao_prazo || computeSituacaoPrazo(s.status, s.prazo_limite),
    podeEnviar:
      s.pode_enviar ??
      (s.status === 'PENDENTE' ||
        (s.status === 'RECUSADO' && Boolean(s.justificativa_recusa?.trim()))),
    documentoId: s.documento_id || undefined,
    enviadoEm: s.enviado_em || undefined,
    entregueEmAtraso:
      typeof s.entregue_em_atraso === 'boolean'
        ? s.entregue_em_atraso
        : situacaoEntrega
        ? situacaoEntrega === 'EM_ATRASO'
        : undefined,
    situacaoEntrega,
    justificativaRecusa: s.justificativa_recusa || undefined,
    historicoPrazos: s.historico_prazos || [],
    createdAt: s.created_at,
  };
}

/**
 * Regra estrita de bloqueio de envio avulso:
 * o estudante so envia quando ha solicitacao ativa (PENDENTE/RECUSADO) para o item
 * ou o documento do checklist esta explicitamente RECUSADO com justificativa obrigatoria.
 */
export function findActiveSolicitacaoForDocument(
  doc: Pick<DocumentItem, 'id' | 'tipo' | 'status' | 'solicitacaoId'>,
  alunoId: string,
  tipoVinculo: TipoVinculo,
  solicitacoes: SolicitacaoDocumentoItem[]
): SolicitacaoDocumentoItem | undefined {
  const apiTipo = toBackendTipoDocumento(doc.tipo, tipoVinculo);
  return solicitacoes.find((s) => {
    if (s.alunoId !== alunoId) return false;
    if (!s.podeEnviar && s.status !== 'PENDENTE' && s.status !== 'RECUSADO') return false;
    if (s.status === 'RECUSADO' && !s.justificativaRecusa?.trim()) return false;
    if (doc.solicitacaoId && s.id === doc.solicitacaoId) return true;
    return toBackendTipoDocumento(s.tipoDocumento, tipoVinculo) === apiTipo;
  });
}

export function canStudentUploadDocument(
  doc: Pick<DocumentItem, 'id' | 'tipo' | 'status' | 'solicitacaoId' | 'justificativaRecusa'>,
  alunoId: string,
  tipoVinculo: TipoVinculo,
  solicitacoes: SolicitacaoDocumentoItem[]
): { allowed: boolean; solicitacao?: SolicitacaoDocumentoItem; reason?: string } {
  const activeSolicitacao = findActiveSolicitacaoForDocument(
    doc,
    alunoId,
    tipoVinculo,
    solicitacoes
  );

  if (activeSolicitacao) {
    return { allowed: true, solicitacao: activeSolicitacao };
  }

  if (doc.status === 'RECUSADO' && Boolean(doc.justificativaRecusa?.trim())) {
    return { allowed: true };
  }

  return {
    allowed: false,
    reason:
      'Envio avulso bloqueado: este documento depende de uma solicitação com prazo criada pela coordenação ou de recusa com justificativa para reenvio.',
  };
}

const TITULO_ACCENT_FIXES: Array<[RegExp, string]> = [
  [/\bFrequencia\b/g, 'Frequência'],
  [/\bfrequencia\b/g, 'frequência'],
  [/\bFREQUENCIA\b/g, 'FREQUÊNCIA'],
  [/\bInstituicao\b/g, 'Instituição'],
  [/\binstituicao\b/g, 'instituição'],
  [/\bINSTITUICAO\b/g, 'INSTITUIÇÃO'],
  [/\bSolicitacao\b/g, 'Solicitação'],
  [/\bsolicitacao\b/g, 'solicitação'],
  [/\bPendencia\b/g, 'Pendência'],
  [/\bpendencia\b/g, 'pendência'],
  [/\bObservacao\b/g, 'Observação'],
  [/\bobservacao\b/g, 'observação'],
  [/\bConclusao\b/g, 'Conclusão'],
  [/\bconclusao\b/g, 'conclusão'],
  [/\bApolice\b/g, 'Apólice'],
  [/\bapolice\b/g, 'apólice'],
  [/\bAPOLICE\b/g, 'APÓLICE'],
  [/\bEstagio\b/g, 'Estágio'],
  [/\bestagio\b/g, 'estágio'],
  [/\bESTAGIO\b/g, 'ESTÁGIO'],
  [/\bEstagiario\b/g, 'Estagiário'],
  [/\bestagiario\b/g, 'estagiário'],
  [/\bESTAGIARIO\b/g, 'ESTAGIÁRIO'],
  [/\bDeclaracao\b/g, 'Declaração'],
  [/\bdeclaracao\b/g, 'declaração'],
  [/\bMatricula\b/g, 'Matrícula'],
  [/\bmatricula\b/g, 'matrícula'],
  [/\bResidencia\b/g, 'Residência'],
  [/\bresidencia\b/g, 'residência'],
  [/\bUltimos\b/g, 'Últimos'],
  [/\bultimos\b/g, 'últimos'],
  [/\bLegivel\b/g, 'Legível'],
  [/\blegivel\b/g, 'legível'],
  [/\bVisivel\b/g, 'Visível'],
  [/\bvisivel\b/g, 'visível'],
  [/\bCopia\b/g, 'Cópia'],
  [/\bcopia\b/g, 'cópia'],
  [/\bTecnico\b/g, 'Técnico'],
  [/\btecnico\b/g, 'técnico'],
  [/\bAcademico\b/g, 'Acadêmico'],
  [/\bacademico\b/g, 'acadêmico'],
];

/**
 * Corrige acentuação de termos documentais comuns nos títulos exibidos sem alterar dados persistidos.
 */
export function formatSolicitacaoTitulo(titulo: string): string {
  return TITULO_ACCENT_FIXES.reduce(
    (acc, [pattern, replacement]) => acc.replace(pattern, replacement),
    titulo
  );
}

const HISTORICO_EVENTO_LABELS: Record<string, string> = {
  SOLICITACAO_CRIADA: 'Solicitação aberta',
  PRAZO_ATUALIZADO: 'Prazo atualizado',
  SOLICITACAO_CANCELADA: 'Solicitação cancelada',
  DOCUMENTO_ENVIADO: 'Documento enviado',
  SOLICITACAO_CONCLUIDA: 'Solicitação concluída',
  DOCUMENTO_RECUSADO_REENVIO: 'Recusado para reenvio',
};

/**
 * Converte códigos de eventos do histórico de prazos em rótulos legíveis.
 */
export function formatPrazoHistoricoEvento(evento: string): string {
  if (HISTORICO_EVENTO_LABELS[evento]) {
    return HISTORICO_EVENTO_LABELS[evento];
  }
  const cleaned = evento.replace(/_/g, ' ').toLowerCase().trim();
  return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : 'Atualização';
}

function stripAccentsLower(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Verifica se o título da solicitação já menciona o tipo do documento para evitar repetição visual.
 */
export function isDocLabelRedundantInTitle(titulo: string, docLabel: string): boolean {
  const normTitle = stripAccentsLower(titulo);
  const coreDoc = stripAccentsLower(docLabel.replace(/\([^)]*\)/g, ''));
  if (!normTitle || !coreDoc) return false;
  if (normTitle.includes(coreDoc)) return true;

  const acronyms = Array.from(docLabel.matchAll(/\(([^)]+)\)/g)).map((m) =>
    stripAccentsLower(m[1])
  );
  if (acronyms.some((acr) => acr.length >= 2 && new RegExp(`\\b${acr}\\b`).test(normTitle))) {
    return true;
  }

  const keywords = coreDoc
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !['com', 'para', 'dos', 'das'].includes(w));
  return keywords.some((kw) => normTitle.includes(kw));
}

export function getSolicitacaoDocLabel(
  tipoDocumento: string,
  tipoVinculo: TipoVinculo = 'APRENDIZ'
): string {
  switch (tipoDocumento) {
    case 'RG':
      return 'RG (Identidade)';
    case 'CPF':
      return 'CPF';
    case 'COMPROVANTE_RESIDENCIA':
      return 'Comprovante de Residência';
    case 'COMPROVANTE_MATRICULA':
      return tipoVinculo === 'ESTAGIARIO' ? 'Declaração de Matrícula' : 'Frequência Escolar';
    case 'CONTRATO_APRENDIZAGEM':
      return 'Contrato de Aprendizagem (CTPS)';
    case 'TERMO_COMPROMISSO_ESTAGIO':
      return 'Termo de Compromisso de Estágio (TCE)';
    case 'CONTRATO_TCE':
      return tipoVinculo === 'ESTAGIARIO'
        ? 'Termo de Compromisso de Estágio (TCE)'
        : 'Contrato de Aprendizagem (CTPS)';
    case 'APOLICE_SEGURO':
      return 'Apólice de Seguro';
    default:
      return 'Outros Documentos';
  }
}

export function getSituacaoPrazoBadge(situacao: SituacaoPrazo) {
  switch (situacao) {
    case 'CONCLUIDO':
      return {
        label: 'Concluído',
        className:
          'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60',
      };
    case 'ENVIADO':
      return {
        label: 'Enviado / Em análise',
        className:
          'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border-sky-200 dark:border-sky-800/60',
      };
    case 'RECUSADO_REENVIO':
      return {
        label: 'Recusado para reenvio',
        className:
          'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-200 border-rose-300 dark:border-rose-800',
      };
    case 'ATRASADO':
      return {
        label: 'Atrasado',
        className:
          'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800/60',
      };
    case 'PROXIMO_PRAZO':
      return {
        label: 'Próximo do prazo',
        className:
          'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800/60',
      };
    case 'CANCELADO':
      return {
        label: 'Cancelado',
        className:
          'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 border-slate-200 dark:border-slate-700',
      };
    default:
      return {
        label: 'Aguardando envio',
        className:
          'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
      };
  }
}

export function getSituacaoEntregaBadge(situacaoEntrega?: SituacaoEntrega) {
  if (situacaoEntrega === 'NO_PRAZO') {
    return {
      label: 'Enviado no prazo',
      className:
        'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60',
    };
  }
  if (situacaoEntrega === 'EM_ATRASO') {
    return {
      label: 'Enviado em atraso',
      className:
        'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800/60',
    };
  }
  return null;
}
