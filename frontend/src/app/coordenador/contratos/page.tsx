'use client';

import React, { Suspense, useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { useApp } from '@/context/AppContext';
import { ApiError, contratosApi, ContratoResponse } from '@/lib/api';
import { EtapaContrato } from '@/lib/types';
import {
  RefreshCw,
  CheckCircle2,
  Calendar,
  DollarSign,
  Loader2,
  Building2,
  GraduationCap,
  Pencil,
  X,
} from 'lucide-react';
import EnterpriseSelect, { EnterpriseSelectOption } from '@/components/common/EnterpriseSelect';

function addOneYearIso(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00`);
  if (isNaN(d.getTime())) return dateStr;
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString().split('T')[0];
}

function formatDate(dateStr: string): string {
  if (!dateStr) return dateStr;
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

function isContractExpiringSoon(dataFim: string): boolean {
  const end = new Date(dataFim);
  const now = new Date();
  const diff = (end.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
  return diff >= 0 && diff <= 45;
}

function isContractExpired(dataFim: string): boolean {
  return new Date(dataFim) < new Date();
}

const ETAPAS: Array<{ value: EtapaContrato; label: string }> = [
  { value: 'CONTRATACAO', label: 'Em Contratação' },
  { value: 'VIGENTE', label: 'Vigente' },
  { value: 'RENOVACAO', label: 'Em Renovação / Aditivo' },
  { value: 'ENCERRADO', label: 'Encerrado' },
  { value: 'RESCINDIDO', label: 'Rescindido' },
];

const isUuid = (val?: string | null) =>
  Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

function ContratosContent() {
  const searchParams = useSearchParams();
  const studentParam = searchParams.get('student') || '';

  const {
    allStudentsList,
    instituicoes,
    empresas,
    syncStudentContrato,
    setToastMessage,
  } = useApp();
  const [contratos, setContratos] = useState<ContratoResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [contratoAlunoId, setContratoAlunoId] = useState<string>('');
  const [contratoNumero, setContratoNumero] = useState<string>('');
  const [etapa, setEtapa] = useState<EtapaContrato>('CONTRATACAO');
  const [instituicaoId, setInstituicaoId] = useState<string>('');
  const [empresaId, setEmpresaId] = useState<string | null>(null);
  const [observacoesContratacao, setObservacoesContratacao] = useState<string>('');
  const todayIso = new Date().toISOString().split('T')[0];
  const [contratoInicio, setContratoInicio] = useState<string>(todayIso);
  const [contratoFim, setContratoFim] = useState<string>(() => addOneYearIso(todayIso));
  const [contratoBolsa, setContratoBolsa] = useState<string>('1650');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [editingContrato, setEditingContrato] = useState<ContratoResponse | null>(null);
  const [editNumero, setEditNumero] = useState<string>('');
  const [editInicio, setEditInicio] = useState<string>('');
  const [editFim, setEditFim] = useState<string>('');
  const [editBolsa, setEditBolsa] = useState<string>('');
  const [editInstituicaoId, setEditInstituicaoId] = useState<string>('');
  const [editEmpresaId, setEditEmpresaId] = useState<string | null>(null);
  const [editEtapa, setEditEtapa] = useState<EtapaContrato>('CONTRATACAO');
  const [editObservacoes, setEditObservacoes] = useState<string>('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const selectedStudent = allStudentsList.find((s) => s.id === contratoAlunoId);

  const studentOptions = useMemo<EnterpriseSelectOption[]>(
    () =>
      allStudentsList.map((s) => ({
        value: s.id,
        label: `${s.nome} (${s.matricula})`,
        keywords: `${s.cpf || ''} ${s.matricula || ''}`,
        badge: s.tipoVinculo === 'APRENDIZ' ? 'Aprendiz' : 'Estagiário',
        badgeTone: s.tipoVinculo === 'APRENDIZ' ? 'aprendiz' : 'estagiario',
      })),
    [allStudentsList]
  );

  const instituicaoOptions = useMemo<EnterpriseSelectOption[]>(
    () => [
      { value: '', label: 'Sem instituição vinculada', keywords: 'sem vinculo nenhuma' },
      ...instituicoes.map((inst) => ({
        value: inst.id,
        label: inst.razaoSocial,
        keywords: `${inst.cnpj || ''} ${inst.cidade || ''}`,
      })),
    ],
    [instituicoes]
  );

  const empresaOptions = useMemo<EnterpriseSelectOption[]>(
    () => [
      { value: '', label: 'Empresa não vinculada', keywords: 'sem vinculo nenhuma' },
      ...empresas.map((emp) => ({
        value: emp.id,
        label: emp.razaoSocial,
        keywords: `${emp.nomeFantasia || ''} ${emp.cnpj || ''} ${emp.cidade || ''} ${emp.cidadeUf || ''}`,
      })),
    ],
    [empresas]
  );

  const etapaOptions = useMemo<EnterpriseSelectOption[]>(
    () => ETAPAS.map((item) => ({ value: item.value, label: item.label })),
    []
  );

  const etapaCardOptions = useMemo<EnterpriseSelectOption[]>(
    () => ETAPAS.map((item) => ({ value: item.value, label: `Etapa: ${item.label}` })),
    []
  );

  const loadContratos = async () => {
    setIsLoading(true);
    try {
      const data = await contratosApi.list(0, 200);
      setContratos(data);
    } catch {
      setContratos([]);
    }
    setIsLoading(false);
  };

  useEffect(() => {
    loadContratos();
  }, []);

  useEffect(() => {
    if (!studentParam) return;
    const matched = allStudentsList.find((s) => s.id === studentParam);
    if (matched) {
      setContratoAlunoId(matched.id);
      setInstituicaoId(matched.instituicaoId || '');
      setEmpresaId(matched.empresaId || null);
      if (matched.dataAdmissao) {
        setContratoInicio(matched.dataAdmissao);
      }
    }
  }, [studentParam, allStudentsList]);

  const handleSelectAluno = (id: string) => {
    setContratoAlunoId(id);
    const st = allStudentsList.find((s) => s.id === id);
    if (st) {
      setInstituicaoId(st.instituicaoId || '');
      setEmpresaId(st.empresaId || null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contratoAlunoId || !contratoNumero.trim() || !contratoInicio || !contratoFim) {
      setToastMessage({
        title: 'Campos obrigatórios',
        desc: 'Selecione o estudante e preencha número do contrato e vigência.',
        type: 'error',
      });
      return;
    }
    if (contratoInicio > contratoFim) {
      setToastMessage({
        title: 'Vigência inválida',
        desc: 'A data de início não pode ser posterior à data de término.',
        type: 'error',
      });
      return;
    }
    setIsSubmitting(true);
    try {
      const bolsaNum = parseFloat(contratoBolsa.replace(',', '.'));
      const novo = await contratosApi.create({
        aluno_id: contratoAlunoId,
        numero_contrato: contratoNumero.trim(),
        tipo_vinculo: selectedStudent?.tipoVinculo,
        etapa,
        instituicao_id: isUuid(instituicaoId) ? instituicaoId : undefined,
        empresa_id: isUuid(empresaId) ? (empresaId as string) : undefined,
        observacoes_contratacao: observacoesContratacao.trim() || undefined,
        data_inicio: contratoInicio,
        data_fim: contratoFim,
        valor_bolsa: isNaN(bolsaNum) ? undefined : bolsaNum,
      });
      setContratos((prev) => [novo, ...prev]);
      syncStudentContrato(novo);
      setToastMessage({
        title: 'Contrato registrado',
        desc: `${contratoNumero.trim()} (${ETAPAS.find((item) => item.value === etapa)?.label || etapa})`,
        type: 'success',
      });
      setContratoNumero('');
      setContratoAlunoId('');
      setInstituicaoId('');
      setEmpresaId(null);
      setObservacoesContratacao('');
      const resetInicio = new Date().toISOString().split('T')[0];
      setContratoInicio(resetInicio);
      setContratoFim(addOneYearIso(resetInicio));
      setContratoBolsa('1650');
    } catch (err) {
      setToastMessage({
        title: 'Erro ao registrar contrato',
        desc: err instanceof ApiError ? err.message : 'Verifique os dados e tente novamente.',
        type: 'error',
      });
    }
    setIsSubmitting(false);
  };

  const handleChangeEtapa = async (contratoId: string, novaEtapa: EtapaContrato) => {
    try {
      const updated = await contratosApi.update(contratoId, { etapa: novaEtapa });
      setContratos((prev) => prev.map((c) => (c.id === contratoId ? updated : c)));
      syncStudentContrato(updated);
      setToastMessage({
        title: 'Etapa atualizada',
        desc: `Contrato movido para ${ETAPAS.find((e) => e.value === novaEtapa)?.label || novaEtapa}.`,
        type: 'success',
      });
    } catch (err) {
      setToastMessage({
        title: 'Erro ao atualizar etapa',
        desc: err instanceof ApiError ? err.message : 'Não foi possível alterar a etapa.',
        type: 'error',
      });
    }
  };

  const openEditContrato = (c: ContratoResponse) => {
    setEditingContrato(c);
    setEditNumero(c.numero_contrato || '');
    setEditInicio(c.data_inicio || '');
    setEditFim(c.data_fim || '');
    setEditBolsa(c.valor_bolsa != null ? String(c.valor_bolsa) : '');
    setEditInstituicaoId(c.instituicao_id || '');
    setEditEmpresaId(c.empresa_id || null);
    setEditEtapa((c.etapa as EtapaContrato) || 'CONTRATACAO');
    setEditObservacoes(c.observacoes_contratacao || '');
  };

  const handleSaveEditContrato = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingContrato) return;
    if (!editNumero.trim() || !editInicio || !editFim) {
      setToastMessage({
        title: 'Campos obrigatórios',
        desc: 'Informe número do contrato e vigência completa.',
        type: 'error',
      });
      return;
    }
    if (editInicio > editFim) {
      setToastMessage({
        title: 'Vigência inválida',
        desc: 'A data de início não pode ser posterior à data de término.',
        type: 'error',
      });
      return;
    }
    setIsSavingEdit(true);
    try {
      const bolsaNum = editBolsa.trim() ? parseFloat(editBolsa.replace(',', '.')) : undefined;
      const updated = await contratosApi.update(editingContrato.id, {
        numero_contrato: editNumero.trim(),
        data_inicio: editInicio,
        data_fim: editFim,
        valor_bolsa: bolsaNum !== undefined && !isNaN(bolsaNum) ? bolsaNum : undefined,
        instituicao_id: isUuid(editInstituicaoId) ? editInstituicaoId : null,
        empresa_id: isUuid(editEmpresaId) ? (editEmpresaId as string) : null,
        etapa: editEtapa,
        observacoes_contratacao: editObservacoes.trim() || null,
      });
      setContratos((prev) => prev.map((c) => (c.id === editingContrato.id ? updated : c)));
      syncStudentContrato(updated);
      setEditingContrato(null);
      setToastMessage({
        title: 'Contrato atualizado',
        desc: `Alterações em ${updated.numero_contrato} salvas com sucesso.`,
        type: 'success',
      });
    } catch (err) {
      setToastMessage({
        title: 'Erro ao atualizar contrato',
        desc: err instanceof ApiError ? err.message : 'Não foi possível salvar as alterações.',
        type: 'error',
      });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const getStudentInfo = (alunoId: string) => {
    return allStudentsList.find((st) => st.id === alunoId);
  };

  const getInstName = (id?: string | null) =>
    instituicoes.find((i) => i.id === id)?.razaoSocial;
  const getEmpName = (id?: string | null) =>
    empresas.find((e) => e.id === id)?.razaoSocial;

  return (
    <div className="space-y-6 animate-fadeIn">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 flex items-center justify-between shadow-sm">
        <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white">
          Gestão de Contratos & Etapas da Contratação
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 shadow-sm p-6 space-y-5">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Registrar Contrato / Etapa de Contratação
            </h2>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            <div>
              <label className="font-semibold text-slate-900 dark:text-slate-100 block mb-1">
                Estudante
              </label>
              <EnterpriseSelect
                ariaLabel="Estudante"
                options={studentOptions}
                value={contratoAlunoId}
                onChange={handleSelectAluno}
                searchable
                searchPlaceholder="Buscar estudante por nome ou matrícula..."
                emptyMessage="Nenhum estudante encontrado."
                placeholder="Selecione o estudante..."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-900 dark:text-slate-100 block mb-1">
                  {selectedStudent?.tipoVinculo === 'APRENDIZ'
                    ? 'Nº Contrato de Aprendizagem'
                    : selectedStudent?.tipoVinculo === 'ESTAGIARIO'
                    ? 'Número do TCE'
                    : 'Número do Contrato / TCE'}
                </label>
                <input
                  type="text"
                  required
                  value={contratoNumero}
                  onChange={(e) => setContratoNumero(e.target.value)}
                  placeholder={
                    selectedStudent?.tipoVinculo === 'APRENDIZ'
                      ? 'Ex: APREND-2026-001'
                      : 'Ex: TCE-2026-042'
                  }
                  className="w-full h-10 bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg px-3 font-mono text-slate-950 dark:text-white focus:outline-none focus:border-[#085078]"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-900 dark:text-slate-100 block mb-1">
                  Etapa da Contratação
                </label>
                <EnterpriseSelect
                  ariaLabel="Etapa da Contratação"
                  options={etapaOptions}
                  value={etapa}
                  onChange={(val) => setEtapa(val as EtapaContrato)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-900 dark:text-slate-100 block mb-1">
                  Instituição de Ensino (independente)
                </label>
                <EnterpriseSelect
                  ariaLabel="Instituição de Ensino"
                  options={instituicaoOptions}
                  value={instituicaoId}
                  onChange={setInstituicaoId}
                  searchable
                  searchPlaceholder="Buscar instituição..."
                  placeholder="Selecionar instituição..."
                />
              </div>

              <div>
                <label className="font-semibold text-slate-900 dark:text-slate-100 block mb-1">
                  Empresa Concedente (independente)
                </label>
                <EnterpriseSelect
                  ariaLabel="Empresa Concedente"
                  options={empresaOptions}
                  value={empresaId ?? ''}
                  onChange={(val) => setEmpresaId(val || null)}
                  searchable
                  searchPlaceholder="Buscar empresa..."
                  emptyMessage="Nenhuma empresa encontrada."
                  placeholder="Selecionar empresa..."
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-900 dark:text-slate-100 block mb-1">
                  Data de Início
                </label>
                <input
                  type="date"
                  required
                  value={contratoInicio}
                  onChange={(e) => setContratoInicio(e.target.value)}
                  className="w-full h-10 bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg px-3 text-slate-950 dark:text-white focus:outline-none focus:border-[#085078]"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-900 dark:text-slate-100 block mb-1">
                  Data de Término
                </label>
                <input
                  type="date"
                  required
                  value={contratoFim}
                  onChange={(e) => setContratoFim(e.target.value)}
                  className="w-full h-10 bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg px-3 text-slate-950 dark:text-white focus:outline-none focus:border-[#085078]"
                />
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-900 dark:text-slate-100 block mb-1">
                {selectedStudent?.tipoVinculo === 'APRENDIZ'
                  ? 'Salário / Bolsa (R$)'
                  : selectedStudent?.tipoVinculo === 'ESTAGIARIO'
                  ? 'Bolsa-Auxílio (R$)'
                  : 'Bolsa / Remuneração (R$)'}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={contratoBolsa}
                onChange={(e) => setContratoBolsa(e.target.value)}
                placeholder="Ex: 1650.00"
                className="w-full h-10 bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg px-3 font-mono text-slate-950 dark:text-white focus:outline-none focus:border-[#085078]"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-900 dark:text-slate-100 block mb-1">
                Observações da Contratação (opcional)
              </label>
              <textarea
                rows={2}
                value={observacoesContratacao}
                onChange={(e) => setObservacoesContratacao(e.target.value)}
                placeholder="Anotações sobre contratação, aditivos ou pendências do vínculo..."
                className="w-full bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 text-slate-950 dark:text-white focus:outline-none focus:border-[#085078]"
              />
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full px-6 py-2.5 text-sm font-medium text-white bg-[#085078] hover:bg-[#063f60] rounded-lg shadow-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? (
                  <span className="flex items-center justify-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Registrando...
                  </span>
                ) : (
                  'Registrar Contrato / TCE'
                )}
              </button>
            </div>
          </form>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Contratos Registrados ({contratos.length})
            </h2>
            <button
              type="button"
              onClick={loadContratos}
              disabled={isLoading}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Recarregar contratos"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-6 h-6 animate-spin text-[#085078] dark:text-cyan-400" />
            </div>
          ) : contratos.length === 0 ? (
            <div className="text-center py-10 text-xs text-slate-500 dark:text-slate-400">
              Nenhum contrato registrado ainda.
            </div>
          ) : (
            <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
              {contratos.map((c) => {
                const expired = isContractExpired(c.data_fim);
                const expiring = !expired && isContractExpiringSoon(c.data_fim);
                const stInfo = getStudentInfo(c.aluno_id);
                const vinculo = c.tipo_vinculo || stInfo?.tipoVinculo;
                const instLabel = getInstName(c.instituicao_id) || stInfo?.instituicao;
                const empLabel = getEmpName(c.empresa_id) || stInfo?.empresa;

                return (
                  <div
                    key={c.id}
                    className={`p-4 rounded-lg border text-xs bg-white dark:bg-slate-900 space-y-2.5 ${
                      expired
                        ? 'border-rose-500/70'
                        : expiring
                        ? 'border-amber-500/70'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-bold font-mono text-slate-900 dark:text-white">
                            {c.numero_contrato}
                          </p>
                          {vinculo && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#085078]/10 text-[#085078] dark:text-cyan-300">
                              {vinculo === 'APRENDIZ' ? 'Aprendiz' : 'Estagiário'}
                            </span>
                          )}
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 mt-0.5 font-medium truncate">
                          {stInfo ? stInfo.nome : c.aluno_id}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase ${
                          expired
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                            : expiring
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        }`}
                      >
                        {expired ? 'Expirado' : expiring ? 'Vencendo' : 'Vigente'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="flex items-center gap-1 truncate">
                        <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{instLabel || 'Instituição não vinculada'}</span>
                      </span>
                      <span className="flex items-center gap-1 truncate">
                        <Building2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{empLabel || 'Empresa não vinculada'}</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3 shrink-0" />
                          {formatDate(c.data_inicio)} — {formatDate(c.data_fim)}
                        </span>
                        {c.valor_bolsa && (
                          <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                            <DollarSign className="w-3 h-3 shrink-0" />
                            R$ {c.valor_bolsa}
                          </span>
                        )}
                        {c.ativo && (
                          <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            Ativo
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditContrato(c)}
                          className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer shrink-0"
                          title="Editar dados do contrato"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Editar</span>
                        </button>
                        <div className="flex-1 sm:w-[205px] shrink-0">
                          <EnterpriseSelect
                            ariaLabel="Etapa do contrato"
                            size="sm"
                            menuAlign="right"
                            options={etapaCardOptions}
                            value={c.etapa || 'CONTRATACAO'}
                            onChange={(val) => handleChangeEtapa(c.id, val as EtapaContrato)}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {editingContrato && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Editar Contrato
              </h3>
              <button
                type="button"
                onClick={() => setEditingContrato(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Fechar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditContrato} className="p-6 space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-200 block">
                  Número do Contrato / TCE
                </label>
                <input
                  type="text"
                  required
                  value={editNumero}
                  onChange={(e) => setEditNumero(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-200 block">
                    Data de Início
                  </label>
                  <input
                    type="date"
                    required
                    value={editInicio}
                    onChange={(e) => setEditInicio(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-200 block">
                    Data de Término
                  </label>
                  <input
                    type="date"
                    required
                    value={editFim}
                    onChange={(e) => setEditFim(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-200 block">
                    Valor da Bolsa (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editBolsa}
                    onChange={(e) => setEditBolsa(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-200 block">
                    Etapa
                  </label>
                  <EnterpriseSelect
                    ariaLabel="Etapa do contrato em edição"
                    options={etapaOptions}
                    value={editEtapa}
                    onChange={(val) => setEditEtapa(val as EtapaContrato)}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-200 block">
                  Instituição de Ensino
                </label>
                <EnterpriseSelect
                  ariaLabel="Instituição de Ensino"
                  options={instituicaoOptions}
                  value={editInstituicaoId}
                  onChange={setEditInstituicaoId}
                  searchable
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-200 block">
                  Empresa Concedente
                </label>
                <EnterpriseSelect
                  ariaLabel="Empresa Concedente"
                  options={empresaOptions}
                  value={editEmpresaId || ''}
                  onChange={(val) => setEditEmpresaId(val || null)}
                  searchable
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-200 block">
                  Observações
                </label>
                <textarea
                  rows={2}
                  value={editObservacoes}
                  onChange={(e) => setEditObservacoes(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingContrato(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#085078] hover:bg-[#063f60] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {isSavingEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Salvar Alterações</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ContratosPage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 text-center flex flex-col items-center justify-center space-y-2 text-slate-700 dark:text-slate-300 font-medium">
          <Loader2 className="w-6 h-6 animate-spin text-[#085078] dark:text-cyan-400" />
          <span className="text-xs">Carregando contratos...</span>
        </div>
      }
    >
      <ContratosContent />
    </Suspense>
  );
}
