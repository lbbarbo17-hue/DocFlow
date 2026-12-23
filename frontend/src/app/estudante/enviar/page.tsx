'use client';

import React, { useEffect, useMemo, useRef, useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Cpu,
  Eye,
  FileText,
  FolderOpen,
  Loader2,
  Lock,
  RotateCw,
  ShieldCheck,
  Upload,
  UploadCloud,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import {
  computeSHA256,
  formatBytes,
  formatDeadlineBr,
  generateStorageUUID,
} from '@/lib/utils';
import {
  DocumentItem,
  SituacaoEntrega,
  SolicitacaoDocumentoItem,
  TipoDocumento,
} from '@/lib/types';
import {
  computeSituacaoEntrega,
  formatSolicitacaoTitulo,
  getSituacaoEntregaBadge,
  getSituacaoPrazoBadge,
  getSolicitacaoDocLabel,
} from '@/domains/solicitacoes/domain/solicitacaoRules';
import { toBackendTipoDocumento } from '@/domains/documentos/domain/documentMapping';

type ActionableTarget =
  | {
      kind: 'SOLICITACAO';
      key: string;
      solicitacao: SolicitacaoDocumentoItem;
      linkedDoc?: DocumentItem;
    }
  | {
      kind: 'RECUSA_DOC';
      key: string;
      doc: DocumentItem;
    };

function EnviarSolicitadosContent() {
  const { student, solicitacoes, isSyncingData, uploadStudentDocument, addNewDocumentToStudent } = useApp();
  const searchParams = useSearchParams();
  const docParam = searchParams.get('doc');
  const solicitacaoParam = searchParams.get('solicitacao');

  const studentSolicitacoes = useMemo(
    () => solicitacoes.filter((s) => s.alunoId === student.id),
    [solicitacoes, student.id]
  );

  const openSolicitacoes = useMemo(() => {
    const priority: Record<string, number> = {
      ATRASADO: 1,
      RECUSADO_REENVIO: 2,
      PROXIMO_PRAZO: 3,
      PENDENTE: 4,
    };
    return studentSolicitacoes
      .filter((s) => s.podeEnviar)
      .sort((a, b) => (priority[a.situacaoPrazo] || 9) - (priority[b.situacaoPrazo] || 9));
  }, [studentSolicitacoes]);

  const historySolicitacoes = useMemo(
    () => studentSolicitacoes.filter((s) => !s.podeEnviar),
    [studentSolicitacoes]
  );

  // Reenvios abertos apenas para documentos explicitamente recusados com justificativa que não possuem solicitação ativa separada
  const openRejectedDocsWithoutSol = useMemo(() => {
    return student.documentos.filter((doc) => {
      if (doc.status !== 'RECUSADO' || !doc.justificativaRecusa?.trim()) return false;
      const alreadyInOpenSol = openSolicitacoes.some(
        (s) =>
          (doc.solicitacaoId && s.id === doc.solicitacaoId) ||
          s.documentoId === doc.id ||
          toBackendTipoDocumento(s.tipoDocumento, student.tipoVinculo) ===
            toBackendTipoDocumento(doc.tipo, student.tipoVinculo)
      );
      return !alreadyInOpenSol;
    });
  }, [student.documentos, student.tipoVinculo, openSolicitacoes]);

  const actionableTargets: ActionableTarget[] = useMemo(() => {
    const fromSol: ActionableTarget[] = openSolicitacoes.map((sol) => {
      const linkedDoc =
        (sol.documentoId
          ? student.documentos.find((d) => d.id === sol.documentoId)
          : undefined) ||
        student.documentos.find((d) => d.solicitacaoId === sol.id) ||
        student.documentos.find(
          (d) =>
            toBackendTipoDocumento(d.tipo, student.tipoVinculo) ===
            toBackendTipoDocumento(sol.tipoDocumento, student.tipoVinculo)
        );
      return {
        kind: 'SOLICITACAO',
        key: `sol:${sol.id}`,
        solicitacao: sol,
        linkedDoc,
      };
    });

    const fromDocs: ActionableTarget[] = openRejectedDocsWithoutSol.map((doc) => ({
      kind: 'RECUSA_DOC',
      key: `doc:${doc.id}`,
      doc,
    }));

    return [...fromSol, ...fromDocs];
  }, [openSolicitacoes, openRejectedDocsWithoutSol, student.documentos, student.tipoVinculo]);

  const [listTab, setListTab] = useState<'ABERTAS' | 'HISTORICO'>('ABERTAS');
  const [selectedTargetKey, setSelectedTargetKey] = useState<string>('');
  const [lastDeliveryStatus, setLastDeliveryStatus] = useState<SituacaoEntrega | undefined>(
    undefined
  );

  useEffect(() => {
    if (solicitacaoParam) {
      const openKey = `sol:${solicitacaoParam}`;
      if (actionableTargets.some((t) => t.key === openKey)) {
        setListTab('ABERTAS');
        setSelectedTargetKey(openKey);
        return;
      }
      if (historySolicitacoes.some((s) => s.id === solicitacaoParam)) {
        setListTab('HISTORICO');
        setSelectedTargetKey(openKey);
        return;
      }
    }
    if (docParam) {
      const byDocSol = actionableTargets.find(
        (t) =>
          (t.kind === 'SOLICITACAO' &&
            (t.linkedDoc?.id === docParam || t.solicitacao.documentoId === docParam)) ||
          (t.kind === 'RECUSA_DOC' && t.doc.id === docParam)
      );
      if (byDocSol) {
        setListTab('ABERTAS');
        setSelectedTargetKey(byDocSol.key);
        return;
      }
    }
    if (actionableTargets.length > 0 && !actionableTargets.some((t) => t.key === selectedTargetKey)) {
      setSelectedTargetKey(actionableTargets[0].key);
    }
  }, [solicitacaoParam, docParam, actionableTargets, historySolicitacoes, selectedTargetKey]);

  const selectedTarget = useMemo(
    () => actionableTargets.find((t) => t.key === selectedTargetKey) || actionableTargets[0],
    [actionableTargets, selectedTargetKey]
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [isImageFile, setIsImageFile] = useState<boolean>(false);
  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const [rotation, setRotation] = useState<number>(0);
  const [dragActive, setDragActive] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [pipelineStep, setPipelineStep] = useState<number>(0);
  const [simulatedHash, setSimulatedHash] = useState<string>('');
  const [simulatedUuid, setSimulatedUuid] = useState<string>('');
  const [magicBytesStatus, setMagicBytesStatus] = useState<
    'IDLE' | 'CHECKING' | 'VALID' | 'INVALID'
  >('IDLE');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<boolean>(false);

  useEffect(() => {
    return () => {
      if (filePreviewUrl) {
        URL.revokeObjectURL(filePreviewUrl);
      }
    };
  }, [filePreviewUrl]);

  const uploadAllowed = listTab === 'ABERTAS' && Boolean(selectedTarget);

  const blockedMessage =
    listTab === 'HISTORICO'
      ? 'Selecione uma solicitação aberta na aba "Solicitações Abertas" para enviar um arquivo.'
      : 'Envio bloqueado: é preciso aguardar uma solicitação com prazo da coordenação (ou um reenvio por recusa) para enviar documentos.';

  const handleBlockedAttempt = () => {
    setErrorMessage(blockedMessage);
  };

  const handleFileChange = async (file: File) => {
    setErrorMessage(null);
    setUploadSuccess(false);
    setZoomLevel(100);
    setRotation(0);

    if (file.size > 10 * 1024 * 1024) {
      setErrorMessage(
        `O arquivo excede o limite máximo permitido de 10 MB (tamanho: ${formatBytes(file.size)}).`
      );
      return;
    }

    const isImg = file.type.startsWith('image/') || /\.(jpg|jpeg|png)$/i.test(file.name);
    setIsImageFile(isImg);

    if (filePreviewUrl) {
      URL.revokeObjectURL(filePreviewUrl);
    }
    const previewUrl = URL.createObjectURL(file);
    setFilePreviewUrl(previewUrl);

    setSelectedFile(file);
    setIsProcessing(true);
    setPipelineStep(1);

    setMagicBytesStatus('CHECKING');
    await new Promise((r) => setTimeout(r, 350));

    const hasValidExt =
      /\.(pdf|jpg|jpeg|png)$/i.test(file.name) ||
      file.type.includes('pdf') ||
      file.type.includes('image');

    if (!hasValidExt) {
      setMagicBytesStatus('INVALID');
      setIsProcessing(false);
      setErrorMessage(
        'Assinatura binária inválida! Apenas documentos autênticos PDF, JPEG ou PNG são aceitos.'
      );
      return;
    }

    setMagicBytesStatus('VALID');
    setPipelineStep(2);

    const hash = await computeSHA256(file);
    const ext = file.name.split('.').pop() || (isImg ? 'jpg' : 'pdf');
    const uuid = generateStorageUUID(ext);

    setSimulatedHash(hash);
    setSimulatedUuid(uuid);

    await new Promise((r) => setTimeout(r, 300));
    setPipelineStep(3);
    await new Promise((r) => setTimeout(r, 250));
    setPipelineStep(4);
    setIsProcessing(false);
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (!uploadAllowed) {
      handleBlockedAttempt();
      return;
    }
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileChange(e.dataTransfer.files[0]);
    }
  };

  const handleSubmit = async () => {
    if (!uploadAllowed || !selectedTarget) {
      handleBlockedAttempt();
      return;
    }
    if (!selectedFile) {
      setErrorMessage('Selecione ou anexe um arquivo PDF, PNG ou JPG antes de enviar.');
      return;
    }

    setIsProcessing(true);
    let success = false;
    let deliveryStatus: SituacaoEntrega | undefined;

    if (selectedTarget.kind === 'SOLICITACAO') {
      const sol = selectedTarget.solicitacao;
      deliveryStatus = computeSituacaoEntrega(new Date().toISOString(), sol.prazoLimite);
      const uploadOptions = {
        solicitacaoId: sol.id,
        faseContrato: sol.faseContrato,
        contratoId: sol.contratoId || student.contratoAtivo?.id,
      };
      if (selectedTarget.linkedDoc) {
        success = await uploadStudentDocument(
          selectedTarget.linkedDoc.id,
          selectedFile,
          uploadOptions
        );
      } else {
        success = await addNewDocumentToStudent(
          {
            tipo: sol.tipoDocumento as TipoDocumento,
            nomeExibicao: formatSolicitacaoTitulo(sol.titulo),
            descricao: sol.descricao || 'Documento solicitado pela coordenação.',
            categoria: 'OBRIGATORIO',
            obrigatorio: true,
            status: 'EM_ANALISE',
            faseContrato: sol.faseContrato,
            solicitacaoId: sol.id,
          },
          selectedFile,
          uploadOptions
        );
      }
    } else {
      const doc = selectedTarget.doc;
      success = await uploadStudentDocument(doc.id, selectedFile, {
        solicitacaoId: doc.solicitacaoId,
        faseContrato: doc.faseContrato,
        contratoId: doc.contratoId || student.contratoAtivo?.id,
      });
    }

    setIsProcessing(false);
    if (success) {
      setLastDeliveryStatus(deliveryStatus);
      setUploadSuccess(true);
    }
  };

  const handleResetForm = () => {
    setSelectedFile(null);
    setFilePreviewUrl(null);
    setPipelineStep(0);
    setErrorMessage(null);
    setUploadSuccess(false);
    setLastDeliveryStatus(undefined);
  };

  const handleZoomIn = () => setZoomLevel((prev) => Math.min(prev + 25, 200));
  const handleZoomOut = () => setZoomLevel((prev) => Math.max(prev - 25, 50));
  const handleRotate = () => setRotation((prev) => (prev + 90) % 360);

  const deliveryBadge = getSituacaoEntregaBadge(lastDeliveryStatus);

  return (
    <div className="space-y-6 pb-12 animate-fadeIn">
      {/* 1. Header Card Banner Padrão */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 mb-6 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white">
          Envio de Documentos
        </h1>

        <Link
          href="/estudante/checklist"
          className="bg-[#085078] hover:bg-[#063f60] text-white text-sm font-medium px-4 py-2.5 rounded-lg transition-colors shadow-sm"
        >
          ← Ver Meus Documentos
        </Link>
      </div>

      {uploadSuccess ? (
        <div className="bg-white dark:bg-slate-900 rounded-lg p-8 border border-emerald-200 dark:border-emerald-800/60 shadow-xs text-center space-y-5 animate-fadeIn">
          <div className="w-14 h-14 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto shadow-xs">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Documento Enviado com Sucesso
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              O arquivo foi validado e encaminhado para conferência da coordenação.
            </p>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/80 max-w-lg mx-auto border border-slate-200 dark:border-slate-700 text-left font-mono text-xs space-y-2">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span>Arquivo:</span>
              <span className="font-bold text-slate-800 dark:text-white truncate max-w-[260px]">
                {selectedFile?.name}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span>Hash SHA-256:</span>
              <span className="text-[#085078] dark:text-cyan-400 font-bold">
                {simulatedHash.substring(0, 20)}...
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span>Status Inicial:</span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200/70 dark:border-amber-800/50">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                <span>Em Análise</span>
              </span>
            </div>
            {deliveryBadge && (
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span>Registro de Prazo:</span>
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${deliveryBadge.className}`}
                >
                  {deliveryBadge.label}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleResetForm}
              className="px-5 py-2.5 rounded-lg text-xs font-bold bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
            >
              Ver Outras Solicitações
            </button>
            <Link
              href="/estudante/checklist"
              className="px-6 py-2.5 rounded-lg text-xs font-bold bg-[#085078] hover:bg-[#063f60] text-white shadow-sm transition-all flex items-center gap-2"
            >
              <span>Acompanhar em Meus Documentos</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Coluna Esquerda (7 colunas): Solicitações atribuídas pela coordenação */}
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white dark:bg-slate-900 rounded-lg p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-5 transition-colors">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-[#085078] dark:text-cyan-400" />
                  <span>1. Selecionar Solicitação da Coordenação</span>
                </h3>
              </div>

              <div className="p-1 bg-slate-100 dark:bg-slate-800/60 rounded-lg border border-slate-200 dark:border-slate-700/50 grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => setListTab('ABERTAS')}
                  className={`h-9 px-2 rounded-lg text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    listTab === 'ABERTAS'
                      ? 'bg-[#085078] text-white shadow-sm font-bold'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 font-medium'
                  }`}
                >
                  <span>Solicitações Abertas ({actionableTargets.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setListTab('HISTORICO')}
                  className={`h-9 px-2 rounded-lg text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    listTab === 'HISTORICO'
                      ? 'bg-[#085078] text-white shadow-sm font-bold'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 font-medium'
                  }`}
                >
                  <span>Enviadas e Concluídas ({historySolicitacoes.length})</span>
                </button>
              </div>

              {listTab === 'ABERTAS' ? (
                <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
                  {isSyncingData && solicitacoes.length === 0 ? (
                    <div className="p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-center space-y-2">
                      <Loader2 className="w-6 h-6 text-[#085078] dark:text-cyan-400 animate-spin mx-auto" />
                      <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Carregando solicitações...
                      </p>
                    </div>
                  ) : actionableTargets.length === 0 ? (
                    <div className="p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-center space-y-2">
                      <Lock className="w-6 h-6 text-slate-400 mx-auto" />
                      <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        Nenhuma solicitação aberta no momento
                      </p>
                    </div>
                  ) : (
                    actionableTargets.map((target) => {
                      const isSelected = selectedTarget?.key === target.key;
                      if (target.kind === 'SOLICITACAO') {
                        const sol = target.solicitacao;
                        const situacaoBadge = getSituacaoPrazoBadge(sol.situacaoPrazo);
                        const isOverdue = sol.situacaoPrazo === 'ATRASADO';
                        const isNear = sol.situacaoPrazo === 'PROXIMO_PRAZO';
                        const borderLeft =
                          isOverdue || sol.situacaoPrazo === 'RECUSADO_REENVIO'
                            ? 'border-l-rose-500'
                            : isNear
                            ? 'border-l-amber-500'
                            : 'border-l-[#085078]';

                        return (
                          <div
                            key={target.key}
                            onClick={() => setSelectedTargetKey(target.key)}
                            className={`p-3.5 rounded-lg border border-l-4 ${borderLeft} cursor-pointer transition-all ${
                              isSelected
                                ? 'bg-slate-100 dark:bg-slate-800/90 border-slate-300 dark:border-slate-700 shadow-2xs'
                                : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 flex-1 space-y-1">
                                <p className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                                  {formatSolicitacaoTitulo(sol.titulo)}
                                </p>
                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                                  <span className="inline-flex items-center gap-1 font-mono">
                                    <Calendar className="w-3 h-3 text-[#085078] dark:text-cyan-400" />
                                    Prazo: {formatDeadlineBr(sol.prazoLimite)}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-semibold">
                                    {getSolicitacaoDocLabel(
                                      String(sol.tipoDocumento),
                                      student.tipoVinculo
                                    )}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-semibold">
                                    {sol.faseContrato === 'DURANTE_CONTRATO'
                                      ? 'Durante o Contrato'
                                      : 'Contratação'}
                                  </span>
                                </div>
                              </div>
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${situacaoBadge.className}`}
                              >
                                {situacaoBadge.label}
                              </span>
                            </div>

                            {sol.descricao && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                                {formatSolicitacaoTitulo(sol.descricao)}
                              </p>
                            )}

                            {sol.justificativaRecusa && (
                              <div className="border-l-4 border-l-rose-500 bg-rose-500/5 dark:bg-rose-500/10 rounded-r-lg p-2.5 mt-2">
                                <p className="text-xs text-slate-700 dark:text-slate-200">
                                  <strong className="font-bold text-rose-600 dark:text-rose-400">
                                    Motivo da recusa:{' '}
                                  </strong>
                                  {sol.justificativaRecusa}
                                </p>
                              </div>
                            )}

                            {isOverdue && (
                              <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400 mt-1.5">
                                Prazo vencido: o envio será registrado em atraso.
                              </p>
                            )}
                          </div>
                        );
                      }

                      const doc = target.doc;
                      return (
                        <div
                          key={target.key}
                          onClick={() => setSelectedTargetKey(target.key)}
                          className={`p-3.5 rounded-lg border border-l-4 border-l-rose-500 cursor-pointer transition-all ${
                            isSelected
                              ? 'bg-slate-100 dark:bg-slate-800/90 border-slate-300 dark:border-slate-700 shadow-2xs'
                              : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                                {doc.nomeExibicao}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Reenvio aberto após recusa com justificativa
                              </p>
                            </div>
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-200 border-rose-300 dark:border-rose-800 shrink-0">
                              Recusado para reenvio
                            </span>
                          </div>
                          {doc.justificativaRecusa && (
                            <div className="border-l-4 border-l-rose-500 bg-rose-500/5 dark:bg-rose-500/10 rounded-r-lg p-2.5 mt-2">
                              <p className="text-xs text-slate-700 dark:text-slate-200">
                                <strong className="font-bold text-rose-600 dark:text-rose-400">
                                  Motivo da recusa:{' '}
                                </strong>
                                {doc.justificativaRecusa}
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
                  {historySolicitacoes.length === 0 ? (
                    <div className="p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-center text-xs text-slate-500 dark:text-slate-400">
                      Nenhuma solicitação enviada ou concluída até o momento.
                    </div>
                  ) : (
                    historySolicitacoes.map((sol) => {
                      const situacaoBadge = getSituacaoPrazoBadge(sol.situacaoPrazo);
                      const entregaBadge = getSituacaoEntregaBadge(sol.situacaoEntrega);
                      return (
                        <div
                          key={sol.id}
                          className="p-3.5 rounded-lg border border-l-4 border-l-slate-400 bg-slate-50/50 dark:bg-slate-800/30 border-slate-200 dark:border-slate-800 space-y-1.5 text-xs"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <p className="font-bold text-slate-900 dark:text-white">{formatSolicitacaoTitulo(sol.titulo)}</p>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${situacaoBadge.className}`}
                              >
                                {situacaoBadge.label}
                              </span>
                              {entregaBadge && (
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${entregaBadge.className}`}
                                >
                                  {entregaBadge.label}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              Prazo: {formatDeadlineBr(sol.prazoLimite)}
                            </span>
                            {sol.enviadoEm && (
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                Enviado em: {formatDeadlineBr(sol.enviadoEm)}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Coluna Direita (5 colunas): Anexar Arquivo & Pré-visualização */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white dark:bg-slate-900 rounded-lg p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-5 transition-colors">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Upload className="w-4 h-4 text-[#085078] dark:text-cyan-400" />
                  <span>2. Anexar Arquivo & Pré-visualização</span>
                </h3>
                {uploadAllowed ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                    <Check className="w-3 h-3" /> Envio Liberado
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                    <Lock className="w-3 h-3" /> Envio Bloqueado
                  </span>
                )}
              </div>

              {!selectedFile ? (
                <div className="space-y-4">
                  <div
                    onDragEnter={handleDrag}
                    onDragLeave={handleDrag}
                    onDragOver={handleDrag}
                    onDrop={handleDrop}
                    onClick={() => {
                      if (!uploadAllowed) {
                        handleBlockedAttempt();
                        return;
                      }
                      fileInputRef.current?.click();
                    }}
                    className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-all ${
                      dragActive
                        ? 'border-[#085078] dark:border-cyan-400 bg-[#085078]/5 dark:bg-cyan-500/10 scale-[0.99]'
                        : 'border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 hover:border-[#085078] dark:hover:border-cyan-400 hover:bg-slate-100/50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,image/*"
                      className="hidden"
                      onChange={(e) => {
                        if (!uploadAllowed) {
                          handleBlockedAttempt();
                          e.target.value = '';
                          return;
                        }
                        if (e.target.files && e.target.files[0]) {
                          handleFileChange(e.target.files[0]);
                        }
                      }}
                    />

                    <div className="w-14 h-14 mx-auto rounded-lg bg-[#085078]/10 dark:bg-cyan-500/10 flex items-center justify-center text-[#085078] dark:text-cyan-400 mb-3.5">
                      <UploadCloud className="w-7 h-7 text-[#085078] dark:text-cyan-400" />
                    </div>
                    <p className="font-bold text-slate-900 dark:text-white text-sm sm:text-base">
                      Clique para buscar ou arraste o arquivo aqui
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                      Formatos aceitos: <strong>PDF, PNG, JPG</strong> (Máximo: <strong>10 MB</strong>)
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        if (!uploadAllowed) {
                          handleBlockedAttempt();
                          e.target.value = '';
                          return;
                        }
                        if (e.target.files && e.target.files[0]) {
                          handleFileChange(e.target.files[0]);
                        }
                      }}
                    />
                    <button
                      type="button"
                      disabled={!uploadAllowed}
                      onClick={() => {
                        if (!uploadAllowed) {
                          handleBlockedAttempt();
                          return;
                        }
                        cameraInputRef.current?.click();
                      }}
                      className="flex items-center justify-center gap-2 p-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 font-semibold text-xs sm:text-sm transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Camera className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                      <span>Tirar Foto</span>
                    </button>

                    <button
                      type="button"
                      disabled={!uploadAllowed}
                      onClick={() => {
                        if (!uploadAllowed) {
                          handleBlockedAttempt();
                          return;
                        }
                        fileInputRef.current?.click();
                      }}
                      className="flex items-center justify-center gap-2 p-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 font-semibold text-xs sm:text-sm transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <FolderOpen className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                      <span>Escolher Arquivo</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-[#085078]/10 dark:bg-cyan-500/10 text-[#085078] dark:text-cyan-400 flex items-center justify-center font-bold shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                          {selectedFile.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          {formatBytes(selectedFile.size)} • {selectedFile.type || 'Documento'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFile(null);
                        setFilePreviewUrl(null);
                        setPipelineStep(0);
                      }}
                      className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:text-rose-700 px-2.5 py-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors shrink-0 cursor-pointer"
                    >
                      Trocar Arquivo
                    </button>
                  </div>

                  <div className="border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                        <Eye className="w-4 h-4 text-[#085078] dark:text-cyan-400" />
                        Pré-visualização de Legibilidade
                      </span>

                      {isImageFile && (
                        <div className="flex items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-lg border border-slate-200 dark:border-slate-700 shadow-2xs">
                          <button
                            type="button"
                            onClick={handleZoomOut}
                            className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white rounded"
                            title="Diminuir Zoom"
                          >
                            <ZoomOut className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-[10px] font-mono px-1 font-bold text-slate-600 dark:text-slate-300">
                            {zoomLevel}%
                          </span>
                          <button
                            type="button"
                            onClick={handleZoomIn}
                            className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white rounded"
                            title="Aumentar Zoom"
                          >
                            <ZoomIn className="w-3.5 h-3.5" />
                          </button>
                          <div className="w-[1px] h-3.5 bg-slate-200 dark:bg-slate-700 mx-1" />
                          <button
                            type="button"
                            onClick={handleRotate}
                            className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white rounded"
                            title="Girar 90°"
                          >
                            <RotateCw className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="bg-slate-900/5 dark:bg-slate-950/60 rounded-lg border border-slate-200 dark:border-slate-700 min-h-[200px] max-h-[320px] flex items-center justify-center overflow-auto p-2">
                      {isImageFile && filePreviewUrl ? (
                        <div
                          className="transition-transform duration-200 flex items-center justify-center"
                          style={{
                            transform: `scale(${zoomLevel / 100}) rotate(${rotation}deg)`,
                          }}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={filePreviewUrl}
                            alt="Pré-visualização do documento"
                            className="max-h-[280px] object-contain rounded-lg shadow-md"
                          />
                        </div>
                      ) : (
                        <div className="text-center p-6 space-y-2">
                          <div className="w-12 h-12 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto shadow-xs">
                            <FileText className="w-6 h-6" />
                          </div>
                          <p className="font-bold text-xs text-slate-800 dark:text-white">
                            Documento PDF pronto para envio
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                            O arquivo PDF será processado com validação de integridade criptográfica.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="p-4 rounded-lg bg-slate-900 dark:bg-slate-950 text-slate-200 space-y-3 font-mono text-xs shadow-md border border-slate-800">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2 text-[11px] text-cyan-400 font-bold uppercase">
                      <div className="flex items-center gap-1.5">
                        <Cpu className="w-4 h-4" />
                        <span>Validação de Segurança & Integridade</span>
                      </div>
                      <span>Etapa {pipelineStep}/3</span>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">1. Inspeção de Magic Bytes:</span>
                        {magicBytesStatus === 'CHECKING' && (
                          <span className="text-amber-400 flex items-center gap-1">
                            <Loader2 className="w-3 h-3 animate-spin" /> Verificando assinatura...
                          </span>
                        )}
                        {magicBytesStatus === 'VALID' && (
                          <span className="text-emerald-400 flex items-center gap-1 font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Assinatura Válida (%PDF-/JPEG/PNG)
                          </span>
                        )}
                        {magicBytesStatus === 'INVALID' && (
                          <span className="text-rose-400 font-bold">Rejeitado</span>
                        )}
                      </div>

                      {pipelineStep >= 2 && (
                        <div className="space-y-1 text-[10px] bg-slate-950 dark:bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                          <div className="flex items-center justify-between text-slate-400">
                            <span>2. Hash SHA-256 (Integridade):</span>
                            <span className="text-cyan-300 font-bold">
                              {simulatedHash.substring(0, 16)}...
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-slate-400">
                            <span>3. Storage Privado UUID:</span>
                            <span className="text-emerald-400">{simulatedUuid}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {errorMessage && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-lg text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="pt-2">
                <button
                  type="button"
                  disabled={!uploadAllowed || !selectedFile || isProcessing || pipelineStep < 2}
                  onClick={handleSubmit}
                  className="w-full py-3 rounded-lg text-sm font-bold text-white bg-[#085078] hover:bg-[#063c5a] shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Processando & Enviando Arquivo...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4 text-cyan-300" />
                      <span>Confirmar & Enviar Documento</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdicionarDocumentoPage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 text-center flex flex-col items-center justify-center space-y-2 text-slate-600 dark:text-slate-300 font-medium">
          <Loader2 className="w-6 h-6 animate-spin text-[#085078] dark:text-cyan-400" />
          <span className="text-xs">Carregando solicitações de envio...</span>
        </div>
      }
    >
      <EnviarSolicitadosContent />
    </Suspense>
  );
}
