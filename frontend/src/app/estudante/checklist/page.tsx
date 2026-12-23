'use client';

import React from 'react';
import Link from 'next/link';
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
        <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white">
          {student.tipoVinculo === 'ESTAGIARIO'
            ? 'Documentos do Estagiário'
            : 'Documentos do Aprendiz'}
        </h1>

        <Link
          href="/estudante/enviar"
          className="bg-[#085078] hover:bg-[#063f60] text-white text-sm font-medium px-4 py-2.5 rounded-lg transition-colors shadow-sm"
        >
          {abertasCount > 0
            ? `Solicitações Abertas (${abertasCount})`
            : 'Solicitações e Envios'}
        </Link>
      </div>

      {/* Checklist Completo de Documentos */}
      <DocumentChecklist />
    </div>
  );
}
