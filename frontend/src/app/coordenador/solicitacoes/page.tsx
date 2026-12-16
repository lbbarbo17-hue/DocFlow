'use client';

import React from 'react';
import Link from 'next/link';
import SolicitacoesPrazoManager from '@/domains/solicitacoes/ui/SolicitacoesPrazoManager';

export default function CoordenadorSolicitacoesPage() {
  return (
    <div className="space-y-6 animate-fadeIn">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white">
            Solicitações de Documentos & Prazos
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Controle ativo de entregas com prazo limite. Envios avulsos do estudante ficam bloqueados sem solicitação ativa.
          </p>
        </div>
        <Link
          href="/coordenador/dossies"
          className="bg-[#085078] hover:bg-[#063f60] text-white text-sm font-medium px-4 py-2.5 rounded-lg transition-colors shadow-sm"
        >
          Ver Dossiês
        </Link>
      </div>

      <SolicitacoesPrazoManager />
    </div>
  );
}
