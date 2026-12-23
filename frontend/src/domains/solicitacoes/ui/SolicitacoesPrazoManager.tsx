'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Ban,
  Calendar,
  Clock,
  ExternalLink,
  History,
  Loader2,
  Lock,
  Plus,
  Search,
  Send,
  X,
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
  formatPrazoHistoricoEvento,
  formatSolicitacaoTitulo,
  getSituacaoEntregaBadge,
  getSituacaoPrazoBadge,
  getSolicitacaoDocLabel,
  isDocLabelRedundantInTitle,
} from '@/domains/solicitacoes/domain/solicitacaoRules';
import { formatDeadlineBr, toDateTimeLocalInput } from '@/lib/utils';
import EnterpriseSelect, { EnterpriseSelectOption } from '@/components/common/EnterpriseSelect';

interface SolicitacoesPrazoManagerProps {
  fixedStudentId?: string;
}

const DOCS_APRENDIZ = [
  { value: 'RG', label: 'RG (Identidade)' },
  { value: 'CPF', label: 'CPF' },
  { value: 'COMPROVANTE_RESIDENCIA', label: 'Comprovante de Residência' },
  { value: 'COMPROVANTE_MATRICULA', label: 'Frequência Escolar' },
  { value: 'CONTRATO_APRENDIZAGEM', label: 'Contrato de Aprendizagem (CTPS)' },
  { value: 'OUTROS', label: 'Outros (Aditivo / Renovação)' },
];

const DOCS_ESTAGIARIO = [
  { value: 'RG', label: 'RG (Identidade)' },
  { value: 'CPF', label: 'CPF' },
  { value: 'COMPROVANTE_RESIDENCIA', label: 'Comprovante de Residência' },
  { value: 'COMPROVANTE_MATRICULA', label: 'Declaração de Matrícula' },
  { value: 'TERMO_COMPROMISSO_ESTAGIO', label: 'Termo de Compromisso de Estágio (TCE)' },
  { value: 'APOLICE_SEGURO', label: 'Apólice de Seguro' },
  { value: 'OUTROS', label: 'Outros (Aditivo / Renovação)' },
];

const DOCS_COMUNS = [
  { value: 'RG', label: 'RG (Identidade)' },
  { value: 'CPF', label: 'CPF' },
  { value: 'COMPROVANTE_RESIDENCIA', label: 'Comprovante de Residência' },
  { value: 'COMPROVANTE_MATRICULA', label: 'Matrícula / Frequência Escolar' },
  { value: 'OUTROS', label: 'Outros (Aditivo / Renovação)' },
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
  const [historyModalId, setHistoryModalId] = useState<string | null>(null);
  const [editingPrazoId, setEditingPrazoId] = useState<string | null>(null);
  const [novoPrazo, setNovoPrazo] = useState<string>('');
  const [motivoPrazo, setMotivoPrazo] = useState<string>('');

  useEffect(() => {
    if (!historyModalId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHistoryModalId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [historyModalId]);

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
        desc: `A solicitação '${formatSolicitacaoTitulo(sol.titulo)}' foi cancelada.`,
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

  const isEmbedded = Boolean(fixedStudentId);

  const filterPills: Array<{
    key: 'ALL' | SituacaoPrazo;
    label: string;
    count: number;
  }> = [
    { key: 'ALL', label: 'Todas', count: baseSolicitacoes.length },
    { key: 'PENDENTE', label: 'Aguardando', count: statusCounts.PENDENTE },
    { key: 'PROXIMO_PRAZO', label: 'Próximo do prazo', count: statusCounts.PROXIMO_PRAZO },
    { key: 'ATRASADO', label: 'Atrasado', count: statusCounts.ATRASADO },
    { key: 'ENVIADO', label: 'Em análise', count: statusCounts.ENVIADO },
    { key: 'RECUSADO_REENVIO', label: 'Recusado', count: statusCounts.RECUSADO_REENVIO },
    { key: 'CONCLUIDO', label: 'Concluído', count: statusCounts.CONCLUIDO },
    ...(statusCounts.CANCELADO > 0
      ? [{ key: 'CANCELADO' as const, label: 'Cancelado', count: statusCounts.CANCELADO }]
      : []),
  ];

  const emAbertoCount =
    statusCounts.PENDENTE +
    statusCounts.PROXIMO_PRAZO +
    statusCounts.ATRASADO +
    statusCounts.RECUSADO_REENVIO;

  const titlePlaceholder =
    effectiveTargetVinculo === 'ESTAGIARIO'
      ? 'Ex: Declaração de Matrícula 2026.2'
      : 'Ex: Frequência Escolar 2026.2';

  const studentOptions = useMemo<EnterpriseSelectOption[]>(
    () =>
      studentsList.map((s) => ({
        value: s.id,
        label: s.nome,
        keywords: `${s.matricula || ''} ${s.cpf || ''}`,
      })),
    [studentsList]
  );

  const turmaOptions = useMemo<EnterpriseSelectOption[]>(
    () =>
      turmas.map((t) => ({
        value: t.id,
        label: `${t.codigo} — ${t.nomeCurso}`,
      })),
    [turmas]
  );

  const docTypeOptions = useMemo<EnterpriseSelectOption[]>(
    () =>
      availableDocTypes.map((t) => ({
        value: t.value,
        label: t.label,
      })),
    [availableDocTypes]
  );

  const inputClassName =
    'w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#085078] dark:focus:border-cyan-500 transition-colors';

  const formSection = (
    <div
      className={
        isEmbedded
          ? 'pb-6 border-b border-slate-200 dark:border-slate-800 space-y-4'
          : 'lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5 shadow-sm'
      }
    >
      <div className="flex items-center gap-2">
        <Plus className="w-4 h-4 text-[#085078] dark:text-cyan-400 shrink-0" />
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          Nova Solicitação com Prazo
        </h2>
      </div>

      <form onSubmit={handleCreate} className="space-y-4">
        {!isEmbedded && (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
              Destinatários
            </label>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
              {(['ESTUDANTE', 'TURMA', 'VINCULO'] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setEscopo(item)}
                  className={`py-1.5 px-2 rounded-lg font-medium transition-colors cursor-pointer ${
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

        {!isEmbedded && escopo === 'ESTUDANTE' && (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
              Estudante
            </label>
            <EnterpriseSelect
              ariaLabel="Estudante"
              options={studentOptions}
              value={alunoId}
              onChange={setAlunoId}
              searchable
              searchPlaceholder="Buscar estudante por nome..."
              emptyMessage="Nenhum estudante encontrado."
              placeholder="Selecione um estudante..."
            />
          </div>
        )}

        {!isEmbedded && escopo === 'TURMA' && (
          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
                Turma
              </label>
              <EnterpriseSelect
                ariaLabel="Turma"
                options={turmaOptions}
                value={turmaId}
                onChange={setTurmaId}
                placeholder="Selecione uma turma..."
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
                Filtrar Modalidade
              </label>
              <EnterpriseSelect
                ariaLabel="Filtrar Modalidade"
                value={turmaVinculoFiltro}
                onChange={(val) => setTurmaVinculoFiltro(val as 'ALL' | TipoVinculo)}
                options={[
                  { value: 'ALL', label: 'Aprendizes e Estagiários' },
                  { value: 'APRENDIZ', label: 'Somente Jovem Aprendiz' },
                  { value: 'ESTAGIARIO', label: 'Somente Estagiário' },
                ]}
              />
            </div>

            {(() => {
              const count = studentsList.filter(
                (s) =>
                  (!turmaId || s.turmaId === turmaId) &&
                  (turmaVinculoFiltro === 'ALL' || s.tipoVinculo === turmaVinculoFiltro)
              ).length;
              return (
                <p className="text-[11px] font-medium px-2.5 py-1.5 rounded-lg bg-[#085078]/10 text-[#085078] dark:bg-cyan-500/10 dark:text-cyan-300 border border-[#085078]/20 dark:border-cyan-500/20">
                  Prévia: impactará <strong>{count}</strong> {count === 1 ? 'estudante' : 'estudantes'}.
                </p>
              );
            })()}
          </div>
        )}

        {!isEmbedded && escopo === 'VINCULO' && (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
              Modalidade do Vínculo
            </label>
            <EnterpriseSelect
              ariaLabel="Modalidade do Vínculo"
              value={tipoVinculoFiltro}
              onChange={(val) => setTipoVinculoFiltro(val as TipoVinculo)}
              options={[
                { value: 'APRENDIZ', label: 'Jovem Aprendiz' },
                { value: 'ESTAGIARIO', label: 'Estagiário (TCE)' },
              ]}
            />
            {(() => {
              const count = studentsList.filter((s) => s.tipoVinculo === tipoVinculoFiltro).length;
              return (
                <p className="text-[11px] font-medium px-2.5 py-1.5 rounded-lg bg-[#085078]/10 text-[#085078] dark:bg-cyan-500/10 dark:text-cyan-300 border border-[#085078]/20 dark:border-cyan-500/20">
                  Prévia: impactará <strong>{count}</strong> {count === 1 ? 'estudante' : 'estudantes'}.
                </p>
              );
            })()}
          </div>
        )}

        <div className={isEmbedded ? 'grid grid-cols-1 md:grid-cols-12 gap-4' : 'space-y-4'}>
          <div className={isEmbedded ? 'md:col-span-7 space-y-1.5' : 'space-y-1.5'}>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
              Tipo de Documento
            </label>
            <EnterpriseSelect
              ariaLabel="Tipo de Documento"
              options={docTypeOptions}
              value={activeTipoDocumento}
              onChange={setTipoDocumento}
              placeholder="Selecione o tipo de documento..."
            />
          </div>

          <div className={isEmbedded ? 'md:col-span-5 space-y-1.5' : 'space-y-1.5'}>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
              Etapa / Fase
            </label>
            <EnterpriseSelect
              ariaLabel="Etapa / Fase"
              value={faseContrato}
              onChange={(val) => setFaseContrato(val as FaseDocumentoContrato)}
              options={[
                { value: 'CONTRATACAO', label: 'Contratação' },
                { value: 'DURANTE_CONTRATO', label: 'Durante o Contrato' },
              ]}
            />
          </div>
        </div>

        {effectiveTargetVinculo === 'MIXED' && (
          <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
            Para solicitar CTPS (Aprendiz), TCE ou Apólice de Seguro (Estagiário), selecione a modalidade correspondente.
          </p>
        )}

        <div className={isEmbedded ? 'grid grid-cols-1 md:grid-cols-12 gap-4' : 'space-y-4'}>
          <div className={isEmbedded ? 'md:col-span-7 space-y-1.5' : 'space-y-1.5'}>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
              Título da Solicitação
            </label>
            <input
              type="text"
              required
              minLength={3}
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder={titlePlaceholder}
              className={inputClassName}
            />
          </div>

          <div className={isEmbedded ? 'md:col-span-5 space-y-1.5' : 'space-y-1.5'}>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
              Data e Hora Limite
            </label>
            <input
              type="datetime-local"
              required
              value={prazoLimite}
              onChange={(e) => setPrazoLimite(e.target.value)}
              className={inputClassName}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
            Instruções ao Estudante <span className="font-normal text-slate-400">(opcional)</span>
          </label>
          <textarea
            rows={2}
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Orientações sobre assinatura, validade ou formato..."
            className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#085078] dark:focus:border-cyan-500 transition-colors"
          />
        </div>

        <div className={isEmbedded ? 'flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1' : 'pt-1'}>
          {isEmbedded && (
            <p className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>Envios avulsos do estudante permanecem bloqueados fora destas solicitações.</span>
            </p>
          )}
          <button
            type="submit"
            disabled={isSubmitting}
            className={`${
              isEmbedded ? 'w-full sm:w-auto px-5 shrink-0' : 'w-full'
            } h-10 rounded-lg bg-[#085078] hover:bg-[#063f60] text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50`}
          >
            {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>Atribuir Solicitação com Prazo</span>
          </button>
        </div>
      </form>
    </div>
  );

  const trackingSection = (
    <div
      className={
        isEmbedded
          ? 'space-y-4'
          : 'lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4 shadow-sm'
      }
    >
      {/* Cabeçalho compacto + resumo discreto */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Acompanhamento de Prazos
          </h2>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            {baseSolicitacoes.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span>
            <strong className="text-slate-700 dark:text-slate-200">{emAbertoCount}</strong> em aberto
          </span>
          <span>•</span>
          <span>
            <strong className={statusCounts.ATRASADO > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-200'}>
              {statusCounts.ATRASADO}
            </strong>{' '}
            em atraso
          </span>
          <span>•</span>
          <span>
            <strong className="text-emerald-600 dark:text-emerald-400">{statusCounts.CONCLUIDO}</strong> concluídas
          </span>
        </div>
      </div>

      {/* Linha única de filtros por status (substitui os 6 cartões isolados) */}
      <div className="flex flex-wrap items-center gap-1.5">
        {filterPills.map((pill) => {
          const active = filtroSituacao === pill.key;
          const showCount = pill.key === 'ALL' || pill.count > 0;
          return (
            <button
              key={pill.key}
              type="button"
              onClick={() => setFiltroSituacao(pill.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                active
                  ? 'bg-[#085078] text-white border-[#085078]'
                  : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span>{pill.label}</span>
              {showCount && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-semibold ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {pill.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Busca e filtro de modalidade apenas na visão global */}
      {!isEmbedded && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={buscaLista}
              onChange={(e) => setBuscaLista(e.target.value)}
              placeholder="Buscar estudante ou título..."
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
            />
          </div>

          <div className="w-full sm:w-auto sm:min-w-[235px] shrink-0">
            <EnterpriseSelect
              ariaLabel="Filtrar modalidade da lista"
              size="sm"
              menuAlign="right"
              value={filtroVinculoLista}
              onChange={(val) => setFiltroVinculoLista(val as 'ALL' | TipoVinculo)}
              options={[
                { value: 'ALL', label: 'Aprendizes e Estagiários' },
                { value: 'APRENDIZ', label: 'Somente Aprendizes' },
                { value: 'ESTAGIARIO', label: 'Somente Estagiários' },
              ]}
            />
          </div>
        </div>
      )}

      {scopedSolicitacoes.length === 0 ? (
        <div className="py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
          {baseSolicitacoes.length === 0
            ? 'Nenhuma solicitação atribuída até o momento. Use o formulário acima para definir o primeiro documento com prazo.'
            : 'Nenhuma solicitação encontrada para o filtro selecionado.'}
        </div>
      ) : (
        <div
          className={`space-y-3 ${
            !isEmbedded ? 'max-h-[600px] overflow-y-auto pr-1' : ''
          }`}
        >
          {scopedSolicitacoes.map((sol) => {
            const st = studentsList.find((item) => item.id === sol.alunoId);
            const badge = getSituacaoPrazoBadge(sol.situacaoPrazo);
            const entregaBadge = getSituacaoEntregaBadge(sol.situacaoEntrega);
            const isEditingPrazo = editingPrazoId === sol.id;
            const tipoDocLabel = getSolicitacaoDocLabel(
              String(sol.tipoDocumento),
              st?.tipoVinculo || 'APRENDIZ'
            );
            const tituloExibido = formatSolicitacaoTitulo(sol.titulo || tipoDocLabel);
            const showDocComplement =
              Boolean(sol.titulo) && !isDocLabelRedundantInTitle(tituloExibido, tipoDocLabel);

            return (
              <div
                key={sol.id}
                className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 transition-colors space-y-3 text-xs shadow-2xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                        {tituloExibido}
                      </span>
                      {showDocComplement && (
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          • {tipoDocLabel}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {!isEmbedded && st && (
                        <>
                          <span className="font-medium text-slate-700 dark:text-slate-200">
                            {st.nome}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                              st.tipoVinculo === 'APRENDIZ'
                                ? 'bg-[#085078]/10 text-[#085078] border-[#085078]/20 dark:bg-cyan-500/10 dark:text-cyan-300 dark:border-cyan-500/20'
                                : 'bg-violet-500/10 text-violet-700 border-violet-500/20 dark:text-violet-300 dark:border-violet-500/20'
                            }`}
                          >
                            {st.tipoVinculo === 'APRENDIZ' ? 'Aprendiz' : 'Estagiário'}
                          </span>
                          <span className="text-slate-300 dark:text-slate-600 select-none">•</span>
                        </>
                      )}
                      <span>
                        {sol.faseContrato === 'CONTRATACAO' ? 'Contratação' : 'Durante o Contrato'}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600 select-none">•</span>
                      <span className="inline-flex items-center gap-1 font-mono text-slate-600 dark:text-slate-300">
                        <Calendar className="w-3 h-3 text-[#085078] dark:text-cyan-400 shrink-0" />
                        Prazo: {formatDeadlineBr(sol.prazoLimite)}
                      </span>
                      {sol.enviadoEm && (
                        <>
                          <span className="text-slate-300 dark:text-slate-600 select-none">•</span>
                          <span className="font-mono">
                            Entregue: {formatDeadlineBr(sol.enviadoEm)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    {entregaBadge && (
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border whitespace-nowrap ${entregaBadge.className}`}
                      >
                        {entregaBadge.label}
                      </span>
                    )}
                  </div>
                </div>

                {sol.justificativaRecusa && (
                  <div className="border-l-4 border-l-rose-500 bg-rose-500/5 px-3 py-2 rounded-r-lg text-xs text-rose-700 dark:text-rose-300">
                    <strong>Justificativa da recusa:</strong> {sol.justificativaRecusa}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  {!isEmbedded && sol.status === 'ENVIADO' && sol.documentoId && (
                    <Link
                      href={`/coordenador/dossies?student=${sol.alunoId}&doc=${sol.documentoId}`}
                      className="px-2.5 py-1 rounded-lg bg-[#085078] hover:bg-[#063f60] text-white text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors"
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
                      className="px-2.5 py-1 rounded-lg border border-transparent hover:border-slate-200 dark:hover:border-slate-700 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Clock className="w-3 h-3" />
                      <span>Alterar Prazo</span>
                    </button>
                  )}
                  {sol.status !== 'CONCLUIDO' && sol.status !== 'CANCELADO' && (
                    <button
                      type="button"
                      onClick={() => handleCancelSolicitacao(sol)}
                      className="px-2.5 py-1 rounded-lg border border-transparent hover:border-rose-200/80 dark:hover:border-rose-900/50 hover:bg-rose-50/80 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Ban className="w-3 h-3" />
                      <span>Cancelar</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setHistoryModalId(sol.id)}
                    className="px-2.5 py-1 rounded-lg border border-transparent hover:border-slate-200 dark:hover:border-slate-700 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <History className="w-3 h-3" />
                    <span>Histórico ({sol.historicoPrazos.length})</span>
                  </button>
                </div>

                {isEditingPrazo && (
                  <div className="pt-3 mt-1 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="datetime-local"
                        value={novoPrazo}
                        onChange={(e) => setNovoPrazo(e.target.value)}
                        className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                      />
                      <input
                        type="text"
                        value={motivoPrazo}
                        onChange={(e) => setMotivoPrazo(e.target.value)}
                        placeholder="Motivo da alteração do prazo..."
                        className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingPrazoId(null)}
                        className="px-3 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveNovoPrazo(sol)}
                        className="px-3.5 py-1.5 rounded-lg text-xs bg-[#085078] hover:bg-[#063f60] text-white font-medium cursor-pointer"
                      >
                        Salvar Prazo
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const historyModalSol = historyModalId
    ? baseSolicitacoes.find((s) => s.id === historyModalId)
    : undefined;
  const historyModalStudent = historyModalSol
    ? studentsList.find((item) => item.id === historyModalSol.alunoId)
    : undefined;

  const historyModal = historyModalSol ? (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={() => setHistoryModalId(null)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="history-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-2xl w-full max-w-md overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3
              id="history-modal-title"
              className="text-sm font-bold text-slate-900 dark:text-white truncate"
            >
              Histórico da Solicitação
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {formatSolicitacaoTitulo(historyModalSol.titulo)}
              {historyModalStudent ? ` • ${historyModalStudent.nome}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setHistoryModalId(null)}
            aria-label="Fechar histórico"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 max-h-80 overflow-y-auto space-y-3">
          {historyModalSol.historicoPrazos.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-4">
              Nenhum registro de histórico disponível.
            </p>
          ) : (
            historyModalSol.historicoPrazos.map((h, idx) => (
              <div
                key={idx}
                className="p-3 rounded-lg bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-1 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {formatPrazoHistoricoEvento(h.evento)}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                    {formatDeadlineBr(h.prazo_limite)}
                  </span>
                </div>
                {h.detalhe && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    {h.detalhe}
                  </p>
                )}
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  Por {h.ator}
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  ) : null;

  if (isEmbedded) {
    return (
      <div className="space-y-6">
        {formSection}
        {trackingSection}
        {historyModal}
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {formSection}
        {trackingSection}
      </div>
      {historyModal}
    </>
  );
}
