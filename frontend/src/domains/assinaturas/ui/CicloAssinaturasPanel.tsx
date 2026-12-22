'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileSignature,
  Loader2,
  Paperclip,
  Plus,
  XCircle,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { ApiError, assinaturasApi, AssinaturaCicloResponse } from '@/lib/api';
import {
  CicloAssinaturaItem,
  PapelAssinatura,
  StatusAssinaturaPapel,
} from '@/lib/types';

interface CicloAssinaturasPanelProps {
  studentId: string;
  contratoId?: string;
  mode: 'COORDINATOR' | 'STUDENT';
  compactEmpty?: boolean;
}

function mapCiclo(c: AssinaturaCicloResponse): CicloAssinaturaItem {
  return {
    id: c.id,
    alunoId: c.aluno_id,
    contratoId: c.contrato_id || undefined,
    documentoId: c.documento_id || undefined,
    moduloSemestre: c.modulo_semestre,
    titulo: c.titulo,
    statusProfessor: c.status_professor,
    assinadoProfessorPor: c.assinado_professor_por || undefined,
    assinadoProfessorEm: c.assinado_professor_em || undefined,
    justificativaProfessor: c.justificativa_professor || undefined,
    statusGestor: c.status_gestor,
    assinadoGestorPor: c.assinado_gestor_por || undefined,
    assinadoGestorEm: c.assinado_gestor_em || undefined,
    justificativaGestor: c.justificativa_gestor || undefined,
    statusAluno: c.status_aluno,
    assinadoAlunoPor: c.assinado_aluno_por || undefined,
    assinadoAlunoEm: c.assinado_aluno_em || undefined,
    justificativaAluno: c.justificativa_aluno || undefined,
    registroHistorico: c.registro_historico || [],
  };
}

function statusPill(st: StatusAssinaturaPapel) {
  if (st === 'ASSINADO') {
    return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60';
  }
  if (st === 'RECUSADO') {
    return 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800/60';
  }
  return 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800/60';
}

export default function CicloAssinaturasPanel({
  studentId,
  contratoId,
  mode,
  compactEmpty = false,
}: CicloAssinaturasPanelProps) {
  const { currentUserProfile, setToastMessage } = useApp();
  const [ciclos, setCiclos] = useState<CicloAssinaturaItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const [moduloSemestre, setModuloSemestre] = useState('2026.2 • Módulo II');
  const [tituloCiclo, setTituloCiclo] = useState('Termo de Frequência e Acompanhamento');
  const [isCreating, setIsCreating] = useState(false);

  const [rejectTarget, setRejectTarget] = useState<{
    cicloId: string;
    papel: PapelAssinatura;
  } | null>(null);
  const [rejectJustificativa, setRejectJustificativa] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!studentId || !/^[0-9a-f]{8}-/i.test(studentId)) {
        setCiclos([]);
        return;
      }
      setIsLoading(true);
      try {
        const res = await assinaturasApi.listByAluno(studentId);
        if (!cancelled) setCiclos(res.map(mapCiclo));
      } catch {
        if (!cancelled) setCiclos([]);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  const handleCreateCiclo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moduloSemestre.trim() || !tituloCiclo.trim()) return;
    setIsCreating(true);
    try {
      const created = await assinaturasApi.create({
        aluno_id: studentId,
        contrato_id: contratoId,
        modulo_semestre: moduloSemestre.trim(),
        titulo: tituloCiclo.trim(),
      });
      setCiclos((prev) => [mapCiclo(created), ...prev]);
      setToastMessage({
        title: 'Fluxo de assinatura aberto',
        desc: `${moduloSemestre} pronto para assinatura de Professor, Gestor e Aluno.`,
        type: 'success',
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setToastMessage({ title: 'Erro ao criar ciclo', desc: err.message, type: 'error' });
      } else {
        const offline: CicloAssinaturaItem = {
          id: `ciclo-${Date.now()}`,
          alunoId: studentId,
          contratoId,
          moduloSemestre: moduloSemestre.trim(),
          titulo: tituloCiclo.trim(),
          statusProfessor: 'PENDENTE',
          statusGestor: 'PENDENTE',
          statusAluno: 'PENDENTE',
          registroHistorico: [
            {
              evento: 'CICLO_CRIADO',
              ator: currentUserProfile.nome,
              detalhe: `Ciclo ${moduloSemestre.trim()} aberto.`,
              registrado_em: new Date().toISOString(),
            },
          ],
        };
        setCiclos((prev) => [offline, ...prev]);
      }
    } finally {
      setIsCreating(false);
    }
  };

  const handleSignAction = async (
    cicloId: string,
    papel: PapelAssinatura,
    status: 'ASSINADO' | 'RECUSADO',
    justificativa?: string
  ) => {
    if (status === 'RECUSADO' && !justificativa?.trim()) {
      setToastMessage({
        title: 'Justificativa obrigatória',
        desc: 'Informe o motivo ao recusar a assinatura.',
        type: 'error',
      });
      return;
    }

    try {
      const updated = await assinaturasApi.assinar(cicloId, {
        papel,
        status,
        justificativa: justificativa?.trim(),
        assinante_nome: currentUserProfile.nome,
      });
      const mapped = mapCiclo(updated);
      setCiclos((prev) => prev.map((c) => (c.id === cicloId ? mapped : c)));
      setRejectTarget(null);
      setRejectJustificativa('');
      setToastMessage({
        title: status === 'ASSINADO' ? 'Assinatura digital registrada' : 'Assinatura recusada',
        desc: `Papel ${papel} atualizado com sucesso.`,
        type: status === 'ASSINADO' ? 'success' : 'info',
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setToastMessage({ title: 'Erro na assinatura', desc: err.message, type: 'error' });
        return;
      }
      const agora = new Date().toISOString();
      setCiclos((prev) =>
        prev.map((c) => {
          if (c.id !== cicloId) return c;
          const patch =
            papel === 'PROFESSOR'
              ? {
                  statusProfessor: status,
                  assinadoProfessorPor: currentUserProfile.nome,
                  assinadoProfessorEm: agora,
                  justificativaProfessor: justificativa?.trim(),
                }
              : papel === 'GESTOR_COORDENADOR'
              ? {
                  statusGestor: status,
                  assinadoGestorPor: currentUserProfile.nome,
                  assinadoGestorEm: agora,
                  justificativaGestor: justificativa?.trim(),
                }
              : {
                  statusAluno: status,
                  assinadoAlunoPor: currentUserProfile.nome,
                  assinadoAlunoEm: agora,
                  justificativaAluno: justificativa?.trim(),
                };
          return { ...c, ...patch };
        })
      );
      setRejectTarget(null);
      setRejectJustificativa('');
    }
  };

  const handleAttachPhysical = async (cicloId: string, file: File) => {
    try {
      const updated = await assinaturasApi.anexarFisico(cicloId, file);
      const mapped = mapCiclo(updated);
      setCiclos((prev) => prev.map((c) => (c.id === cicloId ? mapped : c)));
      setToastMessage({
        title: 'Registro físico anexado',
        desc: `Arquivo '${file.name}' vinculado ao ciclo.`,
        type: 'success',
      });
    } catch (err) {
      setToastMessage({
        title: 'Erro ao anexar registro físico',
        desc: err instanceof ApiError ? err.message : 'Falha no envio do arquivo.',
        type: 'error',
      });
    }
  };

  if (compactEmpty && mode === 'STUDENT' && !isLoading && ciclos.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3 flex items-center justify-between gap-3 text-xs shadow-2xs">
        <span className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
          <FileSignature className="w-4 h-4 text-[#085078] dark:text-cyan-400 shrink-0" />
          <span>Assinaturas por Módulo / Semestre</span>
        </span>
        <span className="text-[11px] text-slate-400 dark:text-slate-500">
          Nenhum ciclo aberto
        </span>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <FileSignature className="w-4 h-4 text-[#085078] dark:text-cyan-400" />
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Documento Recorrente por Módulo / Semestre (Assinatura Digital)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Assinatura digital de Professor, Gestor/Coordenador e Aluno, com opção de anexo físico.
            </p>
          </div>
        </div>
      </div>

      {mode === 'COORDINATOR' && (
        <form onSubmit={handleCreateCiclo} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <input
            type="text"
            value={moduloSemestre}
            onChange={(e) => setModuloSemestre(e.target.value)}
            placeholder="Módulo / Semestre (ex: 2026.2)"
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
          />
          <input
            type="text"
            value={tituloCiclo}
            onChange={(e) => setTituloCiclo(e.target.value)}
            placeholder="Título do documento recorrente"
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-[#085078]"
          />
          <button
            type="submit"
            disabled={isCreating}
            className="h-9 px-4 rounded-lg bg-[#085078] hover:bg-[#063f60] text-white font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {isCreating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            <span>Abrir Ciclo Digital</span>
          </button>
        </form>
      )}

      {isLoading ? (
        <div className="py-8 flex justify-center">
          <Loader2 className="w-5 h-5 animate-spin text-[#085078]" />
        </div>
      ) : ciclos.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
          Nenhum ciclo semestral/modular aberto para este estudante.
        </div>
      ) : (
        <div className="space-y-4">
          {ciclos.map((ciclo) => {
            const roles: Array<{
              papel: PapelAssinatura;
              label: string;
              status: StatusAssinaturaPapel;
              por?: string;
              justificativa?: string;
              canAct: boolean;
            }> = [
              {
                papel: 'PROFESSOR',
                label: 'Professor',
                status: ciclo.statusProfessor,
                por: ciclo.assinadoProfessorPor,
                justificativa: ciclo.justificativaProfessor,
                canAct: mode === 'COORDINATOR',
              },
              {
                papel: 'GESTOR_COORDENADOR',
                label: 'Gestor / Coordenador',
                status: ciclo.statusGestor,
                por: ciclo.assinadoGestorPor,
                justificativa: ciclo.justificativaGestor,
                canAct: mode === 'COORDINATOR',
              },
              {
                papel: 'ALUNO',
                label: 'Aluno',
                status: ciclo.statusAluno,
                por: ciclo.assinadoAlunoPor,
                justificativa: ciclo.justificativaAluno,
                canAct: mode === 'STUDENT',
              },
            ];

            return (
              <div
                key={ciclo.id}
                className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {ciclo.titulo}
                    </span>
                    <span className="ml-2 px-2 py-0.5 rounded-md text-[10px] font-mono bg-[#085078]/10 text-[#085078] dark:text-cyan-300">
                      {ciclo.moduloSemestre}
                    </span>
                  </div>

                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                    <Paperclip className="w-3.5 h-3.5" />
                    <span>{ciclo.documentoId ? 'Substituir Anexo Físico' : 'Anexar Registro Físico'}</span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.[0]) {
                          handleAttachPhysical(ciclo.id, e.target.files[0]);
                        }
                      }}
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {roles.map((r) => (
                    <div
                      key={r.papel}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {r.label}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusPill(r.status)}`}>
                          {r.status}
                        </span>
                      </div>

                      {r.por && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Por: {r.por}
                        </p>
                      )}
                      {r.justificativa && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400">
                          Motivo: {r.justificativa}
                        </p>
                      )}

                      {r.canAct && (
                        <div className="flex items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => handleSignAction(ciclo.id, r.papel, 'ASSINADO')}
                            className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Assinar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRejectTarget({ cicloId: ciclo.id, papel: r.papel });
                              setRejectJustificativa('');
                            }}
                            className="flex-1 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3 h-3" />
                            <span>Recusar</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {rejectTarget && rejectTarget.cicloId === ciclo.id && (
                  <div className="p-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/30 space-y-2 text-xs">
                    <label className="font-semibold text-rose-800 dark:text-rose-200 block">
                      Justificativa obrigatória para recusa ({rejectTarget.papel})
                    </label>
                    <textarea
                      rows={2}
                      value={rejectJustificativa}
                      onChange={(e) => setRejectJustificativa(e.target.value)}
                      placeholder="Descreva o motivo da recusa da assinatura..."
                      className="w-full p-2 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setRejectTarget(null)}
                        className="px-3 py-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={!rejectJustificativa.trim()}
                        onClick={() =>
                          handleSignAction(
                            ciclo.id,
                            rejectTarget.papel,
                            'RECUSADO',
                            rejectJustificativa
                          )
                        }
                        className="px-3 py-1 rounded-lg bg-rose-600 text-white font-medium disabled:opacity-50 cursor-pointer"
                      >
                        Confirmar Recusa
                      </button>
                    </div>
                  </div>
                )}

                {ciclo.registroHistorico.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700/60 space-y-1">
                    {ciclo.registroHistorico.slice(-3).map((ev, idx) => (
                      <div key={idx} className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>
                          <strong className="text-slate-700 dark:text-slate-200">{ev.ator}:</strong>{' '}
                          {ev.detalhe}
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
  );
}
