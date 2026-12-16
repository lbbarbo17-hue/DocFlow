'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Ban,
  Calendar,
  Clock,
  ExternalLink,
  Filter,
  History,
  Loader2,
  Plus,
  Search,
  Send,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import {
  FaseDocumentoContrato,
  SituacaoPrazo,
  SolicitacaoDocumentoItem,
  TipoVinculo,
} from '@/lib/types';
import { ApiError } from '@/lib/api';
import {
  getSituacaoEntregaBadge,
  getSituacaoPrazoBadge,
  getSolicitacaoDocLabel,
} from '@/domains/solicitacoes/domain/solicitacaoRules';
import { formatDeadlineBr, toDateTimeLocalInput } from '@/lib/utils';

interface SolicitacoesPrazoManagerProps {
  fixedStudentId?: string;
}

const DOCS_APRENDIZ = [
  { value: 'RG', label: 'RG (Identidade)' },
  { value: 'CPF', label: 'CPF' },
  { value: 'COMPROVANTE_RESIDENCIA', label: 'Comprovante de Residência' },
  { value: 'COMPROVANTE_MATRICULA', label: 'Frequência Escolar' },
  { value: 'CONTRATO_APRENDIZAGEM', label: 'Contrato de Aprendizagem (CTPS)' },
  { value: 'OUTROS', label: 'Outros (Aditivo / Renovação / Atualização)' },
];

const DOCS_ESTAGIARIO = [
  { value: 'RG', label: 'RG (Identidade)' },
  { value: 'CPF', label: 'CPF' },
  { value: 'COMPROVANTE_RESIDENCIA', label: 'Comprovante de Residência' },
  { value: 'COMPROVANTE_MATRICULA', label: 'Declaração de Matrícula' },
  { value: 'TERMO_COMPROMISSO_ESTAGIO', label: 'Termo de Compromisso de Estágio (TCE)' },
  { value: 'APOLICE_SEGURO', label: 'Apólice de Seguro' },
  { value: 'OUTROS', label: 'Outros (Aditivo / Renovação / Atualização)' },
];

const DOCS_COMUNS = [
  { value: 'RG', label: 'RG (Identidade)' },
  { value: 'CPF', label: 'CPF' },
  { value: 'COMPROVANTE_RESIDENCIA', label: 'Comprovante de Residência' },
  { value: 'COMPROVANTE_MATRICULA', label: 'Matrícula / Frequência Escolar' },
  { value: 'OUTROS', label: 'Outros (Aditivo / Renovação / Atualização)' },
];

export default function SolicitacoesPrazoManager({
  fixedStudentId,
}: SolicitacoesPrazoManagerProps) {
  const {
    studentsList,
    turmas,
    solicitacoes,
    createSolicitacoes,
    updateSolicitacaoPrazo,
    cancelSolicitacao,
    setToastMessage,
  } = useApp();

  const [escopo, setEscopo] = useState<'ESTUDANTE' | 'TURMA' | 'VINCULO'>('ESTUDANTE');
  const [alunoId, setAlunoId] = useState<string>(fixedStudentId || studentsList[0]?.id || '');
  const [turmaId, setTurmaId] = useState<string>(turmas[0]?.id || '');
  const [turmaVinculoFiltro, setTurmaVinculoFiltro] = useState<'ALL' | TipoVinculo>('ALL');
  const [tipoVinculoFiltro, setTipoVinculoFiltro] = useState<TipoVinculo>('APRENDIZ');
  const [tipoDocumento, setTipoDocumento] = useState<string>('COMPROVANTE_MATRICULA');
  const [faseContrato, setFaseContrato] = useState<FaseDocumentoContrato>('CONTRATACAO');
  const [titulo, setTitulo] = useState<string>('');
  const [descricao, setDescricao] = useState<string>('');
  const [prazoLimite, setPrazoLimite] = useState<string>(() => toDateTimeLocalInput());
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [filtroSituacao, setFiltroSituacao] = useState<'ALL' | SituacaoPrazo>('ALL');
  const [filtroVinculoLista, setFiltroVinculoLista] = useState<'ALL' | TipoVinculo>('ALL');
  const [buscaLista, setBuscaLista] = useState<string>('');
  const [expandedHistId, setExpandedHistId] = useState<string | null>(null);
  const [editingPrazoId, setEditingPrazoId] = useState<string | null>(null);
  const [novoPrazo, setNovoPrazo] = useState<string>('');
  const [motivoPrazo, setMotivoPrazo] = useState<string>('');

  const selectedStudent = useMemo(() => {
    const id = fixedStudentId || alunoId;
    return studentsList.find((s) => s.id === id);
  }, [studentsList, fixedStudentId, alunoId]);

  const effectiveTargetVinculo: TipoVinculo | 'MIXED' = useMemo(() => {
    if (fixedStudentId || escopo === 'ESTUDANTE') {
      return selectedStudent?.tipoVinculo || 'APRENDIZ';
    }
    if (escopo === 'VINCULO') {
      return tipoVinculoFiltro;
    }
    return turmaVinculoFiltro === 'ALL' ? 'MIXED' : turmaVinculoFiltro;
  }, [fixedStudentId, escopo, selectedStudent, tipoVinculoFiltro, turmaVinculoFiltro]);

  const availableDocTypes = useMemo(() => {
    if (effectiveTargetVinculo === 'APRENDIZ') return DOCS_APRENDIZ;
    if (effectiveTargetVinculo === 'ESTAGIARIO') return DOCS_ESTAGIARIO;
    return DOCS_COMUNS;
  }, [effectiveTargetVinculo]);

  const activeTipoDocumento = availableDocTypes.some((d) => d.value === tipoDocumento)
    ? tipoDocumento
    : availableDocTypes[0].value;

  const visibleStudentIds = useMemo(
    () => new Set(studentsList.map((s) => s.id)),
    [studentsList]
  );

  const baseSolicitacoes = useMemo(() => {
    return solicitacoes.filter((s) => {
      if (fixedStudentId) return s.alunoId === fixedStudentId;
      return visibleStudentIds.has(s.alunoId);
    });
  }, [solicitacoes, fixedStudentId, visibleStudentIds]);

  const statusCounts = useMemo(() => {
    const counts: Record<SituacaoPrazo, number> = {
      PENDENTE: 0,
      PROXIMO_PRAZO: 0,
      ATRASADO: 0,
      ENVIADO: 0,
      RECUSADO_REENVIO: 0,
      CONCLUIDO: 0,
      CANCELADO: 0,
    };
    baseSolicitacoes.forEach((s) => {
      counts[s.situacaoPrazo] = (counts[s.situacaoPrazo] || 0) + 1;
    });
    return counts;
  }, [baseSolicitacoes]);

  const scopedSolicitacoes = useMemo(() => {
    const q = buscaLista.trim().toLowerCase();
    return baseSolicitacoes.filter((s) => {
      if (filtroSituacao !== 'ALL' && s.situacaoPrazo !== filtroSituacao) return false;
      const st = studentsList.find((item) => item.id === s.alunoId);
      if (filtroVinculoLista !== 'ALL' && st?.tipoVinculo !== filtroVinculoLista) {
        return false;
      }
      if (q) {
        const matchTitle = s.titulo.toLowerCase().includes(q);
        const matchStudent = st?.nome.toLowerCase().includes(q) || false;
        if (!matchTitle && !matchStudent) return false;
      }
      return true;
    });
  }, [baseSolicitacoes, filtroSituacao, filtroVinculoLista, buscaLista, studentsList]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titulo.trim() || !prazoLimite) {
      setToastMessage({
        title: 'Campos obrigatórios',
        desc: 'Informe o título da solicitação e a data/hora limite.',
        type: 'error',
      });
      return;
    }

    const parsedPrazo = new Date(prazoLimite);
    if (isNaN(parsedPrazo.getTime())) {
      setToastMessage({
        title: 'Prazo inválido',
        desc: 'Informe uma data e hora limite válidas.',
        type: 'error',
      });
      return;
    }

    const targetAlunoId = fixedStudentId || (escopo === 'ESTUDANTE' ? alunoId : undefined);
    if ((fixedStudentId || escopo === 'ESTUDANTE') && !targetAlunoId) {
      setToastMessage({
        title: 'Selecione um estudante',
        desc: 'Escolha o aprendiz ou estagiário destinatário.',
        type: 'error',
      });
      return;
    }

    const targetVinculo =
      fixedStudentId || escopo === 'ESTUDANTE'
        ? undefined
        : escopo === 'VINCULO'
        ? tipoVinculoFiltro
        : turmaVinculoFiltro !== 'ALL'
        ? turmaVinculoFiltro
        : undefined;

    setIsSubmitting(true);
    try {
      const created = await createSolicitacoes({
        alunoId: targetAlunoId,
        turmaId: !fixedStudentId && escopo === 'TURMA' ? turmaId : undefined,
        tipoVinculo: targetVinculo,
        tipoDocumento: activeTipoDocumento,
        faseContrato,
        titulo: titulo.trim(),
        descricao: descricao.trim() || undefined,
        prazoLimite: parsedPrazo.toISOString(),
      });
      setToastMessage({
        title: 'Solicitação criada com prazo',
        desc: `${created.length} solicitação(ões) aberta(s) com prazo até ${formatDeadlineBr(parsedPrazo.toISOString())}.`,
        type: 'success',
      });
      setTitulo('');
      setDescricao('');
    } catch (err) {
      setToastMessage({
        title: 'Erro ao criar solicitação',
        desc:
          err instanceof ApiError || err instanceof Error
            ? err.message
            : 'Verifique os dados informados.',
        type: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveNovoPrazo = async (sol: SolicitacaoDocumentoItem) => {
    if (!novoPrazo) return;
    const parsed = new Date(novoPrazo);
    if (isNaN(parsed.getTime())) {
      setToastMessage({
        title: 'Prazo inválido',
        desc: 'Informe uma data e hora válidas.',
        type: 'error',
      });
      return;
    }
    try {
      await updateSolicitacaoPrazo(
        sol.id,
        parsed.toISOString(),
        motivoPrazo.trim() || undefined
      );
      setToastMessage({
        title: 'Prazo atualizado',
        desc: `Novo prazo limite definido para ${formatDeadlineBr(parsed.toISOString())}.`,
        type: 'success',
      });
      setEditingPrazoId(null);
      setNovoPrazo('');
      setMotivoPrazo('');
    } catch (err) {
      setToastMessage({
        title: 'Erro ao atualizar prazo',
        desc:
          err instanceof ApiError || err instanceof Error
            ? err.message
            : 'Não foi possível atualizar o prazo.',
        type: 'error',
      });
    }
  };

  const handleCancelSolicitacao = async (sol: SolicitacaoDocumentoItem) => {
    try {
      await cancelSolicitacao(sol.id, 'Solicitação cancelada pela coordenação.');
      setToastMessage({
        title: 'Solicitação cancelada',
        desc: `A solicitação '${sol.titulo}' foi cancelada.`,
        type: 'info',
      });
    } catch (err) {
      setToastMessage({
        title: 'Erro ao cancelar',
        desc:
          err instanceof ApiError || err instanceof Error
            ? err.message
            : 'Não foi possível cancelar a solicitação.',
        type: 'error',
      });
    }
  };

  const kpiCards: Array<{ key: 'ALL' | SituacaoPrazo; label: string; count: number; accent: string }> = [
    { key: 'PENDENTE', label: 'Aguardando envio', count: statusCounts.PENDENTE, accent: 'border-l-slate-400' },
    { key: 'PROXIMO_PRAZO', label: 'Próximo do prazo', count: statusCounts.PROXIMO_PRAZO, accent: 'border-l-amber-500' },
    { key: 'ATRASADO', label: 'Atrasado', count: statusCounts.ATRASADO, accent: 'border-l-rose-500' },
    { key: 'ENVIADO', label: 'Em análise', count: statusCounts.ENVIADO, accent: 'border-l-sky-500' },
    { key: 'RECUSADO_REENVIO', label: 'Recusado / Reenvio', count: statusCounts.RECUSADO_REENVIO, accent: 'border-l-rose-600' },
    { key: 'CONCLUIDO', label: 'Concluído', count: statusCounts.CONCLUIDO, accent: 'border-l-emerald-500' },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Formulário de Criação */}
      <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4 shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <Plus className="w-4 h-4 text-[#085078] dark:text-cyan-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Nova Solicitação com Prazo
          </h2>
        </div>

        <form onSubmit={handleCreate} className="space-y-3.5 text-xs">
          {!fixedStudentId && (
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-800 dark:text-slate-200 block">
                Destinatários
              </label>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                {(['ESTUDANTE', 'TURMA', 'VINCULO'] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setEscopo(item)}
                    className={`py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                      escopo === item
                        ? 'bg-[#085078] text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {item === 'ESTUDANTE' ? 'Individual' : item === 'TURMA' ? 'Por Turma' : 'Por Modalidade'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!fixedStudentId && escopo === 'ESTUDANTE' && (
            <div className="space-y-1">
              <label className="font-semibold text-slate-800 dark:text-slate-200 block">
                Estudante
              </label>
              <select
                value={alunoId}
                onChange={(e) => setAlunoId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
              >
                {studentsList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nome} — {s.tipoVinculo === 'APRENDIZ' ? 'Aprendiz' : 'Estagiário'}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!fixedStudentId && escopo === 'TURMA' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-800 dark:text-slate-200 block">
                  Turma
                </label>
                <select
                  value={turmaId}
                  onChange={(e) => setTurmaId(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
                >
                  {turmas.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.codigo} — {t.nomeCurso}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-800 dark:text-slate-200 block">
                  Filtrar Modalidade
                </label>
                <select
                  value={turmaVinculoFiltro}
                  onChange={(e) => setTurmaVinculoFiltro(e.target.value as 'ALL' | TipoVinculo)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
                >
                  <option value="ALL">Aprendizes e Estagiários</option>
                  <option value="APRENDIZ">Somente Jovem Aprendiz</option>
                  <option value="ESTAGIARIO">Somente Estagiário</option>
                </select>
              </div>
            </div>
          )}

          {!fixedStudentId && escopo === 'VINCULO' && (
            <div className="space-y-1">
              <label className="font-semibold text-slate-800 dark:text-slate-200 block">
                Modalidade do Vínculo
              </label>
              <select
                value={tipoVinculoFiltro}
                onChange={(e) => setTipoVinculoFiltro(e.target.value as TipoVinculo)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
              >
                <option value="APRENDIZ">Jovem Aprendiz</option>
                <option value="ESTAGIARIO">Estagiário (TCE)</option>
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-slate-800 dark:text-slate-200 block">
                Tipo de Documento
              </label>
              <select
                value={activeTipoDocumento}
                onChange={(e) => setTipoDocumento(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
              >
                {availableDocTypes.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-800 dark:text-slate-200 block">
                Etapa / Fase
              </label>
              <select
                value={faseContrato}
                onChange={(e) => setFaseContrato(e.target.value as FaseDocumentoContrato)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
              >
                <option value="CONTRATACAO">Contratação</option>
                <option value="DURANTE_CONTRATO">Durante o Contrato</option>
              </select>
            </div>
          </div>

          {effectiveTargetVinculo === 'MIXED' && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5">
              Para solicitar CTPS (Aprendiz), TCE ou Apólice de Seguro (Estagiário), selecione a modalidade correspondente.
            </p>
          )}

          <div className="space-y-1">
            <label className="font-semibold text-slate-800 dark:text-slate-200 block">
              Título da Solicitação
            </label>
            <input
              type="text"
              required
              minLength={3}
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Ex: Declaração de Matrícula 2026.2 ou Termo Aditivo"
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
            />
          </div>

          <div className="space-y-1">
            <label className="font-semibold text-slate-800 dark:text-slate-200 block">
              Data e Hora Limite (Prazo Obrigatório)
            </label>
            <input
              type="datetime-local"
              required
              value={prazoLimite}
              onChange={(e) => setPrazoLimite(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
            />
          </div>

          <div className="space-y-1">
            <label className="font-semibold text-slate-800 dark:text-slate-200 block">
              Instruções ao Estudante (opcional)
            </label>
            <textarea
              rows={2}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Orientações sobre assinatura, validade ou formato..."
              className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full h-10 rounded-lg bg-[#085078] hover:bg-[#063f60] text-white font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>Atribuir Solicitação com Prazo</span>
          </button>
        </form>
      </div>

      {/* Painel de Acompanhamento de Prazos e Status */}
      <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Acompanhamento de Solicitações & Prazos ({scopedSolicitacoes.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Envios avulsos do estudante permanecem bloqueados fora destas solicitações.
            </p>
          </div>
        </div>

        {/* Mini KPIs clicáveis para acompanhamento imediato */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {kpiCards.map((kpi) => {
            const active = filtroSituacao === kpi.key;
            return (
              <button
                key={kpi.key}
                type="button"
                onClick={() => setFiltroSituacao(active ? 'ALL' : kpi.key)}
                className={`p-2.5 rounded-lg border border-l-4 ${kpi.accent} text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#085078]/10 border-slate-300 dark:bg-cyan-950/30 dark:border-slate-700'
                    : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 hover:bg-slate-100/70 dark:hover:bg-slate-800'
                }`}
              >
                <span className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  {kpi.label}
                </span>
                <span className="text-base font-bold font-mono text-slate-900 dark:text-white">
                  {kpi.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Filtros de busca, modalidade e situação */}
        <div className="flex flex-wrap items-center gap-2">
          {!fixedStudentId && (
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={buscaLista}
                onChange={(e) => setBuscaLista(e.target.value)}
                placeholder="Buscar estudante ou título..."
                className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
              />
            </div>
          )}

          {!fixedStudentId && (
            <select
              value={filtroVinculoLista}
              onChange={(e) => setFiltroVinculoLista(e.target.value as 'ALL' | TipoVinculo)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 font-medium focus:outline-none cursor-pointer"
            >
              <option value="ALL">Aprendizes e Estagiários</option>
              <option value="APRENDIZ">Somente Aprendizes</option>
              <option value="ESTAGIARIO">Somente Estagiários</option>
            </select>
          )}

          <div className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={filtroSituacao}
              onChange={(e) => setFiltroSituacao(e.target.value as 'ALL' | SituacaoPrazo)}
              className="bg-transparent text-slate-700 dark:text-slate-200 font-medium focus:outline-none cursor-pointer"
            >
              <option value="ALL">Todas as situações</option>
              <option value="PENDENTE">Aguardando envio</option>
              <option value="PROXIMO_PRAZO">Próximo do prazo</option>
              <option value="ATRASADO">Atrasado</option>
              <option value="ENVIADO">Enviado / Em análise</option>
              <option value="RECUSADO_REENVIO">Recusado para reenvio</option>
              <option value="CONCLUIDO">Concluído</option>
              <option value="CANCELADO">Cancelado</option>
            </select>
          </div>
        </div>

        {scopedSolicitacoes.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
            Nenhuma solicitação encontrada para os filtros selecionados.
          </div>
        ) : (
          <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
            {scopedSolicitacoes.map((sol) => {
              const st = studentsList.find((item) => item.id === sol.alunoId);
              const badge = getSituacaoPrazoBadge(sol.situacaoPrazo);
              const entregaBadge = getSituacaoEntregaBadge(sol.situacaoEntrega);
              const isHistOpen = expandedHistId === sol.id;
              const isEditingPrazo = editingPrazoId === sol.id;
              const tipoDocLabel = getSolicitacaoDocLabel(
                String(sol.tipoDocumento),
                st?.tipoVinculo || 'APRENDIZ'
              );

              return (
                <div
                  key={sol.id}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900 dark:text-white">{sol.titulo}</span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-200/70 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                          {tipoDocLabel}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                          {sol.faseContrato === 'CONTRATACAO' ? 'Contratação' : 'Durante o Contrato'}
                        </span>
                      </div>
                      {!fixedStudentId && st && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {st.nome}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              st.tipoVinculo === 'APRENDIZ'
                                ? 'bg-[#085078]/10 text-[#085078] dark:bg-cyan-500/10 dark:text-cyan-300'
                                : 'bg-violet-500/10 text-violet-700 dark:text-violet-300'
                            }`}
                          >
                            {st.tipoVinculo === 'APRENDIZ' ? 'Aprendiz' : 'Estagiário'}
                          </span>
                          {st.instituicao && <span>• {st.instituicao}</span>}
                          {st.empresa && <span>• {st.empresa}</span>}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${badge.className}`}>
                        {badge.label}
                      </span>
                      {entregaBadge && (
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${entregaBadge.className}`}>
                          {entregaBadge.label}
                        </span>
                      )}
                    </div>
                  </div>

                  {sol.justificativaRecusa && (
                    <div className="border-l-4 border-l-rose-500 bg-rose-500/5 p-2.5 rounded-r-lg text-[11px] text-rose-700 dark:text-rose-300">
                      <strong>Justificativa da recusa:</strong> {sol.justificativaRecusa}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-600 dark:text-slate-300">
                    <div className="flex flex-wrap items-center gap-3 font-mono">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#085078] dark:text-cyan-400" />
                        Prazo: {formatDeadlineBr(sol.prazoLimite)}
                      </span>
                      {sol.enviadoEm && (
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                          Entregue em {formatDeadlineBr(sol.enviadoEm)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {!fixedStudentId && sol.status === 'ENVIADO' && sol.documentoId && (
                        <Link
                          href={`/coordenador/dossies?student=${sol.alunoId}&doc=${sol.documentoId}`}
                          className="px-2.5 py-1 rounded-lg bg-[#085078] hover:bg-[#063f60] text-white text-[11px] font-medium inline-flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Analisar</span>
                        </Link>
                      )}
                      {sol.status !== 'CONCLUIDO' && sol.status !== 'CANCELADO' && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPrazoId(isEditingPrazo ? null : sol.id);
                            setNovoPrazo(toDateTimeLocalInput(sol.prazoLimite));
                          }}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Clock className="w-3 h-3" />
                          <span>Alterar Prazo</span>
                        </button>
                      )}
                      {sol.status !== 'CONCLUIDO' && sol.status !== 'CANCELADO' && (
                        <button
                          type="button"
                          onClick={() => handleCancelSolicitacao(sol)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Ban className="w-3 h-3" />
                          <span>Cancelar</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedHistId(isHistOpen ? null : sol.id)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <History className="w-3 h-3" />
                        <span>Histórico ({sol.historicoPrazos.length})</span>
                      </button>
                    </div>
                  </div>

                  {isEditingPrazo && (
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="datetime-local"
                          value={novoPrazo}
                          onChange={(e) => setNovoPrazo(e.target.value)}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                        />
                        <input
                          type="text"
                          value={motivoPrazo}
                          onChange={(e) => setMotivoPrazo(e.target.value)}
                          placeholder="Motivo da alteração do prazo..."
                          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingPrazoId(null)}
                          className="px-3 py-1 rounded-lg text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveNovoPrazo(sol)}
                          className="px-3 py-1 rounded-lg text-[11px] bg-[#085078] text-white font-medium cursor-pointer"
                        >
                          Salvar Prazo
                        </button>
                      </div>
                    </div>
                  )}

                  {isHistOpen && (
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-1.5">
                      {sol.historicoPrazos.map((h, idx) => (
                        <div
                          key={idx}
                          className="text-[11px] flex items-start justify-between gap-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800 pb-1 last:pb-0"
                        >
                          <div>
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {h.evento}
                            </span>
                            {h.detalhe && (
                              <p className="text-slate-500 dark:text-slate-400">{h.detalhe}</p>
                            )}
                          </div>
                          <span className="font-mono text-[10px] text-slate-400 shrink-0 text-right">
                            {formatDeadlineBr(h.prazo_limite)} • {h.ator}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
