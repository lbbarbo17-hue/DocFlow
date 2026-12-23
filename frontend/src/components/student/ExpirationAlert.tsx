'use client';

import React from 'react';
import Link from 'next/link';
import {
  BellRing,
  AlertTriangle,
  Clock,
  RefreshCw,
  Upload,
  Calendar,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { DocumentItem } from '@/lib/types';
import { formatDateBr, formatDeadlineBr } from '@/lib/utils';
import { useApp } from '@/context/AppContext';
import {
  canStudentUploadDocument,
  formatSolicitacaoTitulo,
  getSituacaoPrazoBadge,
} from '@/domains/solicitacoes/domain/solicitacaoRules';

interface ExpirationAlertProps {
  documents: DocumentItem[];
  onUploadClick: (doc: DocumentItem) => void;
}

export default function ExpirationAlert({ documents, onUploadClick }: ExpirationAlertProps) {
  const { student, solicitacoes } = useApp();

  const studentSolicitacoes = solicitacoes.filter((s) => s.alunoId === student.id);
  const activeSolicitacoes = studentSolicitacoes.filter((s) => s.podeEnviar);
  const primarySolicitacao =
    activeSolicitacoes.find((s) => s.situacaoPrazo === 'ATRASADO') ||
    activeSolicitacoes.find((s) => s.situacaoPrazo === 'RECUSADO_REENVIO') ||
    activeSolicitacoes.find((s) => s.situacaoPrazo === 'PROXIMO_PRAZO') ||
    activeSolicitacoes[0];

  // Busca documentos urgentes (expirados, recusados, vencendo ou pendentes obrigatórios)
  const urgentDocs = documents.filter(
    (d) =>
      d.status === 'EXPIRADO' ||
      d.status === 'RECUSADO' ||
      (d.diasParaVencer !== undefined && d.diasParaVencer <= 30) ||
      (d.recorrente && d.status !== 'APROVADO')
  );

  const pendingMandatoryDocs = documents.filter((d) => d.obrigatorio && d.status === 'PENDENTE');

  // Seleciona o documento mais urgente (priorizando solicitação ativa ou documento recusado)
  const rejectedDoc = documents.find((d) => d.status === 'RECUSADO');
  const matchedSolicitacaoDoc = primarySolicitacao
    ? documents.find(
        (d) =>
          (primarySolicitacao.documentoId && d.id === primarySolicitacao.documentoId) ||
          d.solicitacaoId === primarySolicitacao.id ||
          d.tipo === primarySolicitacao.tipoDocumento
      )
    : undefined;
  const primaryDoc =
    matchedSolicitacaoDoc || rejectedDoc || urgentDocs[0] || pendingMandatoryDocs[0] || null;

  const uploadPermission = primaryDoc
    ? canStudentUploadDocument(primaryDoc, student.id, student.tipoVinculo, solicitacoes)
    : { allowed: Boolean(primarySolicitacao), solicitacao: primarySolicitacao };
  const canClickUpload = Boolean(primarySolicitacao) || uploadPermission.allowed;
  const situacaoBadge = primarySolicitacao
    ? getSituacaoPrazoBadge(primarySolicitacao.situacaoPrazo)
    : null;

  const deadlineDateStr = primarySolicitacao
    ? formatDeadlineBr(primarySolicitacao.prazoLimite)
    : primaryDoc?.validadeAte
    ? formatDateBr(primaryDoc.validadeAte).split(' ')[0]
    : 'Aguardando solicitação';

  const prazoEventos = studentSolicitacoes
    .flatMap((s) =>
      (s.historicoPrazos || []).map((ev) => ({
        ...ev,
        titulo: s.titulo,
        situacao: s.situacaoPrazo,
      }))
    )
    .slice(-4)
    .reverse();

  const totalPendingAlerts = activeSolicitacoes.length || (primaryDoc ? 1 : 0);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-lg p-6 shadow-xs flex flex-col justify-between transition-colors duration-200 gap-5">
      {/* 1. Header do Painel */}
      <div className="flex items-center justify-between">
        <div className="space-y-0.5">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BellRing className="w-5 h-5 text-amber-800 dark:text-amber-400" />
            Central de Avisos e Prazos
          </h2>
        </div>

        <span className="text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-500/10 border border-amber-300/60 dark:border-amber-500/20 px-3 py-1 rounded-full">
          {totalPendingAlerts} {totalPendingAlerts === 1 ? 'pendência ativa' : 'pendências ativas'}
        </span>
      </div>

      {/* 2. Card de Destaque */}
      {primarySolicitacao || primaryDoc ? (
        <div className="p-5 rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/15 shadow-xs flex flex-col gap-3.5">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-amber-100 border border-amber-200 text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/20 dark:text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="w-5 h-5" />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug">
                  {formatSolicitacaoTitulo(primarySolicitacao?.titulo || primaryDoc?.nomeExibicao || '')}
                </h3>
                {situacaoBadge && (
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${situacaoBadge.className}`}>
                    {situacaoBadge.label}
                  </span>
                )}
              </div>

              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed font-normal">
                {primarySolicitacao?.justificativaRecusa || primaryDoc?.justificativaRecusa ? (
                  <>
                    <strong className="font-bold text-rose-600 dark:text-rose-400">
                      Motivo da recusa:{' '}
                    </strong>
                    <span>
                      {formatSolicitacaoTitulo(
                        primarySolicitacao?.justificativaRecusa || primaryDoc?.justificativaRecusa || ''
                      )}
                    </span>
                  </>
                ) : primarySolicitacao?.descricao ? (
                  formatSolicitacaoTitulo(primarySolicitacao.descricao)
                ) : primaryDoc?.status === 'RECUSADO' ? (
                  'Documento recusado na análise da coordenação pedagógica. É necessário enviar uma nova via.'
                ) : primaryDoc?.status === 'EXPIRADO' ? (
                  'O prazo de validade deste termo expirou. Aguarde liberação/solicitação da coordenação para regularizar.'
                ) : (
                  'Item pendente no ciclo contratual. O envio é liberado mediante solicitação do coordenador.'
                )}
              </p>
            </div>
          </div>

          {/* Rodapé de Ações */}
          <div className="pt-2.5 border-t border-amber-200/60 dark:border-amber-500/15 flex flex-wrap items-center justify-between gap-2.5">
            <div className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-amber-100/90 text-amber-800 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/20 text-xs font-medium tracking-tight whitespace-nowrap">
              <Calendar className="w-3.5 h-3.5 text-amber-800 dark:text-amber-300 shrink-0" />
              <span>Prazo limite: {deadlineDateStr}</span>
            </div>

            {canClickUpload && primaryDoc ? (
              <button
                type="button"
                onClick={() => onUploadClick(primaryDoc)}
                className="h-8 inline-flex items-center justify-center gap-1.5 px-3.5 rounded-lg text-xs font-medium text-white bg-[#085078] hover:bg-[#063f60] active:scale-95 transition-all shadow-sm cursor-pointer shrink-0"
              >
                {primaryDoc.status === 'RECUSADO' || primarySolicitacao?.status === 'RECUSADO' ? (
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {primaryDoc.status === 'RECUSADO' || primarySolicitacao?.status === 'RECUSADO'
                    ? 'Corrigir e Reenviar'
                    : 'Enviar Solicitado'}
                </span>
              </button>
            ) : canClickUpload && primarySolicitacao ? (
              <Link
                href={`/estudante/enviar?solicitacao=${primarySolicitacao.id}`}
                className="h-8 inline-flex items-center justify-center gap-1.5 px-3.5 rounded-lg text-xs font-medium text-white bg-[#085078] hover:bg-[#063f60] active:scale-95 transition-all shadow-sm shrink-0"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span>Enviar Solicitado</span>
              </Link>
            ) : (
              <span className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                <span>Aguardando solicitação do coordenador</span>
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="p-5 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800/60 flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Nenhuma solicitação pendente ou pendência crítica no momento.
          </p>
        </div>
      )}

      {/* 2b. Demais pendências ativas (para o contador bater com os itens exibidos) */}
      {activeSolicitacoes.length > 1 && (
        <div className="space-y-2">
          {activeSolicitacoes
            .filter((s) => s.id !== primarySolicitacao?.id)
            .map((sol) => {
              const badge = getSituacaoPrazoBadge(sol.situacaoPrazo);
              return (
                <div
                  key={sol.id}
                  className="p-3.5 rounded-lg bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {formatSolicitacaoTitulo(sol.titulo)}
                      </p>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Prazo limite: {formatDeadlineBr(sol.prazoLimite)}
                    </p>
                  </div>
                  <Link
                    href={`/estudante/enviar?solicitacao=${sol.id}`}
                    className="h-8 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg text-xs font-medium text-[#085078] dark:text-cyan-300 bg-white dark:bg-slate-900 border border-[#085078]/30 dark:border-cyan-500/30 hover:bg-[#085078]/5 dark:hover:bg-cyan-500/10 transition-colors shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    <span>Enviar</span>
                  </Link>
                </div>
              );
            })}
        </div>
      )}

      {/* 3. Histórico de Prazos e Solicitações */}
      <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
            <Clock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
            <span>Histórico de Prazos e Solicitações</span>
          </div>
          <Link
            href="/estudante/solicitacoes"
            className="text-xs font-semibold text-[#085078] dark:text-cyan-400 hover:underline shrink-0"
          >
            Ver todas as solicitações →
          </Link>
        </div>

        <div className="space-y-2.5">
          {prazoEventos.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Os registros de solicitações com prazo definidos pelo coordenador aparecerão aqui.
            </p>
          ) : (
            prazoEventos.map((ev, index) => (
              <div key={`${ev.registrado_em}-${index}`} className="flex items-start gap-2.5 text-xs leading-relaxed">
                <span className="w-2 h-2 rounded-full bg-[#085078] dark:bg-cyan-400 mt-1.5 shrink-0" />
                <div>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {formatSolicitacaoTitulo(ev.titulo)} (Prazo {formatDeadlineBr(ev.prazo_limite)}):
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 ml-1.5">
                    {formatSolicitacaoTitulo(ev.detalhe || ev.evento)} — {ev.ator}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
