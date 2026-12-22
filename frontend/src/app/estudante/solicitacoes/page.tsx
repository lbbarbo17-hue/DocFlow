'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useApp } from '@/context/AppContext';
import StudentSolicitacoesPanel from '@/components/student/StudentSolicitacoesPanel';
import UploadModal from '@/components/student/UploadModal';
import { toBackendTipoDocumento } from '@/domains/documentos/domain/documentMapping';
import { formatSolicitacaoTitulo } from '@/domains/solicitacoes/domain/solicitacaoRules';
import { DocumentItem, SolicitacaoDocumentoItem, TipoDocumento } from '@/lib/types';

export default function StudentSolicitacoesPage() {
  const { student } = useApp();
  const [activeUploadDoc, setActiveUploadDoc] = useState<DocumentItem | null>(null);
  const [activeSolicitacao, setActiveSolicitacao] = useState<SolicitacaoDocumentoItem | null>(null);

  const handleOpenSolicitacaoUpload = (sol: SolicitacaoDocumentoItem) => {
    const matchedDoc =
      (sol.documentoId ? student.documentos.find((d) => d.id === sol.documentoId) : undefined) ||
      student.documentos.find((d) => d.solicitacaoId === sol.id) ||
      student.documentos.find(
        (d) =>
          toBackendTipoDocumento(d.tipo, student.tipoVinculo) ===
          toBackendTipoDocumento(sol.tipoDocumento, student.tipoVinculo)
      ) || {
        id: `sol-doc-${sol.id}`,
        tipo: sol.tipoDocumento as TipoDocumento,
        nomeExibicao: formatSolicitacaoTitulo(sol.titulo),
        descricao: sol.descricao || 'Documento solicitado pela coordenação.',
        obrigatorio: true,
        status: sol.status === 'RECUSADO' ? 'RECUSADO' : 'PENDENTE',
        faseContrato: sol.faseContrato,
        solicitacaoId: sol.id,
        contratoId: sol.contratoId,
        justificativaRecusa: sol.justificativaRecusa,
      };
    setActiveSolicitacao(sol);
    setActiveUploadDoc(matchedDoc);
  };

  return (
    <div className="space-y-6 pb-12 animate-fadeIn">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white">
            Solicitações da Coordenação
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Acompanhe seus prazos, justificativas de recusa e responda às demandas atribuídas.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/estudante/checklist"
            className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium px-4 py-2.5 rounded-lg transition-colors"
          >
            Ver Documentos
          </Link>
          <Link
            href="/estudante/enviar"
            className="bg-[#085078] hover:bg-[#063f60] text-white text-sm font-medium px-4 py-2.5 rounded-lg transition-colors shadow-sm"
          >
            Enviar Solicitados
          </Link>
        </div>
      </div>

      <StudentSolicitacoesPanel onSelectSolicitacao={handleOpenSolicitacaoUpload} />

      {activeUploadDoc && (
        <UploadModal
          document={activeUploadDoc}
          solicitacao={activeSolicitacao}
          onClose={() => {
            setActiveUploadDoc(null);
            setActiveSolicitacao(null);
          }}
        />
      )}
    </div>
  );
}
