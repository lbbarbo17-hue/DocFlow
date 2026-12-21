'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { Calendar, ChevronRight, ClipboardCheck, FileSearch } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { TipoVinculo } from '@/lib/types';
import {
  formatSolicitacaoTitulo,
  getSituacaoPrazoBadge,
  getSolicitacaoDocLabel,
} from '@/domains/solicitacoes/domain/solicitacaoRules';
import { formatDeadlineBr } from '@/lib/utils';

interface CoordinatorDashboardProps {
  onNavigateToDossier: (studentId: string, docId?: string) => void;
}

function formatTimeAgo(dateStr?: string): string {
  if (!dateStr) return 'Enviado recentemente';
  try {
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return dateStr;
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffMins < 1) return 'Enviado agora';
    if (diffMins < 60) return `Enviado há ${diffMins} min`;
    if (diffHours < 24) return `Enviado há ${diffHours}h`;
    if (diffDays === 1) return 'Enviado ontem';
    if (diffDays < 30) return `Enviado há ${diffDays} dias`;
    return `Enviado em ${date.toLocaleDateString('pt-BR')}`;
  } catch {
    return 'Enviado recentemente';
  }
}

export default function CoordinatorDashboard({ onNavigateToDossier }: CoordinatorDashboardProps) {
  const { studentsList, solicitacoes } = useApp();

  const visibleStudentIds = useMemo(
    () => new Set(studentsList.map((s) => s.id)),
    [studentsList]
  );

  const scopedSolicitacoes = useMemo(
    () => solicitacoes.filter((s) => visibleStudentIds.has(s.alunoId)),
    [solicitacoes, visibleStudentIds]
  );

  const urgentSolicitacoes = useMemo(() => {
    const priority: Record<string, number> = {
      ATRASADO: 1,
      RECUSADO_REENVIO: 2,
      PROXIMO_PRAZO: 3,
      ENVIADO: 4,
      PENDENTE: 5,
      CONCLUIDO: 6,
      CANCELADO: 7,
    };
    return [...scopedSolicitacoes]
      .filter((s) => s.situacaoPrazo !== 'CONCLUIDO' && s.situacaoPrazo !== 'CANCELADO')
      .sort((a, b) => {
        const diffPriority =
          (priority[a.situacaoPrazo] || 9) - (priority[b.situacaoPrazo] || 9);
        if (diffPriority !== 0) return diffPriority;
        const timeA = new Date(a.prazoLimite).getTime();
        const timeB = new Date(b.prazoLimite).getTime();
        if (isNaN(timeA) || isNaN(timeB)) return 0;
        return timeA - timeB;
      })
      .slice(0, 5);
  }, [scopedSolicitacoes]);

  const prazoSummary = useMemo(() => {
    let atrasadas = 0;
    let noPrazo = 0;
    let reenvio = 0;

    scopedSolicitacoes.forEach((s) => {
      if (s.situacaoPrazo === 'CANCELADO') return;
      if (s.situacaoPrazo === 'ATRASADO') {
        atrasadas += 1;
      } else if (s.situacaoPrazo === 'RECUSADO_REENVIO') {
        reenvio += 1;
      } else {
        noPrazo += 1;
      }
    });

    return { atrasadas, noPrazo, reenvio };
  }, [scopedSolicitacoes]);

  // Fila de documentos enviados aguardando parecer (status: EM_ANALISE)
  const pendingReviews = useMemo(() => {
    const list: Array<{
      studentId: string;
      studentNome: string;
      tipoVinculo: TipoVinculo;
      docId: string;
      docNome: string;
      dataEnvio?: string;
    }> = [];

    studentsList.forEach((s) => {
      s.documentos.forEach((doc) => {
        if (doc.status === 'EM_ANALISE') {
          list.push({
            studentId: s.id,
            studentNome: s.nome,
            tipoVinculo: s.tipoVinculo,
            docId: doc.id,
            docNome: doc.nomeExibicao,
            dataEnvio: doc.dataEnvio,
          });
        }
      });
    });

    return list;
  }, [studentsList]);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch animate-fadeIn">
      {/* COLUNA ESQUERDA: Solicitações & Prazos */}
      <div className="h-full min-h-[360px] lg:min-h-[400px] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 shadow-sm gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ClipboardCheck className="w-4 h-4 text-[#085078] dark:text-cyan-400 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
              Solicitações & Prazos
            </h2>
          </div>
          <Link
            href="/coordenador/solicitacoes"
            className="inline-flex items-center gap-0.5 text-xs font-medium text-[#085078] dark:text-cyan-400 hover:underline shrink-0"
          >
            Ver todas
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {urgentSolicitacoes.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-4">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Nenhuma solicitação pendente ou em atraso no momento.
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
              As solicitações com prazo próximo, recusadas ou atrasadas serão priorizadas aqui.
            </p>
          </div>
        ) : (
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden bg-slate-50/60 dark:bg-slate-950/40">
            {urgentSolicitacoes.map((sol) => {
              const st = studentsList.find((item) => item.id === sol.alunoId);
              const badge = getSituacaoPrazoBadge(sol.situacaoPrazo);
              const docLabel = getSolicitacaoDocLabel(
                sol.tipoDocumento,
                st?.tipoVinculo ?? 'APRENDIZ'
              );
              const tituloExibido = formatSolicitacaoTitulo(sol.titulo || docLabel);

              return (
                <button
                  key={sol.id}
                  type="button"
                  onClick={() => onNavigateToDossier(sol.alunoId, sol.documentoId)}
                  className="group w-full text-left px-3 py-2.5 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 transition-colors cursor-pointer flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                      {tituloExibido}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                      {st && (
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span className="text-slate-700 dark:text-slate-300 font-medium">
                            {st.nome}
                          </span>
                          <span
                            className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                              st.tipoVinculo === 'APRENDIZ'
                                ? 'bg-[#085078]/10 text-[#085078] border-[#085078]/20 dark:bg-cyan-500/10 dark:text-cyan-300 dark:border-cyan-500/20'
                                : 'bg-violet-500/10 text-violet-700 border-violet-500/20 dark:text-violet-300 dark:border-violet-500/20'
                            }`}
                          >
                            {st.tipoVinculo === 'APRENDIZ' ? 'Aprendiz' : 'Estagiário'}
                          </span>
                        </div>
                      )}
                      <span className="inline-flex items-center gap-1 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        <Calendar className="w-3 h-3 text-[#085078] dark:text-cyan-400 shrink-0" />
                        {formatDeadlineBr(sol.prazoLimite)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border whitespace-nowrap ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#085078] dark:group-hover:text-cyan-400 transition-colors" />
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div className="mt-auto pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              <strong className="font-mono text-rose-600 dark:text-rose-400">
                {prazoSummary.atrasadas}
              </strong>{' '}
              {prazoSummary.atrasadas === 1 ? 'atrasada' : 'atrasadas'}
            </span>
            {prazoSummary.reenvio > 0 && (
              <span>
                <strong className="font-mono text-amber-600 dark:text-amber-400">
                  {prazoSummary.reenvio}
                </strong>{' '}
                para reenvio
              </span>
            )}
            <span>
              <strong className="font-mono text-emerald-600 dark:text-emerald-400">
                {prazoSummary.noPrazo}
              </strong>{' '}
              no prazo
            </span>
          </div>
          <span className="text-[10px] text-slate-400 dark:text-slate-500">
            Exibindo até 5 prioritárias
          </span>
        </div>
      </div>

      {/* COLUNA DIREITA: Aguardando Parecer */}
      <div className="h-full min-h-[360px] lg:min-h-[400px] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 shadow-sm gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <FileSearch className="w-4 h-4 text-[#085078] dark:text-cyan-400 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
              Aguardando Parecer
            </h2>
          </div>
          <span className="bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20 text-[11px] font-medium px-2 py-0.5 rounded-md shrink-0">
            {pendingReviews.length} {pendingReviews.length === 1 ? 'pendente' : 'pendentes'}
          </span>
        </div>

        {pendingReviews.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-4">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Nenhum documento aguardando parecer no momento.
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
              Envios de aprendizes e estagiários aparecerão aqui para aprovação ou recusa.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {pendingReviews.map((item) => (
              <div
                key={`${item.studentId}-${item.docId}`}
                className="bg-slate-50/60 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 border-l-4 border-l-amber-500 rounded-lg px-3 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      {item.studentNome}
                    </p>
                    <span
                      className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                        item.tipoVinculo === 'APRENDIZ'
                          ? 'bg-[#085078]/10 text-[#085078] border-[#085078]/20 dark:bg-cyan-500/10 dark:text-cyan-300 dark:border-cyan-500/20'
                          : 'bg-violet-500/10 text-violet-700 border-violet-500/20 dark:text-violet-300 dark:border-violet-500/20'
                      }`}
                    >
                      {item.tipoVinculo === 'APRENDIZ' ? 'Aprendiz' : 'Estagiário'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    {formatSolicitacaoTitulo(item.docNome)} • {formatTimeAgo(item.dataEnvio)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigateToDossier(item.studentId, item.docId)}
                  className="bg-[#085078] hover:bg-[#063f60] text-white text-xs font-medium px-3 py-1.5 rounded-lg transition-colors shrink-0 cursor-pointer shadow-sm"
                >
                  Analisar
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
