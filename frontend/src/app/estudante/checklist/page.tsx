'use client';

import React from 'react';
import Link from 'next/link';
import { Lock } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import DocumentChecklist from '@/components/student/DocumentChecklist';

export default function StudentChecklistPage() {
  const { student, solicitacoes } = useApp();
  const abertasCount = solicitacoes.filter(
    (s) => s.alunoId === student.id && s.podeEnviar
  ).length;

  return (
    <div className="space-y-6 pb-12 animate-fadeIn">
      {/* Card Banner Padrão */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white">
            {student.tipoVinculo === 'ESTAGIARIO'
              ? 'Documentos do Estagiário'
              : 'Documentos do Aprendiz'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Envios de novos arquivos ou substituições dependem de solicitação com prazo da coordenação.
          </p>
        </div>

        <Link
          href="/estudante/enviar"
          className="bg-[#085078] hover:bg-[#063f60] text-white text-sm font-medium px-4 py-2.5 rounded-lg transition-colors shadow-sm"
        >
          {abertasCount > 0
            ? `Solicitações Abertas (${abertasCount})`
            : 'Solicitações e Envios'}
        </Link>
      </div>

      {abertasCount === 0 && (
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300 shadow-2xs">
          <Lock className="w-4 h-4 text-slate-400 shrink-0" />
          <span>
            Nenhuma solicitação aberta no momento. Envios avulsos permanecem bloqueados até que o coordenador crie uma solicitação com prazo ou abra um reenvio por recusa.
          </span>
        </div>
      )}

      {/* Checklist Completo de Documentos */}
      <DocumentChecklist />
    </div>
  );
}
