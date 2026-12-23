'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Lock,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { SolicitacaoDocumentoItem } from '@/lib/types';
import {
  formatSolicitacaoTitulo,
  getSituacaoEntregaBadge,
  getSituacaoPrazoBadge,
  getSolicitacaoDocLabel,
  isDocLabelRedundantInTitle,
} from '@/domains/solicitacoes/domain/solicitacaoRules';
import { formatDeadlineBr } from '@/lib/utils';

interface StudentSolicitacoesPanelProps {
  onSelectSolicitacao?: (solicitacao: SolicitacaoDocumentoItem) => void;
}

export default function StudentSolicitacoesPanel({
  onSelectSolicitacao,
}: StudentSolicitacoesPanelProps) {
  const { student, solicitacoes } = useApp();
  const [activeTab, setActiveTab] = React.useState<'ABERTAS' | 'HISTORICO'>('ABERTAS');

  const { abertasList, historicoList, urgentesCount } = useMemo(() => {
    const priority: Record<string, number> = {
      ATRASADO: 1,
      RECUSADO_REENVIO: 2,
      PROXIMO_PRAZO: 3,
      PENDENTE: 4,
      ENVIADO: 5,
      CONCLUIDO: 6,
      CANCELADO: 7,
    };
    const mine = solicitacoes.filter((s) => s.alunoId === student.id);
    const abertas = mine
      .filter((s) => s.podeEnviar && s.status !== 'CANCELADO' && s.situacaoPrazo !== 'CANCELADO')
      .sort((a, b) => (priority[a.situacaoPrazo] || 9) - (priority[b.situacaoPrazo] || 9));
    const historico = mine
      .filter((s) => !s.podeEnviar || s.status === 'CANCELADO' || s.situacaoPrazo === 'CANCELADO')
      .sort((a, b) => {
        const ta = new Date(b.enviadoEm || b.createdAt || b.prazoLimite).getTime();
        const tb = new Date(a.enviadoEm || a.createdAt || a.prazoLimite).getTime();
        return (isNaN(ta) ? 0 : ta) - (isNaN(tb) ? 0 : tb);
      });
    const urgentes = abertas.filter(
      (s) =>
        s.situacaoPrazo === 'ATRASADO' ||
        s.situacaoPrazo === 'PROXIMO_PRAZO' ||
        s.situacaoPrazo === 'RECUSADO_REENVIO'
    ).length;
    return { abertasList: abertas, historicoList: historico, urgentesCount: urgentes };
  }, [solicitacoes, student.id]);

  const studentSolicitacoes = activeTab === 'ABERTAS' ? abertasList : historicoList;
  const abertasCount = abertasList.length;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-lg p-6 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3.5">
        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <ClipboardList className="w-5 h-5 text-[#085078] dark:text-cyan-400" />
          <span>Solicitações da Coordenação</span>
        </h2>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200">
            {abertasCount} {abertasCount === 1 ? 'aberta' : 'abertas'}
          </span>
          {urgentesCount > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 font-semibold text-amber-800 dark:text-amber-300">
              {urgentesCount} {urgentesCount === 1 ? 'urgente' : 'urgentes'}
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 max-w-md">
        <button
          type="button"
          onClick={() => setActiveTab('ABERTAS')}
          className={`h-9 px-3 rounded-lg text-xs transition-all cursor-pointer ${
            activeTab === 'ABERTAS'
              ? 'bg-[#085078] text-white font-bold shadow-xs'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white font-medium'
          }`}
        >
          Abertas ({abertasList.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('HISTORICO')}
          className={`h-9 px-3 rounded-lg text-xs transition-all cursor-pointer ${
            activeTab === 'HISTORICO'
              ? 'bg-[#085078] text-white font-bold shadow-xs'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white font-medium'
          }`}
        >
          Histórico ({historicoList.length})
        </button>
      </div>

      {studentSolicitacoes.length === 0 ? (
        <div className="p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-slate-200/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0">
            {activeTab === 'ABERTAS' ? (
              <Lock className="w-5 h-5" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-500" />
            )}
          </div>
          <p className="text-sm font-bold text-slate-900 dark:text-white">
            {activeTab === 'ABERTAS'
              ? 'Nenhuma solicitação aberta no momento'
              : 'Nenhuma solicitação encerrada no histórico'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {activeTab === 'ABERTAS' && abertasCount === 0 && (
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>
                Nenhuma solicitação pendente de envio no momento. Novos envios dependem de nova solicitação da coordenação.
              </span>
            </div>
          )}

          {studentSolicitacoes.map((sol) => {
            const situacaoBadge = getSituacaoPrazoBadge(sol.situacaoPrazo);
            const entregaBadge = getSituacaoEntregaBadge(sol.situacaoEntrega);
            const isOverdue = sol.situacaoPrazo === 'ATRASADO';
            const isNearDeadline = sol.situacaoPrazo === 'PROXIMO_PRAZO';
            const isRejected = sol.situacaoPrazo === 'RECUSADO_REENVIO';
            const tipoDocLabel = getSolicitacaoDocLabel(String(sol.tipoDocumento), student.tipoVinculo);
            const tituloExibido = formatSolicitacaoTitulo(sol.titulo || tipoDocLabel);
            const showDocBadge =
              Boolean(sol.titulo) && !isDocLabelRedundantInTitle(tituloExibido, tipoDocLabel);

            const borderLeft =
              isOverdue || isRejected
                ? 'border-l-rose-500'
                : isNearDeadline
                ? 'border-l-amber-500'
                : sol.situacaoPrazo === 'CONCLUIDO'
                ? 'border-l-emerald-500'
                : sol.situacaoPrazo === 'ENVIADO'
                ? 'border-l-sky-500'
                : sol.podeEnviar
                ? 'border-l-[#085078]'
                : 'border-l-slate-400';

            const cardBg = isOverdue
              ? 'bg-rose-50/40 dark:bg-rose-950/15 border-rose-200/80 dark:border-rose-900/40'
              : isNearDeadline
              ? 'bg-amber-50/40 dark:bg-amber-950/15 border-amber-200/80 dark:border-amber-900/40'
              : 'bg-slate-50/50 dark:bg-slate-800/30 border-slate-200 dark:border-slate-800';

            return (
              <div
                key={sol.id}
                className={`p-4 rounded-lg border border-l-4 ${borderLeft} ${cardBg} space-y-2.5 text-xs`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-slate-900 dark:text-white">
                        {tituloExibido}
                      </span>
                      {showDocBadge && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-200/70 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                          {tipoDocLabel}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                        {sol.faseContrato === 'DURANTE_CONTRATO' ? 'Durante o Contrato' : 'Contratação'}
                      </span>
                    </div>

                    {sol.criadoPorNome && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Solicitado por: <span className="font-medium text-slate-700 dark:text-slate-300">{sol.criadoPorNome}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${situacaoBadge.className}`}
                    >
                      {situacaoBadge.label}
                    </span>
                    {entregaBadge && (
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${entregaBadge.className}`}
                      >
                        {entregaBadge.label}
                      </span>
                    )}
                  </div>
                </div>

                {sol.descricao && (
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {formatSolicitacaoTitulo(sol.descricao)}
                  </p>
                )}

                {sol.justificativaRecusa && (
                  <div className="border-l-4 border-l-rose-500 bg-rose-500/5 dark:bg-rose-500/10 rounded-r-lg p-3">
                    <p className="text-xs text-slate-700 dark:text-slate-200">
                      <strong className="font-bold text-rose-600 dark:text-rose-400">
                        Justificativa da recusa:{' '}
                      </strong>
                      {formatSolicitacaoTitulo(sol.justificativaRecusa)}
                    </p>
                  </div>
                )}

                {isOverdue && sol.podeEnviar && (
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-300">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>Prazo limite vencido. O envio será registrado como entregue em atraso.</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/60 dark:border-slate-800/70">
                  <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#085078] dark:text-cyan-400" />
                      Prazo limite: {formatDeadlineBr(sol.prazoLimite)}
                    </span>
                    {sol.enviadoEm && (
                      <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                        <Clock className="w-3.5 h-3.5" />
                        Enviado em {formatDeadlineBr(sol.enviadoEm)}
                      </span>
                    )}
                  </div>

                  {sol.podeEnviar ? (
                    onSelectSolicitacao ? (
                      <button
                        type="button"
                        onClick={() => onSelectSolicitacao(sol)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#085078] hover:bg-[#063f60] text-white transition-colors shadow-xs cursor-pointer"
                      >
                        {sol.status === 'RECUSADO' ? (
                          <RefreshCw className="w-3.5 h-3.5" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>{sol.status === 'RECUSADO' ? 'Corrigir e Reenviar' : 'Enviar Documento'}</span>
                      </button>
                    ) : (
                      <Link
                        href={`/estudante/enviar?solicitacao=${sol.id}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#085078] hover:bg-[#063f60] text-white transition-colors shadow-xs"
                      >
                        {sol.status === 'RECUSADO' ? (
                          <RefreshCw className="w-3.5 h-3.5" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>{sol.status === 'RECUSADO' ? 'Corrigir e Reenviar' : 'Enviar Documento'}</span>
                      </Link>
                    )
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
