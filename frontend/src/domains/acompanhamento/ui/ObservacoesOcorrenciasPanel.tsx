'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, MessageSquareText, Plus } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { acompanhamentoApi, ApiError, ObservacaoResponse } from '@/lib/api';
import { ObservacaoOcorrenciaItem, TipoObservacao } from '@/lib/types';
import EnterpriseSelect, { EnterpriseSelectOption } from '@/components/common/EnterpriseSelect';

interface ObservacoesOcorrenciasPanelProps {
  studentId: string;
  contratoId?: string;
  canCreate: boolean;
  compactEmpty?: boolean;
}

function mapObservacao(o: ObservacaoResponse): ObservacaoOcorrenciaItem {
  return {
    id: o.id,
    alunoId: o.aluno_id,
    contratoId: o.contrato_id || undefined,
    autorNome: o.autor_nome,
    tipo: o.tipo,
    cicloReferencia: o.ciclo_referencia || undefined,
    titulo: o.titulo,
    descricao: o.descricao,
    dataEvento: o.data_evento,
  };
}

export default function ObservacoesOcorrenciasPanel({
  studentId,
  contratoId,
  canCreate,
  compactEmpty = false,
}: ObservacoesOcorrenciasPanelProps) {
  const { currentUserProfile, setToastMessage } = useApp();
  const [items, setItems] = useState<ObservacaoOcorrenciaItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const [tipo, setTipo] = useState<TipoObservacao>('OBSERVACAO');
  const [cicloReferencia, setCicloReferencia] = useState('2026.2');
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const tipoOptions = useMemo<EnterpriseSelectOption[]>(
    () => [
      { value: 'OBSERVACAO', label: 'Observação' },
      { value: 'OCORRENCIA', label: 'Ocorrência' },
      { value: 'ACOMPANHAMENTO', label: 'Acompanhamento' },
      { value: 'ELOGIO', label: 'Elogio' },
      { value: 'ADVERTENCIA', label: 'Advertência' },
    ],
    []
  );

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!studentId || !/^[0-9a-f]{8}-/i.test(studentId)) {
        setItems([]);
        return;
      }
      setIsLoading(true);
      try {
        const res = await acompanhamentoApi.listByAluno(studentId);
        if (!cancelled) setItems(res.map(mapObservacao));
      } catch {
        if (!cancelled) setItems([]);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titulo.trim() || !descricao.trim()) return;
    setIsSubmitting(true);
    try {
      const created = await acompanhamentoApi.create({
        aluno_id: studentId,
        contrato_id: contratoId,
        tipo,
        ciclo_referencia: cicloReferencia.trim() || undefined,
        titulo: titulo.trim(),
        descricao: descricao.trim(),
      });
      setItems((prev) => [mapObservacao(created), ...prev]);
      setTitulo('');
      setDescricao('');
      setToastMessage({
        title: 'Registro salvo',
        desc: 'Observação/ocorrência adicionada à linha do tempo.',
        type: 'success',
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setToastMessage({ title: 'Erro ao registrar', desc: err.message, type: 'error' });
      } else {
        setItems((prev) => [
          {
            id: `obs-${Date.now()}`,
            alunoId: studentId,
            contratoId,
            autorNome: currentUserProfile.nome,
            tipo,
            cicloReferencia: cicloReferencia.trim() || undefined,
            titulo: titulo.trim(),
            descricao: descricao.trim(),
            dataEvento: new Date().toISOString(),
          },
          ...prev,
        ]);
        setTitulo('');
        setDescricao('');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (compactEmpty && !canCreate && !isLoading && items.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3 flex items-center justify-between gap-3 text-xs shadow-2xs">
        <span className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
          <MessageSquareText className="w-4 h-4 text-[#085078] dark:text-cyan-400 shrink-0" />
          <span>Observações & Ocorrências do Vínculo</span>
        </span>
        <span className="text-[11px] text-slate-400 dark:text-slate-500">
          Nenhum registro
        </span>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 shadow-sm">
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <MessageSquareText className="w-4 h-4 text-[#085078] dark:text-cyan-400" />
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Observações & Ocorrências do Vínculo
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Registro cronológico integrado ao estudante, contrato ativo e ciclo.
          </p>
        </div>
      </div>

      {canCreate && (
        <form onSubmit={handleSubmit} className="space-y-2.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <EnterpriseSelect
              ariaLabel="Tipo de registro"
              size="sm"
              options={tipoOptions}
              value={tipo}
              onChange={(val) => setTipo(val as TipoObservacao)}
            />
            <input
              type="text"
              value={cicloReferencia}
              onChange={(e) => setCicloReferencia(e.target.value)}
              placeholder="Ciclo / Semestre (ex: 2026.2)"
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
            <input
              type="text"
              required
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Título do registro"
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              required
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Descreva a observação, ocorrência ou encaminhamento..."
              className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-9 px-4 rounded-lg bg-[#085078] hover:bg-[#063f60] text-white font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>Registrar</span>
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="py-6 flex justify-center">
          <Loader2 className="w-5 h-5 animate-spin text-[#085078]" />
        </div>
      ) : items.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
          Nenhuma observação ou ocorrência registrada até o momento.
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((obs) => (
            <div
              key={obs.id}
              className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-xs space-y-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#085078]/10 text-[#085078] dark:text-cyan-300">
                    {obs.tipo}
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">{obs.titulo}</span>
                  {obs.cicloReferencia && (
                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      • {obs.cicloReferencia}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  {new Date(obs.dataEvento).toLocaleDateString('pt-BR')} • {obs.autorNome}
                </span>
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{obs.descricao}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
