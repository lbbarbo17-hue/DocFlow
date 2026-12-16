'use client';

import React, { useState } from 'react';
import { useApp } from '@/context/AppContext';
import StudentHeader from '@/components/student/StudentHeader';
import StudentHealthCard from '@/components/student/StudentHealthCard';
import StudentSolicitacoesPanel from '@/components/student/StudentSolicitacoesPanel';
import ExpirationAlert from '@/components/student/ExpirationAlert';
import UploadModal from '@/components/student/UploadModal';
import CicloAssinaturasPanel from '@/domains/assinaturas/ui/CicloAssinaturasPanel';
import ObservacoesOcorrenciasPanel from '@/domains/acompanhamento/ui/ObservacoesOcorrenciasPanel';
import { toBackendTipoDocumento } from '@/domains/documentos/domain/documentMapping';
import { DocumentItem, SolicitacaoDocumentoItem, TipoDocumento } from '@/lib/types';

export default function EstudantePage() {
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
        nomeExibicao: sol.titulo,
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
    <div className="space-y-6 pb-12">
      {/* 1. Header do Perfil Limpo */}
      <StudentHeader />

      {/* 2. Solicitações Atribuídas pela Coordenação (com prazos e status) */}
      <StudentSolicitacoesPanel onSelectSolicitacao={handleOpenSolicitacaoUpload} />

      {/* 3. Grid Lado a Lado: Status da Documentação + Central de Avisos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <StudentHealthCard
          onUploadClick={(doc) => {
            setActiveSolicitacao(null);
            setActiveUploadDoc(doc);
          }}
        />

        <ExpirationAlert
          documents={student?.documentos || []}
          onUploadClick={(doc) => {
            setActiveSolicitacao(null);
            setActiveUploadDoc(doc);
          }}
        />
      </div>

      {/* 4. Assinaturas Digitais por Módulo/Semestre & Observações do Vínculo */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <CicloAssinaturasPanel
          studentId={student.id}
          contratoId={student.contratoAtivo?.id}
          mode="STUDENT"
        />
        <ObservacoesOcorrenciasPanel
          studentId={student.id}
          contratoId={student.contratoAtivo?.id}
          canCreate={false}
        />
      </div>

      {/* Modal de Upload Rápido */}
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
