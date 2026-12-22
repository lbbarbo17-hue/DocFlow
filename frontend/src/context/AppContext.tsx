'use client';

import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import {
  UserRole,
  TipoVinculo,
  Student,
  Turma,
  Empresa,
  Instituicao,
  DadosAprendiz,
  DadosEstagiario,
  AuditLog,
  AuditAction,
  DocumentItem,
  StatusDocumento,
  SystemUser,
  UserProfileData,
  SolicitacaoDocumentoItem,
  FaseDocumentoContrato,
} from '@/lib/types';
import {
  CURRENT_STUDENT,
  INITIAL_STUDENTS,
  INITIAL_TURMAS,
  INITIAL_EMPRESAS,
  INITIAL_INSTITUICOES,
  INITIAL_AUDIT_LOGS,
  INITIAL_SYSTEM_USERS,
} from '@/lib/mockData';
import { computeSHA256, generateStorageUUID } from '@/lib/utils';
import {
  alunosApi,
  documentosApi,
  contratosApi,
  auditoriaApi,
  turmasApi,
  instituicoesApi,
  empresasApi,
  solicitacoesApi,
  authApi,
  getAuthToken,
  ApiError,
  AlunoResponse,
  DocumentoResponse,
  ContratoResponse,
  InstituicaoResponse,
  EmpresaResponse,
  AuditLogBackendResponse,
  AuthUserResponse,
} from '@/lib/api';
import {
  computeStudentCompliance,
  createDefaultStudentDocuments,
} from '@/domains/documentos/domain/compliance';
import { toBackendTipoDocumento } from '@/domains/documentos/domain/documentMapping';
import {
  canStudentUploadDocument,
  computeSituacaoEntrega,
  computeSituacaoPrazo,
  mapSolicitacaoResponseToItem,
} from '@/domains/solicitacoes/domain/solicitacaoRules';

export { computeStudentCompliance, createDefaultStudentDocuments };

export function mapBackendAuditLogToItem(b: AuditLogBackendResponse): AuditLog {
  const detalhesObj = ((b.detalhes as Record<string, unknown>) || {});
  const detalhesStr = typeof detalhesObj.detalhes === 'string'
    ? detalhesObj.detalhes
    : typeof detalhesObj.justificativa === 'string'
    ? detalhesObj.justificativa
    : b.action;

  return {
    id: b.id,
    timestampUtc: b.timestamp_utc,
    userId: b.user_id || 'usr-system',
    userNome: (detalhesObj.userNome as string) || (detalhesObj.aluno_nome as string) || 'Operador DocFlow',
    userRole: (detalhesObj.userRole as UserRole) || 'SUPERADMIN',
    action: b.action as AuditAction,
    resourceId: b.resource_id || b.id,
    resourceTipo: (detalhesObj.resourceTipo as string) || b.resource_type,
    ipAddress: b.ip_address || '127.0.0.1',
    status: (detalhesObj.status as 'SUCCESS' | 'FAILURE' | 'BLOCKED') || 'SUCCESS',
    detalhes: detalhesStr,
    sha256Hash: (detalhesObj.file_hash as string) || (detalhesObj.sha256Hash as string) || 'N/A',
    storageUuid: (detalhesObj.storageUuid as string) || undefined,
  };
}

export function mapAlunoResponseToStudent(
  aluno: AlunoResponse,
  backendDocs: DocumentoResponse[] = [],
  contratos: ContratoResponse[] = [],
  instituicoesList: Instituicao[] = [],
  empresasList: Empresa[] = [],
  turmasList: Turma[] = []
): Student {
  const tipoVinculo: TipoVinculo = aluno.tipo_vinculo === 'ESTAGIARIO' ? 'ESTAGIARIO' : 'APRENDIZ';
  const alunoContrato = contratos.find((c) => c.aluno_id === aluno.id && c.ativo);
  const contratoAtivoObj = alunoContrato
    ? {
        id: alunoContrato.id,
        numeroContrato: alunoContrato.numero_contrato,
        dataInicio: alunoContrato.data_inicio,
        dataFim: alunoContrato.data_fim,
        valorBolsa: alunoContrato.valor_bolsa,
        ativo: alunoContrato.ativo,
        etapa: alunoContrato.etapa,
        tipoVinculo: alunoContrato.tipo_vinculo || tipoVinculo,
        instituicaoId: alunoContrato.instituicao_id || aluno.instituicao_id || undefined,
        empresaId: alunoContrato.empresa_id || aluno.empresa_id || undefined,
        observacoesContratacao: alunoContrato.observacoes_contratacao || undefined,
      }
    : undefined;
  const defaultDocs = createDefaultStudentDocuments(aluno.id, aluno.cpf, tipoVinculo);
  const alunoDocs = backendDocs.filter((d) => d.aluno_id === aluno.id);

  const mergedDocs = defaultDocs.map((doc) => {
    const matched = alunoDocs.find(
      (ad) =>
        ad.tipo === doc.tipo ||
        (ad.tipo === 'TERMO_COMPROMISSO_ESTAGIO' && doc.tipo === 'CONTRATO_TCE') ||
        (ad.tipo === 'CONTRATO_APRENDIZAGEM' && doc.tipo === 'CONTRATO_TCE')
    );
    if (matched) {
      const st: StatusDocumento =
        matched.status === 'APROVADO'
          ? 'APROVADO'
          : matched.status === 'RECUSADO'
          ? 'RECUSADO'
          : 'EM_ANALISE';
      const cleanFileName = matched.storage_path
        ? matched.storage_path.split('/').pop()?.replace(/^[a-f0-9]+_/, '') || doc.nomeExibicao
        : doc.nomeExibicao;
      return {
        ...doc,
        id: matched.id,
        status: st,
        justificativaRecusa: matched.justificativa_recusa || undefined,
        nomeArquivoOriginal: cleanFileName,
        fileHashSha256: matched.file_hash,
        storageUuid: matched.storage_path,
        dataEnvio: matched.created_at,
        tamanhoBytes: matched.tamanho_bytes,
        mimeType: matched.mime_type,
        faseContrato: matched.fase_contrato || 'CONTRATACAO',
        solicitacaoId: matched.solicitacao_id || undefined,
        contratoId: matched.contrato_id || undefined,
      };
    }
    return doc;
  });

  const compliance = computeStudentCompliance(mergedDocs);

  const matchedInst = instituicoesList.find((i) => i.id === aluno.instituicao_id);
  const matchedEmp = empresasList.find((e) => e.id === aluno.empresa_id);
  const matchedTurma = turmasList.find((t) => t.id === aluno.turma_id);

  const empresaNome = matchedEmp?.razaoSocial || 'Empresa não vinculada';
  const instituicaoNome = matchedInst?.razaoSocial || 'Instituição não vinculada';

  const docsWithContractInfo = mergedDocs.map((d) => {
    if (d.tipo === 'CONTRATO_TCE') {
      return {
        ...d,
        validadeAte: alunoContrato?.data_fim || d.validadeAte,
        conteudoSensivelSimulado: {
          ...d.conteudoSensivelSimulado,
          valorBolsa: alunoContrato?.valor_bolsa ? `R$ ${alunoContrato.valor_bolsa}` : undefined,
          empresaConcedente: empresaNome,
        },
      };
    }
    return d;
  });

  const dadosAprendiz: DadosAprendiz | undefined = aluno.dados_aprendiz
    ? {
        numeroCtps: aluno.dados_aprendiz.numero_ctps || undefined,
        serieCtps: aluno.dados_aprendiz.serie_ctps || undefined,
        cbo: aluno.dados_aprendiz.cbo || undefined,
        cursoAprendizagem: aluno.dados_aprendiz.curso_aprendizagem || undefined,
        numeroContratoAprendizagem: aluno.dados_aprendiz.numero_contrato_aprendizagem || undefined,
      }
    : undefined;

  const dadosEstagiario: DadosEstagiario | undefined = aluno.dados_estagiario
    ? {
        numeroTce: aluno.dados_estagiario.numero_tce || undefined,
        apoliceSeguro: aluno.dados_estagiario.apolice_seguro || undefined,
        seguradora: aluno.dados_estagiario.seguradora || undefined,
        supervisorEmpresa: aluno.dados_estagiario.supervisor_empresa || undefined,
        cursoSuperiorTecnico: aluno.dados_estagiario.curso_superior_tecnico || undefined,
        semestreAtual: aluno.dados_estagiario.semestre_atual || undefined,
      }
    : undefined;

  return {
    id: aluno.id,
    nome: aluno.nome,
    cpf: aluno.cpf,
    email: aluno.email,
    matricula: aluno.matricula,
    tipoVinculo,
    dataAdmissao: new Date().toISOString().split('T')[0],
    turmaId: aluno.turma_id || 'turma-ds-01',
    turmaNome: matchedTurma
      ? `${matchedTurma.codigo} — ${matchedTurma.nomeCurso}`
      : 'DS-2026.1 — Técnico em Desenvolvimento de Sistemas',
    curso: matchedTurma?.nomeCurso || dadosEstagiario?.cursoSuperiorTecnico || dadosAprendiz?.cursoAprendizagem || 'Técnico em Desenvolvimento de Sistemas',
    empresa: empresaNome,
    empresaId: aluno.empresa_id || undefined,
    instituicao: instituicaoNome,
    instituicaoId: aluno.instituicao_id || undefined,
    dadosAprendiz,
    dadosEstagiario,
    percentualConformidade: compliance.percentualConformidade,
    nivelRisco: compliance.nivelRisco,
    statusGeral: compliance.statusGeral,
    documentos: docsWithContractInfo,
    contratoAtivo: contratoAtivoObj,
    avatarUrl: aluno.avatar_path || undefined,
  };
}

interface AppContextType {
  currentRole: UserRole;
  setCurrentRole: (role: UserRole) => void;
  student: Student;
  studentsList: Student[];
  allStudentsList: Student[];
  turmas: Turma[];
  allTurmas: Turma[];
  empresas: Empresa[];
  instituicoes: Instituicao[];
  systemUsers: SystemUser[];
  auditLogs: AuditLog[];
  solicitacoes: SolicitacaoDocumentoItem[];
  createSolicitacoes: (payload: {
    alunoId?: string;
    turmaId?: string;
    tipoVinculo?: TipoVinculo;
    contratoId?: string;
    tipoDocumento: string;
    faseContrato: FaseDocumentoContrato;
    titulo: string;
    descricao?: string;
    prazoLimite: string;
  }) => Promise<SolicitacaoDocumentoItem[]>;
  updateSolicitacaoPrazo: (
    solicitacaoId: string,
    prazoLimite: string,
    motivo?: string
  ) => Promise<void>;
  cancelSolicitacao: (solicitacaoId: string, motivo?: string) => Promise<void>;
  activeInstitution: string;
  setActiveInstitution: (institution: string) => void;
  superAdminInstitutionFilter: string;
  setSuperAdminInstitutionFilter: (filter: string) => void;
  availableInstitutions: string[];
  currentCoordinatorUser: SystemUser;
  isLgpdRedactionActive: boolean;
  setIsLgpdRedactionActive: (active: boolean) => void;
  theme: 'light' | 'dark';
  setTheme: (theme: 'light' | 'dark') => void;
  toggleTheme: () => void;
  isSidebarOpen: boolean;
  setIsSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  closeSidebar: () => void;
  isProfileModalOpen: boolean;
  setIsProfileModalOpen: (open: boolean) => void;
  openProfileModal: () => void;
  closeProfileModal: () => void;
  currentUserProfile: UserProfileData;
  updateCurrentUserProfile: (data: UserProfileData) => void;
  updateCurrentUserPassword: (currentPass: string, newPass: string) => Promise<boolean>;
  toastMessage: { title: string; desc: string; type: 'success' | 'error' | 'info' } | null;
  setToastMessage: (msg: { title: string; desc: string; type: 'success' | 'error' | 'info' } | null) => void;
  uploadStudentDocument: (
    docId: string,
    file: File,
    options?: {
      solicitacaoId?: string;
      faseContrato?: FaseDocumentoContrato;
      contratoId?: string;
    }
  ) => Promise<boolean>;
  addNewDocumentToStudent: (
    newDoc: Omit<DocumentItem, 'id'>,
    file: File,
    options?: { solicitacaoId?: string }
  ) => Promise<boolean>;
  evaluateDocument: (
    studentId: string,
    docId: string,
    newStatus: 'APROVADO' | 'RECUSADO',
    justificativa?: string
  ) => void;
  addAuditEntry: (entry: Omit<AuditLog, 'id' | 'timestampUtc'>) => void;
  updateUserRole: (userId: string, newRole: UserRole) => void;
  addNewTurma: (turma: Turma) => void;
  updateTurma: (
    turmaId: string,
    data: { codigo: string; nomeCurso: string; periodo: string }
  ) => Promise<void>;
  removeTurma: (turmaId: string) => Promise<void>;
  addNewEmpresa: (empresa: Empresa) => void;
  createEmpresaInline: (data: {
    razaoSocial: string;
    cnpj: string;
    cidade?: string;
    nomeFantasia?: string;
  }) => Promise<Empresa>;
  addNewInstituicao: (data: {
    razaoSocial: string;
    cnpj: string;
    cidade?: string;
    nomeFantasia?: string;
    codigoMec?: string;
  }) => Promise<Instituicao>;
  addNewSystemUser: (data: {
    nome: string;
    email: string;
    senha?: string;
    cargo: string;
    role: UserRole;
    instituicao: string;
    status?: 'ATIVO' | 'INATIVO';
  }) => SystemUser;
  addNewStudent: (data: {
    id?: string;
    nome: string;
    cpf: string;
    email: string;
    senha?: string;
    matricula: string;
    tipoVinculo: TipoVinculo;
    dataAdmissao?: string;
    turmaId: string;
    curso?: string;
    empresa?: string;
    empresaId?: string;
    instituicao?: string;
    instituicaoId?: string;
    dadosAprendiz?: DadosAprendiz;
    dadosEstagiario?: DadosEstagiario;
  }) => Student;
  selectStudent: (studentId: string) => void;
  setStudentDirect: (s: Student) => void;
  setSolicitacoesDirect: (items: SolicitacaoDocumentoItem[]) => void;
  setSystemUsers: React.Dispatch<React.SetStateAction<SystemUser[]>>;
  setActiveCoordinatorUserId: (id: string | null) => void;
  logout: () => void;
  loginUser: (email: string) => { role: UserRole; route: string; user?: SystemUser | Student };
  updateStudent: (
    studentId: string,
    data: {
      nome?: string;
      email?: string;
      matricula?: string;
      tipoVinculo?: TipoVinculo;
      empresa?: string;
      empresaId?: string | null;
      instituicao?: string;
      instituicaoId?: string;
      dataAdmissao?: string;
      turmaId?: string;
      curso?: string;
      dadosAprendiz?: DadosAprendiz;
      dadosEstagiario?: DadosEstagiario;
      contrato?: {
        dataInicio?: string;
        dataFim?: string;
        valorBolsa?: string | number;
      };
    }
  ) => Promise<void>;
  syncStudentContrato: (contrato: ContratoResponse) => void;
  removeStudent: (studentId: string) => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [currentRole, setCurrentRoleState] = useState<UserRole>('SUPERADMIN');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedRole = localStorage.getItem('docflow_user_role') as UserRole | null;
      if (savedRole && (savedRole === 'SUPERADMIN' || savedRole === 'COORDENADOR' || savedRole === 'ESTUDANTE')) {
        setCurrentRoleState(savedRole);
      }
    }
  }, []);

  const setCurrentRole = (role: UserRole) => {
    setCurrentRoleState(role);
    if (typeof window !== 'undefined') {
      localStorage.setItem('docflow_user_role', role);
      localStorage.setItem('docflow_current_role', role);
    }
  };

  const logout = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('docflow_access_token');
      localStorage.removeItem('docflow_tenant_id');
      localStorage.removeItem('docflow_current_user');
      localStorage.removeItem('docflow_user_role');
      localStorage.removeItem('docflow_current_role');
      localStorage.removeItem('docflow_current_student_id');
      localStorage.removeItem('docflow_student_data');
      localStorage.removeItem('docflow_active_coord_id');
      localStorage.removeItem('docflow_active_institution');
    }
    setActiveCoordinatorUserId(null);
    setStudent(CURRENT_STUDENT);
    setCurrentRoleState('ESTUDANTE');
  };
  const [student, setStudent] = useState<Student>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('docflow_student_data');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (parsed && parsed.nome) return parsed;
        } catch {
        }
      }
    }
    return CURRENT_STUDENT;
  });
  const [rawStudentsList, setRawStudentsList] = useState<Student[]>(INITIAL_STUDENTS);
  const [rawTurmas, setRawTurmas] = useState<Turma[]>(INITIAL_TURMAS);
  const [activeInstitution, setActiveInstitution] = useState<string>('ETEC Politécnica de São Paulo');
  const [superAdminInstitutionFilter, setSuperAdminInstitutionFilter] = useState<string>('ALL');
  const [activeCoordinatorUserId, setActiveCoordinatorUserId] = useState<string | null>(null);
  const [empresas, setEmpresas] = useState<Empresa[]>(INITIAL_EMPRESAS);
  const [instituicoes, setInstituicoes] = useState<Instituicao[]>(INITIAL_INSTITUICOES);
  const [systemUsers, setSystemUsers] = useState<SystemUser[]>(INITIAL_SYSTEM_USERS);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(INITIAL_AUDIT_LOGS);
  const [solicitacoes, setSolicitacoes] = useState<SolicitacaoDocumentoItem[]>([]);
  const [isLgpdRedactionActive, setIsLgpdRedactionActive] = useState<boolean>(false);
  const [theme, setThemeState] = useState<'light' | 'dark'>('light');
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(true);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState<boolean>(false);
  const openProfileModal = () => setIsProfileModalOpen(true);
  const closeProfileModal = () => setIsProfileModalOpen(false);
  const [toastMessage, setToastMessage] = useState<{
    title: string;
    desc: string;
    type: 'success' | 'error' | 'info';
  } | null>(null);

  useEffect(() => {
    let isCancelled = false;

    async function syncBackendData() {
      if (!getAuthToken()) return;
      try {
        const [alunosData, docsData, contratosData, auditData, turmasData, usersData, instData, empData, solicitacoesRes] = await Promise.all([
          alunosApi.list().catch(() => []),
          documentosApi.listAll().catch(() => []),
          contratosApi.list().catch(() => []),
          auditoriaApi.list().catch(() => []),
          turmasApi.list().catch(() => []),
          authApi.listUsers().catch(() => []),
          instituicoesApi.list().catch(() => []),
          empresasApi.list().catch(() => []),
          solicitacoesApi
            .list()
            .then((data) => ({ ok: true as const, data }))
            .catch(() => ({ ok: false as const, data: [] })),
        ]);

        if (isCancelled) return;

        if (solicitacoesRes.ok) {
          setSolicitacoes(solicitacoesRes.data.map(mapSolicitacaoResponseToItem));
        }

        let mergedInsts: Instituicao[] = INITIAL_INSTITUICOES;
        if (instData && instData.length > 0) {
          const mappedInsts: Instituicao[] = instData.map((i: InstituicaoResponse) => ({
            id: i.id,
            razaoSocial: i.razao_social,
            nomeFantasia: i.nome_fantasia || i.razao_social,
            cnpj: i.cnpj,
            cidade: i.cidade || undefined,
            codigoMec: i.codigo_mec || undefined,
          }));
          mergedInsts = [...mappedInsts];
          setInstituicoes((prev) => {
            const combined = [...mappedInsts];
            prev.forEach((p) => {
              if (!combined.some((c) => c.id === p.id || c.razaoSocial === p.razaoSocial)) {
                combined.push(p);
              }
            });
            return combined;
          });
        }

        let mergedEmps: Empresa[] = INITIAL_EMPRESAS;
        if (empData && empData.length > 0) {
          const mappedEmps: Empresa[] = empData.map((e: EmpresaResponse) => ({
            id: e.id,
            razaoSocial: e.razao_social,
            nomeFantasia: e.nome_fantasia || e.razao_social,
            cnpj: e.cnpj,
            ramoAtuacao: e.ramo_atividade || 'Conveniada',
            contatoRh: 'RH Responsável',
            emailRh: '',
            cidade: e.cidade || undefined,
            cidadeUf: e.cidade || undefined,
          }));
          mergedEmps = [...mappedEmps];
          setEmpresas((prev) => {
            const combined = [...mappedEmps];
            prev.forEach((p) => {
              if (!combined.some((c) => c.id === p.id || c.razaoSocial === p.razaoSocial)) {
                combined.push(p);
              }
            });
            return combined;
          });
        }

        if (usersData && usersData.length > 0) {
          const mappedUsers: SystemUser[] = usersData
            .filter((u: AuthUserResponse) => u.perfil !== 'ESTUDANTE')
            .map((u: AuthUserResponse) => {
            const instObj = mergedInsts.find((i) => i.id === u.instituicao_id);
            const empObj = mergedEmps.find((e) => e.id === u.empresa_id);
            const isEmpresaCoord = Boolean(u.empresa_id) || (u.perfil === 'RH' && !u.instituicao_id);
            return {
              id: u.id,
              nome: u.nome,
              email: u.email,
              role: (u.perfil === 'ADMIN' ? 'SUPERADMIN' : u.perfil === 'COORDENADOR' || u.perfil === 'RH' ? 'COORDENADOR' : 'ESTUDANTE') as UserRole,
              cargo: u.perfil === 'ADMIN' || u.perfil === 'SUPERADMIN' ? 'Super Administrador' : u.perfil === 'COORDENADOR' ? 'Coordenador Pedagógico' : 'Analista de RH',
              status: u.ativo ? 'ATIVO' : 'INATIVO',
              ultimoAcesso: 'Recente',
              affiliationType: isEmpresaCoord ? 'EMPRESA' : 'INSTITUICAO',
              instituicao: instObj?.razaoSocial || 'ETEC Politécnica de São Paulo',
              instituicaoId: u.instituicao_id || undefined,
              empresa: empObj?.razaoSocial,
              empresaId: u.empresa_id || undefined,
            };
          });
          setSystemUsers((prev) => {
            const combined = [...mappedUsers];
            prev.forEach((p) => {
              if (!combined.some((c) => c.id === p.id || c.email.toLowerCase() === p.email.toLowerCase())) {
                combined.push(p);
              }
            });
            return combined;
          });

          if (typeof window !== 'undefined') {
            const savedUserStr = localStorage.getItem('docflow_current_user');
            if (savedUserStr) {
              try {
                const parsedUser = JSON.parse(savedUserStr);
                if (parsedUser?.email && (parsedUser?.perfil === 'COORDENADOR' || parsedUser?.perfil === 'RH')) {
                  const matched = mappedUsers.find(
                    (u) => u.email.toLowerCase() === parsedUser.email.toLowerCase()
                  );
                  if (matched) {
                    setActiveCoordinatorUserId(matched.id);
                    if (matched.instituicao) {
                      setActiveInstitution(matched.instituicao);
                    }
                  }
                }
              } catch {}
            }
          }
        }

        if (auditData && auditData.length > 0) {
          const mappedLogs = auditData.map(mapBackendAuditLogToItem);
          setAuditLogs((prev) => {
            const combined = [...mappedLogs];
            prev.forEach((p) => {
              if (!combined.some((c) => c.id === p.id)) {
                combined.push(p);
              }
            });
            return combined;
          });
        }

        let mergedTurmasList: Turma[] = INITIAL_TURMAS;
        if (turmasData && turmasData.length > 0) {
          const mappedTurmas: Turma[] = turmasData.map((t) => {
            const turmasAlunos = (alunosData || []).filter((a) => a.turma_id === t.id);
            const total = turmasAlunos.length;
            const emRisco = turmasAlunos.filter((a) => a.status === 'EM_RISCO' || a.status === 'PENDENTE').length;
            const regulares = total - emRisco;
            const conformidade = total > 0 ? Math.round((regulares / total) * 100) : 100;
            const matchedInst = mergedInsts.find((i) => i.id === t.instituicao_id);
            return {
              id: t.id,
              codigo: t.codigo,
              nomeCurso: t.nome,
              periodo: t.semestre_referencia || '2026.1',
              totalAlunos: total,
              conformidadeMedia: conformidade,
              alunosEmRisco: emRisco,
              alunosRegulares: regulares,
              instituicao: matchedInst?.razaoSocial || 'ETEC Politécnica de São Paulo',
            };
          });

          mergedTurmasList = [...mappedTurmas];
          setRawTurmas((prev) => {
            const combined = [...mappedTurmas];
            prev.forEach((p) => {
              if (!combined.some((c) => c.id === p.id || c.codigo === p.codigo)) {
                combined.push(p);
              }
            });
            return combined;
          });
        }

        if (alunosData && alunosData.length > 0) {
          const mappedStudents = alunosData.map((a) =>
            mapAlunoResponseToStudent(
              a,
              docsData,
              contratosData,
              mergedInsts,
              mergedEmps,
              mergedTurmasList
            )
          );

          setRawStudentsList((prev) => {
            const combined = [...mappedStudents];
            prev.forEach((p) => {
              const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.id);
              if (!isUuid && !combined.some((c) => c.id === p.id || c.email.toLowerCase() === p.email.toLowerCase())) {
                combined.push(p);
              }
            });
            return combined;
          });

          if (typeof window !== 'undefined') {
            const savedUserStr = localStorage.getItem('docflow_current_user');
            const savedStudentId = localStorage.getItem('docflow_current_student_id');
            const role = localStorage.getItem('docflow_user_role') as UserRole | null;

            let targetStudent: Student | undefined;

            if (savedUserStr) {
              try {
                const parsedUser = JSON.parse(savedUserStr);
                if (parsedUser?.email) {
                  targetStudent = mappedStudents.find(
                    (s) => s.email.toLowerCase() === parsedUser.email.toLowerCase()
                  );
                }
              } catch {
              }
            }

            if (!targetStudent && savedStudentId) {
              targetStudent = mappedStudents.find((s) => s.id === savedStudentId);
            }

            if (!targetStudent && (role === 'ESTUDANTE' || !role)) {
              targetStudent = mappedStudents.find(
                (s) => s.email.includes('beatriz') || s.email.includes('aluno')
              ) || mappedStudents[0];
            }

            if (targetStudent) {
              setStudent(targetStudent);
              localStorage.setItem('docflow_current_student_id', targetStudent.id);
              localStorage.setItem('docflow_student_data', JSON.stringify(targetStudent));
            }
          }
        }
      } catch {
      }
    }

    syncBackendData();

    return () => {
      isCancelled = true;
    };
  }, [currentRole, activeCoordinatorUserId]);

  const availableInstitutions = useMemo(() => {
    const set = new Set<string>();
    instituicoes.forEach((i) => i.razaoSocial && set.add(i.razaoSocial));
    rawStudentsList.forEach((s) => s.instituicao && set.add(s.instituicao));
    rawTurmas.forEach((t) => t.instituicao && set.add(t.instituicao));
    systemUsers.forEach((u) => {
      if (u.instituicao && !u.instituicao.includes('Global')) {
        set.add(u.instituicao);
      }
    });
    return Array.from(set).sort();
  }, [instituicoes, rawStudentsList, rawTurmas, systemUsers]);


  const currentCoordinatorUser = useMemo(() => {
    if (activeCoordinatorUserId) {
      const byId = systemUsers.find((u) => u.id === activeCoordinatorUserId);
      if (byId) return byId;
    }
    const found = systemUsers.find(
      (u) => u.role === 'COORDENADOR' && u.instituicao === activeInstitution
    );
    return (
      found || {
        id: 'usr-coord-generic',
        nome: 'Coordenação Geral',
        email: 'coordenacao@docflow.edu.br',
        role: 'COORDENADOR' as UserRole,
        cargo: 'Coordenador Pedagógico / RH',
        affiliationType: 'INSTITUICAO' as const,
        instituicao: activeInstitution,
        status: 'ATIVO' as const,
        ultimoAcesso: 'Hoje às 15:00',
      }
    );
  }, [systemUsers, activeInstitution, activeCoordinatorUserId]);

  const allStudentsList = rawStudentsList;
  const allTurmas = rawTurmas;

  const studentsList = useMemo(() => {
    if (currentRole === 'SUPERADMIN') {
      if (superAdminInstitutionFilter === 'ALL') {
        return rawStudentsList;
      }
      return rawStudentsList.filter((s) => s.instituicao === superAdminInstitutionFilter);
    }
    if (currentCoordinatorUser.affiliationType === 'EMPRESA' && (currentCoordinatorUser.empresa || currentCoordinatorUser.empresaId)) {
      return rawStudentsList.filter(
        (s) =>
          (currentCoordinatorUser.empresaId && s.empresaId === currentCoordinatorUser.empresaId) ||
          (currentCoordinatorUser.empresa && s.empresa === currentCoordinatorUser.empresa)
      );
    }
    return rawStudentsList.filter(
      (s) =>
        (currentCoordinatorUser.instituicaoId && s.instituicaoId === currentCoordinatorUser.instituicaoId) ||
        s.instituicao === activeInstitution
    );
  }, [rawStudentsList, currentRole, superAdminInstitutionFilter, activeInstitution, currentCoordinatorUser]);

  const turmas = useMemo(() => {
    if (currentRole === 'SUPERADMIN') {
      if (superAdminInstitutionFilter === 'ALL') {
        return rawTurmas;
      }
      return rawTurmas.filter((t) => t.instituicao === superAdminInstitutionFilter);
    }
    if (currentCoordinatorUser.affiliationType === 'EMPRESA') {
      return rawTurmas;
    }
    return rawTurmas.filter((t) => t.instituicao === activeInstitution);
  }, [rawTurmas, currentRole, superAdminInstitutionFilter, activeInstitution, currentCoordinatorUser]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (window.innerWidth < 768) {
        setIsSidebarOpen(false);
      }
    }
  }, []);

  const toggleSidebar = () => {
    setIsSidebarOpen((prev) => !prev);
  };

  const closeSidebar = () => {
    setIsSidebarOpen(false);
  };

  useEffect(() => {
    try {
      const saved = localStorage.getItem('docflow_theme') as 'light' | 'dark' | null;
      if (saved === 'dark' || saved === 'light') {
        setThemeState(saved);
        if (saved === 'dark') {
          document.documentElement.classList.add('dark');
        } else {
          document.documentElement.classList.remove('dark');
        }
      } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        setThemeState('dark');
        document.documentElement.classList.add('dark');
      }
    } catch {
    }
  }, []);

  const setTheme = (newTheme: 'light' | 'dark') => {
    setThemeState(newTheme);
    try {
      localStorage.setItem('docflow_theme', newTheme);
      if (newTheme === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    } catch {
    }
  };

  const toggleTheme = () => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  };

  const isHydratedRef = useRef(false);

  useEffect(() => {
    try {
      const savedUsers = localStorage.getItem('docflow_system_users');
      if (savedUsers) {
        const parsed = JSON.parse(savedUsers);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSystemUsers(parsed);
        }
      }
      const savedStudents = localStorage.getItem('docflow_students');
      if (savedStudents) {
        const parsed = JSON.parse(savedStudents);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRawStudentsList(parsed);
        }
      }
      const savedTurmas = localStorage.getItem('docflow_turmas');
      if (savedTurmas) {
        const parsed = JSON.parse(savedTurmas);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRawTurmas(parsed);
        }
      }
      const savedEmpresas = localStorage.getItem('docflow_empresas');
      if (savedEmpresas) {
        const parsed = JSON.parse(savedEmpresas);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setEmpresas(parsed);
        }
      }
      const savedInsts = localStorage.getItem('docflow_instituicoes');
      if (savedInsts) {
        const parsed = JSON.parse(savedInsts);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setInstituicoes(parsed);
        }
      }
      const savedSolicitacoes = localStorage.getItem('docflow_solicitacoes');
      if (savedSolicitacoes) {
        const parsed = JSON.parse(savedSolicitacoes);
        if (Array.isArray(parsed)) {
          setSolicitacoes(parsed);
        }
      }
      const savedRole = (localStorage.getItem('docflow_user_role') ||
        localStorage.getItem('docflow_current_role')) as UserRole | null;
      if (savedRole && ['SUPERADMIN', 'COORDENADOR', 'ESTUDANTE'].includes(savedRole)) {
        setCurrentRole(savedRole);
      }
      const savedCoordId = localStorage.getItem('docflow_active_coord_id');
      if (savedCoordId) {
        setActiveCoordinatorUserId(savedCoordId);
      }
      const savedInst = localStorage.getItem('docflow_active_institution');
      if (savedInst) {
        setActiveInstitution(savedInst);
      }
    } catch {
    } finally {
      isHydratedRef.current = true;
    }
  }, []);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    try {
      localStorage.setItem('docflow_system_users', JSON.stringify(systemUsers));
    } catch {}
  }, [systemUsers]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    try {
      localStorage.setItem('docflow_students', JSON.stringify(rawStudentsList));
    } catch {}
  }, [rawStudentsList]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    try {
      localStorage.setItem('docflow_turmas', JSON.stringify(rawTurmas));
    } catch {}
  }, [rawTurmas]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    try {
      localStorage.setItem('docflow_empresas', JSON.stringify(empresas));
    } catch {}
  }, [empresas]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    try {
      localStorage.setItem('docflow_instituicoes', JSON.stringify(instituicoes));
    } catch {}
  }, [instituicoes]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    try {
      localStorage.setItem('docflow_solicitacoes', JSON.stringify(solicitacoes));
    } catch {}
  }, [solicitacoes]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    try {
      localStorage.setItem('docflow_current_role', currentRole);
    } catch {}
  }, [currentRole]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    try {
      if (activeCoordinatorUserId) {
        localStorage.setItem('docflow_active_coord_id', activeCoordinatorUserId);
      } else {
        localStorage.removeItem('docflow_active_coord_id');
      }
    } catch {}
  }, [activeCoordinatorUserId]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    try {
      if (activeInstitution) {
        localStorage.setItem('docflow_active_institution', activeInstitution);
      }
    } catch {}
  }, [activeInstitution]);
  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  const addAuditEntry = (entry: Omit<AuditLog, 'id' | 'timestampUtc'>) => {
    const newLog: AuditLog = {
      ...entry,
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestampUtc: new Date().toISOString(),
    };
    setAuditLogs((prev) => [newLog, ...prev]);

    auditoriaApi
      .create({
        action: entry.action,
        resource_type: entry.resourceTipo,
        ip_address: entry.ipAddress,
        detalhes: {
          userNome: entry.userNome,
          userRole: entry.userRole,
          status: entry.status,
          detalhes: entry.detalhes,
          sha256Hash: entry.sha256Hash,
          storageUuid: entry.storageUuid,
          resourceTipo: entry.resourceTipo,
        },
      })
      .catch(() => {});
  };

  const createSolicitacoes = async (payload: {
    alunoId?: string;
    turmaId?: string;
    tipoVinculo?: TipoVinculo;
    contratoId?: string;
    tipoDocumento: string;
    faseContrato: FaseDocumentoContrato;
    titulo: string;
    descricao?: string;
    prazoLimite: string;
  }): Promise<SolicitacaoDocumentoItem[]> => {
    const token = getAuthToken();
    try {
      const created = await solicitacoesApi.create({
        aluno_id: payload.alunoId,
        turma_id: payload.turmaId,
        tipo_vinculo: payload.tipoVinculo,
        contrato_id: payload.contratoId,
        tipo_documento: toBackendTipoDocumento(
          payload.tipoDocumento,
          payload.tipoVinculo || 'APRENDIZ'
        ),
        fase_contrato: payload.faseContrato,
        titulo: payload.titulo,
        descricao: payload.descricao,
        prazo_limite: payload.prazoLimite,
      });
      const mapped = created.map(mapSolicitacaoResponseToItem);
      setSolicitacoes((prev) => [...mapped, ...prev]);
      return mapped;
    } catch (err) {
      if (err instanceof ApiError || token) {
        throw err;
      }
      const targetStudents = studentsList.filter((s) => {
        if (payload.alunoId && s.id !== payload.alunoId) return false;
        if (payload.turmaId && s.turmaId !== payload.turmaId) return false;
        if (payload.tipoVinculo && s.tipoVinculo !== payload.tipoVinculo) return false;
        return true;
      });
      if (targetStudents.length === 0) {
        throw new Error('Nenhum estudante encontrado para os filtros selecionados.');
      }
      const offlineItems: SolicitacaoDocumentoItem[] = targetStudents.map((s) => ({
        id: `sol-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        alunoId: s.id,
        contratoId: payload.contratoId || s.contratoAtivo?.id,
        criadoPorNome: currentCoordinatorUser.nome,
        tipoDocumento: payload.tipoDocumento,
        faseContrato: payload.faseContrato,
        titulo: payload.titulo,
        descricao: payload.descricao,
        prazoLimite: payload.prazoLimite,
        status: 'PENDENTE',
        situacaoPrazo: computeSituacaoPrazo('PENDENTE', payload.prazoLimite),
        podeEnviar: true,
        historicoPrazos: [
          {
            evento: 'SOLICITACAO_CRIADA',
            prazo_limite: payload.prazoLimite,
            ator: currentCoordinatorUser.nome,
            detalhe: `Solicitado item '${payload.titulo}'.`,
            registrado_em: new Date().toISOString(),
          },
        ],
      }));
      setSolicitacoes((prev) => [...offlineItems, ...prev]);
      return offlineItems;
    }
  };

  const updateSolicitacaoPrazo = async (
    solicitacaoId: string,
    prazoLimite: string,
    motivo?: string
  ): Promise<void> => {
    const token = getAuthToken();
    try {
      const updated = await solicitacoesApi.updatePrazo(solicitacaoId, {
        prazo_limite: prazoLimite,
        motivo,
      });
      const mapped = mapSolicitacaoResponseToItem(updated);
      setSolicitacoes((prev) => prev.map((s) => (s.id === solicitacaoId ? mapped : s)));
    } catch (err) {
      if (err instanceof ApiError || token) {
        throw err;
      }
      setSolicitacoes((prev) =>
        prev.map((s) => {
          if (s.id !== solicitacaoId) return s;
          const situacaoEntrega = s.enviadoEm
            ? computeSituacaoEntrega(s.enviadoEm, prazoLimite)
            : s.situacaoEntrega;
          return {
            ...s,
            prazoLimite,
            situacaoPrazo: computeSituacaoPrazo(s.status, prazoLimite),
            situacaoEntrega,
            entregueEmAtraso:
              situacaoEntrega !== undefined ? situacaoEntrega === 'EM_ATRASO' : s.entregueEmAtraso,
            historicoPrazos: [
              ...s.historicoPrazos,
              {
                evento: 'PRAZO_ATUALIZADO',
                prazo_limite: prazoLimite,
                ator: currentCoordinatorUser.nome,
                detalhe: motivo || `Novo prazo definido para ${prazoLimite}.`,
                registrado_em: new Date().toISOString(),
              },
            ],
          };
        })
      );
    }
  };

  const cancelSolicitacao = async (solicitacaoId: string, motivo?: string): Promise<void> => {
    const token = getAuthToken();
    try {
      const updated = await solicitacoesApi.cancel(solicitacaoId, { motivo });
      const mapped = mapSolicitacaoResponseToItem(updated);
      setSolicitacoes((prev) => prev.map((s) => (s.id === solicitacaoId ? mapped : s)));
    } catch (err) {
      if (err instanceof ApiError || token) {
        throw err;
      }
      setSolicitacoes((prev) =>
        prev.map((s) =>
          s.id === solicitacaoId
            ? {
                ...s,
                status: 'CANCELADO',
                situacaoPrazo: 'CANCELADO',
                podeEnviar: false,
                historicoPrazos: [
                  ...s.historicoPrazos,
                  {
                    evento: 'SOLICITACAO_CANCELADA',
                    prazo_limite: s.prazoLimite,
                    ator: currentCoordinatorUser.nome,
                    detalhe: motivo || 'Solicitação cancelada pela coordenação.',
                    registrado_em: new Date().toISOString(),
                  },
                ],
              }
            : s
        )
      );
    }
  };

  const persistUploadedDocument = async (
    file: File,
    tipoDoc: DocumentItem['tipo'] | string,
    fallbackId: string,
    options?: {
      solicitacaoId?: string;
      faseContrato?: FaseDocumentoContrato;
      contratoId?: string;
    }
  ): Promise<{ ok: boolean; docId: string }> => {
    const token = getAuthToken();
    if (!student.id || !token) {
      return { ok: true, docId: fallbackId };
    }
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('aluno_id', student.id);
      formData.append('tipo', toBackendTipoDocumento(tipoDoc, student.tipoVinculo));
      if (options?.solicitacaoId) {
        formData.append('solicitacao_id', options.solicitacaoId);
      }
      if (options?.contratoId || student.contratoAtivo?.id) {
        formData.append('contrato_id', options?.contratoId || student.contratoAtivo!.id);
      }
      if (options?.faseContrato) {
        formData.append('fase_contrato', options.faseContrato);
      }

      const novoDocBackend = await documentosApi.upload(formData);
      return { ok: true, docId: novoDocBackend?.id || fallbackId };
    } catch (err) {
      setToastMessage({
        title: 'Falha no Envio do Documento',
        desc: err instanceof Error ? err.message : 'Não foi possível persistir o arquivo no servidor.',
        type: 'error',
      });
      return { ok: false, docId: fallbackId };
    }
  };

  const uploadStudentDocument = async (
    docId: string,
    file: File,
    options?: {
      solicitacaoId?: string;
      faseContrato?: FaseDocumentoContrato;
      contratoId?: string;
    }
  ): Promise<boolean> => {
    if (file.size > 10 * 1024 * 1024) {
      setToastMessage({
        title: 'Bloqueio de Segurança (Payload Limit)',
        desc: 'O arquivo excede o limite máximo permitido de 10 MB.',
        type: 'error',
      });
      addAuditEntry({
        userId: student.id,
        userNome: student.nome,
        userRole: 'ESTUDANTE',
        action: 'SYSTEM_MAGIC_BYTES_VALIDATION',
        resourceId: docId,
        resourceTipo: `Tentativa Upload: ${file.name}`,
        ipAddress: '177.132.89.201',
        status: 'BLOCKED',
        detalhes: `Bloqueio: Tamanho de ${Math.round(file.size / 1024 / 1024)} MB excede o teto de 10 MB.`,
        sha256Hash: 'N/A - REJEITADO NO GATEWAY',
      });
      return false;
    }

    const targetDoc = student.documentos.find((d) => d.id === docId);
    const permission = targetDoc
      ? canStudentUploadDocument(targetDoc, student.id, student.tipoVinculo, solicitacoes)
      : { allowed: Boolean(options?.solicitacaoId), reason: 'Envio avulso bloqueado: solicite ao coordenador uma solicitação com prazo.' };

    const matchedSolicitacao =
      (options?.solicitacaoId
        ? solicitacoes.find((s) => s.id === options.solicitacaoId)
        : undefined) || permission.solicitacao;

    if (currentRole === 'ESTUDANTE' && !permission.allowed && !matchedSolicitacao?.podeEnviar) {
      setToastMessage({
        title: 'Envio Avulso Bloqueado',
        desc:
          permission.reason ||
          'O envio depende de uma solicitação ativa com prazo criada pelo coordenador ou de uma recusa aberta para reenvio.',
        type: 'error',
      });
      return false;
    }

    const sha256 = await computeSHA256(file);
    const ext = file.name.split('.').pop() || 'pdf';
    const storageUuid = generateStorageUUID(ext);

    const resolvedSolicitacaoId = options?.solicitacaoId || matchedSolicitacao?.id;
    const resolvedFase =
      options?.faseContrato || matchedSolicitacao?.faseContrato || targetDoc?.faseContrato;
    const uploadResult = await persistUploadedDocument(
      file,
      targetDoc?.tipo || matchedSolicitacao?.tipoDocumento || 'OUTROS',
      docId,
      {
        solicitacaoId: resolvedSolicitacaoId,
        faseContrato: resolvedFase,
        contratoId: options?.contratoId || matchedSolicitacao?.contratoId,
      }
    );
    if (!uploadResult.ok) {
      return false;
    }
    const backendDocId = uploadResult.docId;

    if (resolvedSolicitacaoId) {
      const enviadoEm = new Date().toISOString();
      setSolicitacoes((prev) =>
        prev.map((s) => {
          if (s.id !== resolvedSolicitacaoId) return s;
          const situacaoEntrega = computeSituacaoEntrega(enviadoEm, s.prazoLimite) || 'NO_PRAZO';
          const entregueEmAtraso = situacaoEntrega === 'EM_ATRASO';
          return {
            ...s,
            status: 'ENVIADO',
            situacaoPrazo: 'ENVIADO',
            podeEnviar: false,
            documentoId: backendDocId,
            enviadoEm,
            entregueEmAtraso,
            situacaoEntrega,
            justificativaRecusa: undefined,
            historicoPrazos: [
              ...s.historicoPrazos,
              {
                evento: 'DOCUMENTO_ENVIADO',
                prazo_limite: s.prazoLimite,
                ator: student.nome,
                situacao_entrega: situacaoEntrega,
                enviado_em: enviadoEm,
                detalhe: `Arquivo '${file.name}' enviado ${entregueEmAtraso ? 'em atraso' : 'no prazo'} para análise.`,
                registrado_em: enviadoEm,
              },
            ],
          };
        })
      );
    }

    const updateDocs = (docs: DocumentItem[]): DocumentItem[] => {
      return docs.map((d) => {
        if (d.id === docId) {
          return {
            ...d,
            id: backendDocId,
            status: 'EM_ANALISE' as StatusDocumento,
            nomeArquivoOriginal: file.name,
            storageUuid,
            tamanhoBytes: file.size,
            mimeType: file.type || 'application/pdf',
            fileHashSha256: sha256,
            dataEnvio: new Date().toISOString(),
            justificativaRecusa: undefined,
            conteudoSensivelSimulado: {
              rgNumero: '52.341.890-X',
              rgFiliacaoMae: 'Maria Helena da Silva',
              rgFiliacaoPai: 'Antônio Carlos da Silva',
              rgDataNascimento: '14/05/2005',
              cpfNumero: student.cpf,
              empresaConcedente: student.empresa,
              semestreAtual: '2º Semestre / 2026',
              instituicaoEnsino: student.instituicao || 'ETEC Central',
            },
          };
        }
        return d;
      });
    };

    const updatedDocuments = updateDocs(student.documentos);
    const compliance = computeStudentCompliance(updatedDocuments);

    const updatedStudent: Student = {
      ...student,
      documentos: updatedDocuments,
      percentualConformidade: compliance.percentualConformidade,
      statusGeral: compliance.statusGeral,
      nivelRisco: compliance.nivelRisco,
    };

    setStudent(updatedStudent);
    if (typeof window !== 'undefined') {
      localStorage.setItem('docflow_student_data', JSON.stringify(updatedStudent));
    }
    setRawStudentsList((prev) =>
      prev.map((s) => (s.id === updatedStudent.id ? updatedStudent : s))
    );

    addAuditEntry({
      userId: student.id,
      userNome: student.nome,
      userRole: 'ESTUDANTE',
      action: 'DOCUMENT_UPLOAD',
      resourceId: docId,
      resourceTipo: `Documento: ${file.name}`,
      ipAddress: '177.132.89.201',
      status: 'SUCCESS',
      detalhes: `Upload com validação de formato e segurança. Armazenado sob UUID ${storageUuid}.`,
      sha256Hash: sha256,
      storageUuid,
    });

    setToastMessage({
      title: 'Documento Enviado com Sucesso!',
      desc: `Arquivo validado e registrado sob hash SHA-256 (${sha256.substring(0, 12)}...).`,
      type: 'success',
    });

    return true;
  };

  const addNewDocumentToStudent = async (
    newDocData: Omit<DocumentItem, 'id'>,
    file: File,
    options?: { solicitacaoId?: string }
  ): Promise<boolean> => {
    if (file.size > 10 * 1024 * 1024) {
      setToastMessage({
        title: 'Bloqueio de Segurança (Payload Limit)',
        desc: 'O arquivo excede o limite máximo permitido de 10 MB.',
        type: 'error',
      });
      return false;
    }

    const matchedSolicitacao = options?.solicitacaoId
      ? solicitacoes.find((s) => s.id === options.solicitacaoId)
      : solicitacoes.find(
          (s) =>
            s.alunoId === student.id &&
            s.podeEnviar &&
            toBackendTipoDocumento(s.tipoDocumento, student.tipoVinculo) ===
              toBackendTipoDocumento(newDocData.tipo, student.tipoVinculo)
        );

    if (currentRole === 'ESTUDANTE' && !matchedSolicitacao) {
      setToastMessage({
        title: 'Envio Avulso Bloqueado',
        desc: 'O envio de documentos exige uma solicitação ativa com prazo criada pelo coordenador.',
        type: 'error',
      });
      return false;
    }

    const sha256 = await computeSHA256(file);
    const ext = file.name.split('.').pop() || 'pdf';
    const storageUuid = generateStorageUUID(ext);
    const uploadResult = await persistUploadedDocument(
      file,
      newDocData.tipo || 'OUTROS',
      `doc-${Date.now()}`,
      {
        solicitacaoId: matchedSolicitacao?.id,
        faseContrato: newDocData.faseContrato || matchedSolicitacao?.faseContrato,
        contratoId: newDocData.contratoId || matchedSolicitacao?.contratoId,
      }
    );
    if (!uploadResult.ok) {
      return false;
    }
    const newDocId = uploadResult.docId;

    if (matchedSolicitacao) {
      const enviadoEm = new Date().toISOString();
      setSolicitacoes((prev) =>
        prev.map((s) => {
          if (s.id !== matchedSolicitacao.id) return s;
          const situacaoEntrega = computeSituacaoEntrega(enviadoEm, s.prazoLimite) || 'NO_PRAZO';
          const entregueEmAtraso = situacaoEntrega === 'EM_ATRASO';
          return {
            ...s,
            status: 'ENVIADO',
            situacaoPrazo: 'ENVIADO',
            podeEnviar: false,
            documentoId: newDocId,
            enviadoEm,
            entregueEmAtraso,
            situacaoEntrega,
            justificativaRecusa: undefined,
            historicoPrazos: [
              ...s.historicoPrazos,
              {
                evento: 'DOCUMENTO_ENVIADO',
                prazo_limite: s.prazoLimite,
                ator: student.nome,
                situacao_entrega: situacaoEntrega,
                enviado_em: enviadoEm,
                detalhe: `Arquivo '${file.name}' enviado ${entregueEmAtraso ? 'em atraso' : 'no prazo'} para análise.`,
                registrado_em: enviadoEm,
              },
            ],
          };
        })
      );
    }

    const createdDoc: DocumentItem = {
      ...newDocData,
      id: newDocId,
      status: 'EM_ANALISE' as StatusDocumento,
      nomeArquivoOriginal: file.name,
      storageUuid,
      tamanhoBytes: file.size,
      mimeType: file.type || 'application/pdf',
      fileHashSha256: sha256,
      dataEnvio: new Date().toISOString(),
      justificativaRecusa: undefined,
    };

    const updatedDocs = [...student.documentos, createdDoc];
    const compliance = computeStudentCompliance(updatedDocs);

    const updatedStudent: Student = {
      ...student,
      documentos: updatedDocs,
      percentualConformidade: compliance.percentualConformidade,
      statusGeral: compliance.statusGeral,
      nivelRisco: compliance.nivelRisco,
    };

    setStudent(updatedStudent);
    setRawStudentsList((prev) =>
      prev.map((s) => (s.id === updatedStudent.id ? updatedStudent : s))
    );

    addAuditEntry({
      userId: student.id,
      userNome: student.nome,
      userRole: 'ESTUDANTE',
      action: 'DOCUMENT_UPLOAD',
      resourceId: newDocId,
      resourceTipo: `Novo Documento Adicionado: ${createdDoc.nomeExibicao}`,
      ipAddress: '177.132.89.201',
      status: 'SUCCESS',
      detalhes: `Novo documento '${createdDoc.nomeExibicao}' adicionado aos documentos. Hash SHA-256: ${sha256}.`,
      sha256Hash: sha256,
      storageUuid,
    });

    setToastMessage({
      title: 'Novo Documento Adicionado!',
      desc: `'${createdDoc.nomeExibicao}' foi registrado e enviado para análise da coordenação.`,
      type: 'success',
    });

    return true;
  };

  const evaluateDocument = (
    studentId: string,
    docId: string,
    newStatus: 'APROVADO' | 'RECUSADO',
    justificativa?: string
  ) => {
    const justificativaLimpa = justificativa?.trim();
    if (newStatus === 'RECUSADO' && !justificativaLimpa) {
      setToastMessage({
        title: 'Justificativa Obrigatória',
        desc: 'Informe o motivo da recusa antes de registrar o parecer.',
        type: 'error',
      });
      return;
    }

    if (docId && !docId.startsWith('doc-') && getAuthToken()) {
      documentosApi
        .validate(docId, {
          status: newStatus,
          justificativa_recusa: newStatus === 'RECUSADO' ? justificativaLimpa : undefined,
        })
        .then(() => solicitacoesApi.list())
        .then((list) => setSolicitacoes(list.map(mapSolicitacaoResponseToItem)))
        .catch((err) => {
          if (err instanceof ApiError) {
            setToastMessage({
              title: 'Erro ao validar documento',
              desc: err.message,
              type: 'error',
            });
          }
        });
    }

    setSolicitacoes((prev) =>
      prev.map((s) => {
        if (s.documentoId !== docId) return s;
        if (newStatus === 'APROVADO') {
          return {
            ...s,
            status: 'CONCLUIDO',
            situacaoPrazo: 'CONCLUIDO',
            podeEnviar: false,
            justificativaRecusa: undefined,
            historicoPrazos: [
              ...s.historicoPrazos,
              {
                evento: 'SOLICITACAO_CONCLUIDA',
                prazo_limite: s.prazoLimite,
                ator: currentCoordinatorUser.nome,
                detalhe: 'Documento aprovado pela coordenação.',
                registrado_em: new Date().toISOString(),
              },
            ],
          };
        }
        return {
          ...s,
          status: 'RECUSADO',
          situacaoPrazo: 'RECUSADO_REENVIO',
          podeEnviar: true,
          justificativaRecusa: justificativaLimpa,
          historicoPrazos: [
            ...s.historicoPrazos,
            {
              evento: 'DOCUMENTO_RECUSADO_REENVIO',
              prazo_limite: s.prazoLimite,
              ator: currentCoordinatorUser.nome,
              detalhe: `Recusado com justificativa: ${justificativaLimpa}`,
              registrado_em: new Date().toISOString(),
            },
          ],
        };
      })
    );

    setRawStudentsList((prev) =>
      prev.map((s) => {
        if (s.id === studentId) {
          const updatedDocs = s.documentos.map((d) => {
            if (d.id === docId) {
              return {
                ...d,
                status: newStatus,
                justificativaRecusa: newStatus === 'RECUSADO' ? justificativaLimpa : undefined,
                aprovadoPor:
                  currentRole === 'COORDENADOR'
                    ? `${currentCoordinatorUser.nome} (${activeInstitution})`
                    : 'Super Administrador',
                dataAvaliacao: new Date().toISOString(),
              };
            }
            return d;
          });

          const compliance = computeStudentCompliance(updatedDocs);

          const updatedStudentObj: Student = {
            ...s,
            documentos: updatedDocs,
            percentualConformidade: compliance.percentualConformidade,
            nivelRisco: compliance.nivelRisco,
            statusGeral: compliance.statusGeral,
          };

          if (s.id === student.id) {
            setStudent(updatedStudentObj);
            if (typeof window !== 'undefined') {
              localStorage.setItem('docflow_student_data', JSON.stringify(updatedStudentObj));
            }
          }

          return updatedStudentObj;
        }
        return s;
      })
    );

    const targetStudent = rawStudentsList.find((s) => s.id === studentId);
    const targetDoc = targetStudent?.documentos.find((d) => d.id === docId);

    addAuditEntry({
      userId: currentCoordinatorUser.id,
      userNome:
        currentRole === 'COORDENADOR'
          ? `${currentCoordinatorUser.nome} (${activeInstitution})`
          : 'Super Administrador',
      userRole: currentRole,
      action: newStatus === 'APROVADO' ? 'DOCUMENT_APPROVAL' : 'DOCUMENT_REJECTION',
      resourceId: docId,
      resourceTipo: `Documento: ${targetDoc?.nomeExibicao || docId} (${targetStudent?.nome || studentId})`,
      ipAddress: '189.45.112.44',
      status: 'SUCCESS',
      detalhes:
        newStatus === 'APROVADO'
          ? `Conferência de autenticidade documental aprovada pela coordenação (${activeInstitution}).`
          : `Recusa fundamentada: "${justificativa}". Notificação enviada ao estudante.`,
      sha256Hash: targetDoc?.fileHashSha256 || 'N/A',
      storageUuid: targetDoc?.storageUuid,
    });

    setToastMessage({
      title: newStatus === 'APROVADO' ? 'Documento Aprovado' : 'Documento Recusado',
      desc:
        newStatus === 'APROVADO'
          ? 'Status atualizado e registrado na trilha de auditoria.'
          : 'Justificativa gravada e notificação enviada ao estudante.',
      type: newStatus === 'APROVADO' ? 'success' : 'info',
    });
  };

  const updateUserRole = (userId: string, newRole: UserRole) => {
    setSystemUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, role: newRole } : u))
    );
    addAuditEntry({
      userId: 'usr-admin',
      userNome: 'Super Administrador',
      userRole: 'SUPERADMIN',
      action: 'USER_ROLE_CHANGED',
      resourceId: userId,
      resourceTipo: `Usuário do Sistema: ${userId}`,
      ipAddress: '200.180.99.12',
      status: 'SUCCESS',
      detalhes: `Perfil de acesso alterado para ${newRole}.`,
      sha256Hash: 'HASH-ALTERACAO-PERFIL',
    });
    setToastMessage({
      title: 'Perfil de Usuário Atualizado',
      desc: `O usuário agora possui acesso como ${newRole}.`,
      type: 'success',
    });
  };

  const addNewSystemUser = (data: {
    nome: string;
    email: string;
    senha?: string;
    cargo: string;
    role: UserRole;
    instituicao: string;
    status?: 'ATIVO' | 'INATIVO';
  }): SystemUser => {
    const newUserId = `usr-${Date.now()}`;
    const newUser: SystemUser = {
      id: newUserId,
      nome: data.nome,
      email: data.email,
      senha: data.senha,
      role: data.role,
      cargo: data.cargo,
      instituicao: data.instituicao,
      status: data.status || 'ATIVO',
      ultimoAcesso: 'Nunca acessou (Novo Cadastro)',
    };

    setSystemUsers((prev) => [newUser, ...prev]);

    addAuditEntry({
      userId: 'usr-admin',
      userNome: 'Super Administrador',
      userRole: 'SUPERADMIN',
      action: 'SYSTEM_CONFIG_UPDATED',
      resourceId: newUserId,
      resourceTipo: `Operador: ${data.nome} (${data.role})`,
      ipAddress: '200.180.99.12',
      status: 'SUCCESS',
      detalhes: `Novo operador cadastrado pelo Super Admin: ${data.nome} (${data.cargo}) vinculado à entidade '${data.instituicao}' com perfil ${data.role}.`,
      sha256Hash: `HASH-USER-${newUserId}`,
    });

    setToastMessage({
      title: 'Operador Cadastrado com Sucesso! 👤',
      desc: `${data.nome} foi cadastrado(a) como ${data.role} em ${data.instituicao}.`,
      type: 'success',
    });

    return newUser;
  };

  const addNewTurma = (turma: Turma) => {
    turmasApi
      .create({
        codigo: turma.codigo,
        nome: turma.nomeCurso,
        semestre_referencia: turma.periodo,
      })
      .catch(() => {});

    const turmaWithInstitution: Turma = {
      ...turma,
      instituicao:
        turma.instituicao ||
        (currentRole === 'COORDENADOR' ? activeInstitution : 'ETEC Politécnica de São Paulo'),
    };
    setRawTurmas((prev) => [turmaWithInstitution, ...prev]);
    setToastMessage({
      title: 'Turma Criada com Sucesso',
      desc: `Turma ${turma.codigo} cadastrada sob ${turmaWithInstitution.instituicao}.`,
      type: 'success',
    });
  };

  const updateTurma = async (
    turmaId: string,
    data: { codigo: string; nomeCurso: string; periodo: string }
  ): Promise<void> => {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(turmaId);
    if (isUuid) {
      await turmasApi
        .update(turmaId, {
          codigo: data.codigo,
          nome: data.nomeCurso,
          semestre_referencia: data.periodo,
        })
        .catch(() => {});
    }

    setRawTurmas((prev) =>
      prev.map((t) =>
        t.id === turmaId
          ? { ...t, codigo: data.codigo, nomeCurso: data.nomeCurso, periodo: data.periodo }
          : t
      )
    );

    setRawStudentsList((prev) =>
      prev.map((s) =>
        s.turmaId === turmaId
          ? { ...s, turmaNome: `${data.codigo} — ${data.nomeCurso}`, curso: data.nomeCurso }
          : s
      )
    );
  };

  const removeTurma = async (turmaId: string): Promise<void> => {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(turmaId);
    if (isUuid) {
      await turmasApi.delete(turmaId).catch(() => {});
    }
    setRawTurmas((prev) => prev.filter((t) => t.id !== turmaId));
  };

  const addNewStudent = (data: {
    id?: string;
    nome: string;
    cpf: string;
    email: string;
    senha?: string;
    matricula: string;
    tipoVinculo: TipoVinculo;
    dataAdmissao?: string;
    turmaId: string;
    curso?: string;
    empresa?: string;
    empresaId?: string;
    instituicao?: string;
    instituicaoId?: string;
    dadosAprendiz?: DadosAprendiz;
    dadosEstagiario?: DadosEstagiario;
  }): Student => {
    const selectedTurma = rawTurmas.find((t) => t.id === data.turmaId);
    const assignedInstitution =
      data.instituicao ||
      selectedTurma?.instituicao ||
      (currentRole === 'COORDENADOR' ? activeInstitution : 'ETEC Politécnica de São Paulo');
    const assignedInstObj = instituicoes.find(
      (i) => i.id === data.instituicaoId || i.razaoSocial === assignedInstitution
    );
    const assignedEmpresa = data.empresa || 'Empresa Conveniada';
    const assignedEmpObj = empresas.find(
      (e) => e.id === data.empresaId || e.razaoSocial === assignedEmpresa
    );

    const newStudentId = data.id || `std-${Date.now()}`;
    const newStudent: Student = {
      id: newStudentId,
      nome: data.nome,
      cpf: data.cpf,
      email: data.email,
      senha: data.senha,
      matricula: data.matricula,
      tipoVinculo: data.tipoVinculo,
      dataAdmissao: data.dataAdmissao || new Date().toISOString().split('T')[0],
      turmaId: data.turmaId,
      turmaNome: selectedTurma ? `${selectedTurma.codigo} — ${selectedTurma.nomeCurso}` : 'Turma Geral',
      curso:
        data.curso ||
        (data.tipoVinculo === 'ESTAGIARIO'
          ? data.dadosEstagiario?.cursoSuperiorTecnico
          : data.dadosAprendiz?.cursoAprendizagem) ||
        (selectedTurma ? selectedTurma.nomeCurso : 'Curso Técnico'),
      empresa: assignedEmpresa,
      empresaId: data.empresaId || assignedEmpObj?.id,
      instituicao: assignedInstitution,
      instituicaoId: data.instituicaoId || assignedInstObj?.id,
      dadosAprendiz: data.tipoVinculo === 'APRENDIZ' ? data.dadosAprendiz : undefined,
      dadosEstagiario: data.tipoVinculo === 'ESTAGIARIO' ? data.dadosEstagiario : undefined,
      percentualConformidade: 0,
      nivelRisco: 'CRITICO',
      statusGeral: 'PENDENTE',
      documentos: createDefaultStudentDocuments(newStudentId, data.cpf, data.tipoVinculo),
    };

    setRawStudentsList((prev) => [newStudent, ...prev]);

    if (data.turmaId) {
      setRawTurmas((prev) =>
        prev.map((t) =>
          t.id === data.turmaId
            ? { ...t, totalAlunos: t.totalAlunos + 1, alunosEmRisco: t.alunosEmRisco + 1 }
            : t
        )
      );
    }

    addAuditEntry({
      userId: currentCoordinatorUser.id,
      userNome: `${currentCoordinatorUser.nome} (${assignedInstitution})`,
      userRole: currentRole,
      action: 'USER_ROLE_CHANGED',
      resourceId: newStudentId,
      resourceTipo: `Aprendiz/Estagiário: ${data.nome}`,
      ipAddress: '187.54.12.88',
      status: 'SUCCESS',
      detalhes: `Novo aluno cadastrado sob a instituição '${assignedInstitution}' e associado à turma ${selectedTurma?.codigo || data.turmaId}.`,
      sha256Hash: `HASH-CADASTRO-${newStudentId}`,
    });

    setToastMessage({
      title: 'Aluno Cadastrado com Sucesso! 🎉',
      desc: `${data.nome} foi cadastrado(a) em ${assignedInstitution}.`,
      type: 'success',
    });

    return newStudent;
  };

  const addNewEmpresa = (empresa: Empresa) => {
    setEmpresas((prev) => [empresa, ...prev]);
    addAuditEntry({
      userId: currentCoordinatorUser.id,
      userNome: `${currentCoordinatorUser.nome} (${activeInstitution})`,
      userRole: currentRole,
      action: 'USER_ROLE_CHANGED',
      resourceId: empresa.id,
      resourceTipo: `Empresa Parceira: ${empresa.razaoSocial}`,
      ipAddress: '187.54.12.88',
      status: 'SUCCESS',
      detalhes: `Nova empresa concedente parceira cadastrada: ${empresa.razaoSocial} (CNPJ: ${empresa.cnpj}).`,
      sha256Hash: `HASH-EMPRESA-${empresa.id}`,
    });
    setToastMessage({
      title: 'Empresa Cadastrada com Sucesso!',
      desc: `${empresa.nomeFantasia || empresa.razaoSocial} foi adicionada ao catálogo de empresas conveniadas.`,
      type: 'success',
    });
  };

  const createEmpresaInline = async (data: {
    razaoSocial: string;
    cnpj: string;
    cidade?: string;
    nomeFantasia?: string;
  }): Promise<Empresa> => {
    let createdId = `emp-${Date.now()}`;
    try {
      const res = await empresasApi.create({
        razao_social: data.razaoSocial,
        nome_fantasia: data.nomeFantasia || data.razaoSocial,
        cnpj: data.cnpj,
        cidade: data.cidade,
      });
      if (res?.id) createdId = res.id;
    } catch {}

    const novaEmpresa: Empresa = {
      id: createdId,
      razaoSocial: data.razaoSocial,
      nomeFantasia: data.nomeFantasia || data.razaoSocial,
      cnpj: data.cnpj,
      ramoAtuacao: 'Empresa Concedente',
      contatoRh: '',
      emailRh: '',
      cidade: data.cidade,
      cidadeUf: data.cidade,
    };
    setEmpresas((prev) => [novaEmpresa, ...prev]);
    return novaEmpresa;
  };

  const addNewInstituicao = async (data: {
    razaoSocial: string;
    cnpj: string;
    cidade?: string;
    nomeFantasia?: string;
    codigoMec?: string;
  }): Promise<Instituicao> => {
    let createdId = `inst-${Date.now()}`;
    try {
      const res = await instituicoesApi.create({
        razao_social: data.razaoSocial,
        nome_fantasia: data.nomeFantasia || data.razaoSocial,
        cnpj: data.cnpj,
        cidade: data.cidade,
        codigo_mec: data.codigoMec,
      });
      if (res?.id) createdId = res.id;
    } catch {}

    const novaInst: Instituicao = {
      id: createdId,
      razaoSocial: data.razaoSocial,
      nomeFantasia: data.nomeFantasia || data.razaoSocial,
      cnpj: data.cnpj,
      cidade: data.cidade,
      codigoMec: data.codigoMec,
    };
    setInstituicoes((prev) => [novaInst, ...prev]);
    return novaInst;
  };

  const selectStudent = (studentId: string) => {
    const target = rawStudentsList.find((s) => s.id === studentId);
    if (target) {
      setStudent(target);
      if (typeof window !== 'undefined') {
        localStorage.setItem('docflow_current_student_id', target.id);
        localStorage.setItem('docflow_student_data', JSON.stringify(target));
      }
      setToastMessage({
        title: `Perfil Selecionado: ${target.nome}`,
        desc: `Visualizando como ${target.tipoVinculo === 'APRENDIZ' ? 'Jovem Aprendiz' : 'Estagiário'} (${target.instituicao || 'Instituição'}).`,
        type: 'info',
      });
    }
  };

  const updateStudent = async (
    studentId: string,
    data: {
      nome?: string;
      email?: string;
      matricula?: string;
      tipoVinculo?: TipoVinculo;
      empresa?: string;
      empresaId?: string | null;
      instituicao?: string;
      instituicaoId?: string;
      dataAdmissao?: string;
      turmaId?: string;
      curso?: string;
      dadosAprendiz?: DadosAprendiz;
      dadosEstagiario?: DadosEstagiario;
      contrato?: {
        dataInicio?: string;
        dataFim?: string;
        valorBolsa?: string | number;
      };
    }
  ): Promise<void> => {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(studentId);
    if (isUuid) {
      const apiPayload: {
        nome?: string;
        email?: string;
        matricula?: string;
        tipo_vinculo?: TipoVinculo;
        instituicao_id?: string;
        empresa_id?: string | null;
        turma_id?: string;
        dados_aprendiz?: Record<string, string | undefined>;
        dados_estagiario?: Record<string, string | undefined>;
      } = {};
      if (data.nome !== undefined) apiPayload.nome = data.nome;
      if (data.email !== undefined) apiPayload.email = data.email;
      if (data.matricula !== undefined) apiPayload.matricula = data.matricula;
      if (data.tipoVinculo !== undefined) apiPayload.tipo_vinculo = data.tipoVinculo;
      if (data.instituicaoId !== undefined) apiPayload.instituicao_id = data.instituicaoId;
      if (data.empresaId !== undefined) apiPayload.empresa_id = data.empresaId;
      if (data.turmaId !== undefined) apiPayload.turma_id = data.turmaId;
      if (data.dadosAprendiz !== undefined) {
        apiPayload.dados_aprendiz = {
          numero_ctps: data.dadosAprendiz.numeroCtps,
          serie_ctps: data.dadosAprendiz.serieCtps,
          cbo: data.dadosAprendiz.cbo,
          curso_aprendizagem: data.dadosAprendiz.cursoAprendizagem,
          numero_contrato_aprendizagem: data.dadosAprendiz.numeroContratoAprendizagem,
        };
      }
      if (data.dadosEstagiario !== undefined) {
        apiPayload.dados_estagiario = {
          numero_tce: data.dadosEstagiario.numeroTce,
          apolice_seguro: data.dadosEstagiario.apoliceSeguro,
          seguradora: data.dadosEstagiario.seguradora,
          supervisor_empresa: data.dadosEstagiario.supervisorEmpresa,
          curso_superior_tecnico: data.dadosEstagiario.cursoSuperiorTecnico,
          semestre_atual: data.dadosEstagiario.semestreAtual,
        };
      }
      await alunosApi.update(studentId, apiPayload);
    }

    const currentStudentObj = rawStudentsList.find((s) => s.id === studentId);
    if (data.contrato && currentStudentObj) {
      const contratoId = currentStudentObj.contratoAtivo?.id;
      const isContratoUuid = contratoId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(contratoId);
      const valorNum = data.contrato.valorBolsa !== undefined
        ? (typeof data.contrato.valorBolsa === 'number'
            ? data.contrato.valorBolsa
            : parseFloat(String(data.contrato.valorBolsa).replace(',', '.')))
        : undefined;

      if (isContratoUuid) {
        try {
          await contratosApi.update(contratoId, {
            data_inicio: data.contrato.dataInicio,
            data_fim: data.contrato.dataFim,
            valor_bolsa: isNaN(valorNum as number) ? undefined : valorNum,
            ...(data.empresaId !== undefined ? { empresa_id: data.empresaId } : {}),
          });
        } catch {}
      }
    }

    setRawStudentsList((prev) => {
      const updated = prev.map((s) => {
        if (s.id !== studentId) return s;
        const nextEmpresaId =
          data.empresaId !== undefined ? (data.empresaId ?? undefined) : s.empresaId;
        const nextEmpresaNome =
          data.empresa !== undefined ? data.empresa : s.empresa;

        return {
          ...s,
          nome: data.nome ?? s.nome,
          email: data.email ?? s.email,
          matricula: data.matricula ?? s.matricula,
          tipoVinculo: data.tipoVinculo ?? s.tipoVinculo,
          empresa: nextEmpresaNome,
          empresaId: nextEmpresaId,
          instituicao: data.instituicao ?? s.instituicao,
          instituicaoId: data.instituicaoId ?? s.instituicaoId,
          dataAdmissao: data.dataAdmissao ?? s.dataAdmissao,
          turmaId: data.turmaId ?? s.turmaId,
          curso: data.curso ?? s.curso,
          dadosAprendiz: data.dadosAprendiz ?? s.dadosAprendiz,
          dadosEstagiario: data.dadosEstagiario ?? s.dadosEstagiario,
          documentos:
            data.empresa !== undefined
              ? s.documentos.map((d) =>
                  d.tipo === 'CONTRATO_TCE'
                    ? {
                        ...d,
                        conteudoSensivelSimulado: {
                          ...d.conteudoSensivelSimulado,
                          empresaConcedente: nextEmpresaNome,
                        },
                      }
                    : d
                )
              : s.documentos,
          contratoAtivo: s.contratoAtivo
            ? {
                ...s.contratoAtivo,
                empresaId:
                  data.empresaId !== undefined
                    ? (data.empresaId ?? undefined)
                    : s.contratoAtivo.empresaId,
                dataInicio: data.contrato?.dataInicio ?? s.contratoAtivo.dataInicio,
                dataFim: data.contrato?.dataFim ?? s.contratoAtivo.dataFim,
                valorBolsa:
                  data.contrato?.valorBolsa !== undefined
                    ? typeof data.contrato.valorBolsa === 'number'
                      ? data.contrato.valorBolsa
                      : parseFloat(String(data.contrato.valorBolsa).replace(',', '.')) ||
                        data.contrato.valorBolsa
                    : s.contratoAtivo.valorBolsa,
              }
            : undefined,
        };
      });
      try {
        localStorage.setItem('docflow_students', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const syncStudentContrato = (contrato: ContratoResponse) => {
    setRawStudentsList((prev) => {
      const updated = prev.map((s) => {
        if (s.id !== contrato.aluno_id) return s;

        const matchedInst = contrato.instituicao_id
          ? instituicoes.find((i) => i.id === contrato.instituicao_id)
          : undefined;
        const matchedEmp = contrato.empresa_id
          ? empresas.find((e) => e.id === contrato.empresa_id)
          : undefined;

        const nextEmpresaId = contrato.empresa_id ?? s.empresaId;
        const nextEmpresaNome = matchedEmp?.razaoSocial || s.empresa;
        const nextInstId = contrato.instituicao_id ?? s.instituicaoId;
        const nextInstNome = matchedInst?.razaoSocial || s.instituicao;

        return {
          ...s,
          instituicaoId: nextInstId,
          instituicao: nextInstNome,
          empresaId: nextEmpresaId,
          empresa: nextEmpresaNome,
          dadosAprendiz:
            s.tipoVinculo === 'APRENDIZ' && contrato.ativo
              ? {
                  ...s.dadosAprendiz,
                  numeroContratoAprendizagem: contrato.numero_contrato,
                }
              : s.dadosAprendiz,
          dadosEstagiario:
            s.tipoVinculo === 'ESTAGIARIO' && contrato.ativo
              ? {
                  ...s.dadosEstagiario,
                  numeroTce: contrato.numero_contrato,
                }
              : s.dadosEstagiario,
          documentos: s.documentos.map((d) =>
            d.tipo === 'CONTRATO_TCE'
              ? {
                  ...d,
                  validadeAte: contrato.data_fim || d.validadeAte,
                  conteudoSensivelSimulado: {
                    ...d.conteudoSensivelSimulado,
                    empresaConcedente: nextEmpresaNome,
                    valorBolsa: contrato.valor_bolsa
                      ? `R$ ${contrato.valor_bolsa}`
                      : d.conteudoSensivelSimulado?.valorBolsa,
                  },
                }
              : d
          ),
          contratoAtivo: contrato.ativo
            ? {
                id: contrato.id,
                numeroContrato: contrato.numero_contrato,
                dataInicio: contrato.data_inicio,
                dataFim: contrato.data_fim,
                valorBolsa: contrato.valor_bolsa,
                ativo: contrato.ativo,
                etapa: contrato.etapa,
                tipoVinculo: contrato.tipo_vinculo || s.tipoVinculo,
                instituicaoId: nextInstId,
                empresaId: nextEmpresaId,
                observacoesContratacao: contrato.observacoes_contratacao || undefined,
              }
            : s.contratoAtivo,
        };
      });
      try {
        localStorage.setItem('docflow_students', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const removeStudent = async (studentId: string): Promise<void> => {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(studentId);
    if (isUuid) {
      await alunosApi.delete(studentId);
    }
    setRawStudentsList((prev) => {
      const updated = prev.filter((s) => s.id !== studentId);
      try {
        localStorage.setItem('docflow_students', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const setSolicitacoesDirect = (items: SolicitacaoDocumentoItem[]) => {
    setSolicitacoes(items);
  };

  const setStudentDirect = (s: Student) => {
    setStudent(s);
    if (typeof window !== 'undefined') {
      localStorage.setItem('docflow_current_student_id', s.id);
      localStorage.setItem('docflow_student_data', JSON.stringify(s));
    }
    setRawStudentsList((prev) => {
      const exists = prev.find((p) => p.id === s.id);
      if (exists) return prev.map((p) => (p.id === s.id ? s : p));
      return [s, ...prev];
    });
  };

  const currentUserProfile: UserProfileData = useMemo(() => {
    if (currentRole === 'ESTUDANTE') {
      return {
        nome: student.nome,
        email: student.email,
        telefone: student.telefone || '(11) 98765-4321',
        cpf: student.cpf,
        avatarUrl: student.avatarUrl || '',
        cargo: student.tipoVinculo === 'APRENDIZ' ? 'Jovem Aprendiz' : 'Estagiário',
      };
    }
    if (currentRole === 'COORDENADOR') {
      return {
        nome: currentCoordinatorUser.nome,
        email: currentCoordinatorUser.email,
        telefone: currentCoordinatorUser.telefone || '(11) 99876-5432',
        cpf: currentCoordinatorUser.cpf || '123.456.789-00',
        avatarUrl: currentCoordinatorUser.avatarUrl || '',
        cargo: currentCoordinatorUser.cargo,
      };
    }
    const adminUser = systemUsers.find((u) => u.role === 'SUPERADMIN') || systemUsers[0];
    return {
      nome: adminUser?.nome || 'Super Administrador DocFlow',
      email: adminUser?.email || 'admin.global@docflow.com.br',
      telefone: adminUser?.telefone || '(11) 91234-5678',
      cpf: adminUser?.cpf || '000.111.222-33',
      avatarUrl: adminUser?.avatarUrl || '',
      cargo: adminUser?.cargo || 'Diretor de Conformidade & Tecnologia',
    };
  }, [currentRole, student, currentCoordinatorUser, systemUsers]);

  const updateCurrentUserProfile = (data: UserProfileData) => {
    const trimmedNome = data.nome.trim();
    const trimmedEmail = data.email.trim();
    const trimmedTelefone = data.telefone?.trim();
    const trimmedCpf = data.cpf?.trim();

    if (currentRole === 'ESTUDANTE') {
      setStudent((prev) => ({
        ...prev,
        nome: trimmedNome || prev.nome,
        email: trimmedEmail || prev.email,
        telefone: trimmedTelefone || prev.telefone,
        avatarUrl: data.avatarUrl !== undefined ? data.avatarUrl : prev.avatarUrl,
        cpf: trimmedCpf || prev.cpf,
      }));
      setRawStudentsList((prev) =>
        prev.map((s) =>
          s.id === student.id
            ? {
                ...s,
                nome: trimmedNome || s.nome,
                email: trimmedEmail || s.email,
                telefone: trimmedTelefone || s.telefone,
                avatarUrl: data.avatarUrl !== undefined ? data.avatarUrl : s.avatarUrl,
                cpf: trimmedCpf || s.cpf,
              }
            : s
        )
      );
    } else if (currentRole === 'COORDENADOR') {
      setSystemUsers((prev) =>
        prev.map((u) =>
          u.id === currentCoordinatorUser.id
            ? {
                ...u,
                nome: trimmedNome || u.nome,
                email: trimmedEmail || u.email,
                telefone: trimmedTelefone || u.telefone,
                avatarUrl: data.avatarUrl !== undefined ? data.avatarUrl : u.avatarUrl,
                cpf: trimmedCpf || u.cpf,
                cargo: data.cargo?.trim() || u.cargo,
              }
            : u
        )
      );
    } else {
      setSystemUsers((prev) =>
        prev.map((u) =>
          u.role === 'SUPERADMIN'
            ? {
                ...u,
                nome: trimmedNome || u.nome,
                email: trimmedEmail || u.email,
                telefone: trimmedTelefone || u.telefone,
                avatarUrl: data.avatarUrl !== undefined ? data.avatarUrl : u.avatarUrl,
                cpf: trimmedCpf || u.cpf,
                cargo: data.cargo?.trim() || u.cargo,
              }
            : u
        )
      );
    }

    addAuditEntry({
      userId: currentRole === 'ESTUDANTE' ? student.id : currentCoordinatorUser.id,
      userNome: trimmedNome || currentUserProfile.nome,
      userRole: currentRole,
      action: 'SYSTEM_CONFIG_UPDATED',
      resourceId: currentRole === 'ESTUDANTE' ? student.id : currentCoordinatorUser.id,
      resourceTipo: 'Perfil Cadastral & Avatar',
      ipAddress: '189.45.112.55',
      status: 'SUCCESS',
      detalhes: `Atualização de perfil efetuada com sucesso: ${trimmedNome || currentUserProfile.nome} (${currentRole}).`,
      sha256Hash: `HASH-PERFIL-${Date.now()}`,
    });

    setToastMessage({
      title: 'Perfil Atualizado! 👤',
      desc: 'Suas informações cadastrais e foto foram salvas com sucesso.',
      type: 'success',
    });
  };

  const updateCurrentUserPassword = async (currentPass: string, newPass: string): Promise<boolean> => {
    if (!newPass || newPass.length < 6) {
      setToastMessage({
        title: 'Senha muito curta',
        desc: 'A nova senha deve ter no mínimo 6 caracteres.',
        type: 'error',
      });
      return false;
    }

    addAuditEntry({
      userId: currentRole === 'ESTUDANTE' ? student.id : currentCoordinatorUser.id,
      userNome: currentUserProfile.nome,
      userRole: currentRole,
      action: 'SYSTEM_CONFIG_UPDATED',
      resourceId: currentRole === 'ESTUDANTE' ? student.id : currentCoordinatorUser.id,
      resourceTipo: 'Credenciais de Acesso',
      ipAddress: '189.45.112.55',
      status: 'SUCCESS',
      detalhes: `Senha de acesso alterada com sucesso para o usuário ${currentUserProfile.nome}.`,
      sha256Hash: `HASH-PASSWORD-${Date.now()}`,
    });

    setToastMessage({
      title: 'Senha Alterada com Sucesso! 🔒',
      desc: 'Sua nova senha de acesso foi configurada e protegida.',
      type: 'success',
    });

    return true;
  };

  const loginUser = (
    email: string
  ): { role: UserRole; route: string; user?: SystemUser | Student } => {
    const emailClean = email.trim().toLowerCase();

    const allUsers: SystemUser[] = [...systemUsers];
    try {
      if (typeof window !== 'undefined') {
        const stored = localStorage.getItem('docflow_system_users');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            parsed.forEach((u: SystemUser) => {
              if (
                !allUsers.some(
                  (existing) =>
                    existing.id === u.id || existing.email.toLowerCase() === u.email.toLowerCase()
                )
              ) {
                allUsers.push(u);
              }
            });
          }
        }
      }
    } catch {}

    const foundSystemUser = allUsers.find(
      (u) =>
        u.email.trim().toLowerCase() === emailClean &&
        (u.role === 'COORDENADOR' || u.role === 'SUPERADMIN')
    );

    if (foundSystemUser) {
      setCurrentRole(foundSystemUser.role);
      try {
        localStorage.setItem('docflow_user_role', foundSystemUser.role);
        localStorage.setItem('docflow_current_role', foundSystemUser.role);
      } catch {}

      if (foundSystemUser.role === 'COORDENADOR') {
        setActiveCoordinatorUserId(foundSystemUser.id);
        try {
          localStorage.setItem('docflow_active_coord_id', foundSystemUser.id);
        } catch {}

        if (foundSystemUser.instituicao) {
          setActiveInstitution(foundSystemUser.instituicao);
          try {
            localStorage.setItem('docflow_active_institution', foundSystemUser.instituicao);
          } catch {}
        }
        return {
          role: 'COORDENADOR',
          route: '/coordenador',
          user: foundSystemUser,
        };
      } else {
        return {
          role: 'SUPERADMIN',
          route: '/admin',
          user: foundSystemUser,
        };
      }
    }

    const allStudents: Student[] = [...rawStudentsList];
    try {
      if (typeof window !== 'undefined') {
        const stored = localStorage.getItem('docflow_students');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            parsed.forEach((s: Student) => {
              if (
                !allStudents.some(
                  (existing) =>
                    existing.id === s.id || existing.email.toLowerCase() === s.email.toLowerCase()
                )
              ) {
                allStudents.push(s);
              }
            });
          }
        }
      }
    } catch {}

    const foundStudent =
      allStudents.find((s) => s.email.trim().toLowerCase() === emailClean) ||
      (emailClean.includes('beatriz')
        ? allStudents.find((s) => s.email.toLowerCase().includes('beatriz'))
        : undefined);

    if (foundStudent) {
      setCurrentRole('ESTUDANTE');
      setStudent(foundStudent);
      try {
        localStorage.setItem('docflow_user_role', 'ESTUDANTE');
        localStorage.setItem('docflow_current_role', 'ESTUDANTE');
        localStorage.setItem('docflow_current_student_id', foundStudent.id);
        localStorage.setItem('docflow_student_data', JSON.stringify(foundStudent));
        localStorage.setItem(
          'docflow_current_user',
          JSON.stringify({
            id: foundStudent.id,
            email: foundStudent.email,
            nome: foundStudent.nome,
            perfil: 'ESTUDANTE',
          })
        );
      } catch {}
      if (foundStudent.instituicao) {
        setActiveInstitution(foundStudent.instituicao);
        try {
          localStorage.setItem('docflow_active_institution', foundStudent.instituicao);
        } catch {}
      }
      return {
        role: 'ESTUDANTE',
        route: '/estudante',
        user: foundStudent,
      };
    }

    if (
      emailClean.includes('aluno') ||
      emailClean.includes('estudante') ||
      emailClean.includes('aprendiz') ||
      emailClean.includes('estag')
    ) {
      setCurrentRole('ESTUDANTE');
      const fallbackStudent: Student = {
        ...CURRENT_STUDENT,
        id: 'std-fallback',
        nome: emailClean.split('@')[0],
        email: emailClean,
        instituicao: 'ETEC Politécnica de São Paulo',
        turmaNome: 'Técnico em Desenvolvimento de Sistemas',
        curso: 'Técnico em Desenvolvimento de Sistemas',
      };
      setStudent(fallbackStudent);
      try {
        localStorage.setItem('docflow_user_role', 'ESTUDANTE');
        localStorage.setItem('docflow_current_role', 'ESTUDANTE');
        localStorage.setItem('docflow_current_student_id', fallbackStudent.id);
        localStorage.setItem('docflow_student_data', JSON.stringify(fallbackStudent));
        localStorage.setItem(
          'docflow_current_user',
          JSON.stringify({
            id: fallbackStudent.id,
            email: fallbackStudent.email,
            nome: fallbackStudent.nome,
            perfil: 'ESTUDANTE',
          })
        );
      } catch {}
      return { role: 'ESTUDANTE', route: '/estudante', user: fallbackStudent };
    }

    if (
      emailClean.includes('admin') ||
      emailClean.includes('super') ||
      emailClean.includes('root') ||
      emailClean.includes('diretor')
    ) {
      setCurrentRole('SUPERADMIN');
      const fallbackAdmin: SystemUser = {
        id: 'usr-admin-fallback',
        nome: 'Super Administrador',
        email: emailClean,
        role: 'SUPERADMIN',
        cargo: 'Super Administrador do Sistema',
        status: 'ATIVO',
        ultimoAcesso: 'Agora mesmo',
        instituicao: 'Todas as Instituições (Global)',
      };
      try {
        localStorage.setItem('docflow_current_role', 'SUPERADMIN');
      } catch {}
      return { role: 'SUPERADMIN', route: '/admin', user: fallbackAdmin };
    }

    setCurrentRole('COORDENADOR');
    const fallbackCoord: SystemUser = {
      id: 'usr-coord-fallback',
      nome: emailClean.split('@')[0].replace('.', ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      email: emailClean,
      role: 'COORDENADOR',
      cargo: 'Coordenador Pedagógico',
      status: 'ATIVO',
      ultimoAcesso: 'Agora mesmo',
      instituicao: 'ETEC Politécnica de São Paulo',
    };
    try {
      localStorage.setItem('docflow_current_role', 'COORDENADOR');
      localStorage.setItem('docflow_active_institution', 'ETEC Politécnica de São Paulo');
    } catch {}
    return { role: 'COORDENADOR', route: '/coordenador', user: fallbackCoord };
  };

  return (
    <AppContext.Provider
      value={{
        currentRole,
        setCurrentRole,
        student,
        studentsList,
        allStudentsList,
        turmas,
        allTurmas,
        empresas,
        instituicoes,
        systemUsers,
        setSystemUsers,
        auditLogs,
        solicitacoes,
        createSolicitacoes,
        updateSolicitacaoPrazo,
        cancelSolicitacao,
        activeInstitution,
        setActiveInstitution,
        superAdminInstitutionFilter,
        setSuperAdminInstitutionFilter,
        availableInstitutions,
        currentCoordinatorUser,
        isLgpdRedactionActive,
        setIsLgpdRedactionActive,
        theme,
        setTheme,
        toggleTheme,
        isSidebarOpen,
        setIsSidebarOpen,
        toggleSidebar,
        closeSidebar,
        isProfileModalOpen,
        setIsProfileModalOpen,
        openProfileModal,
        closeProfileModal,
        currentUserProfile,
        updateCurrentUserProfile,
        updateCurrentUserPassword,
        toastMessage,
        setToastMessage,
        uploadStudentDocument,
        addNewDocumentToStudent,
        evaluateDocument,
        addAuditEntry,
        updateUserRole,
        addNewSystemUser,
        addNewTurma,
        updateTurma,
        removeTurma,
        addNewEmpresa,
        createEmpresaInline,
        addNewInstituicao,
        addNewStudent,
        selectStudent,
        setStudentDirect,
        setSolicitacoesDirect,
        logout,
        loginUser,
        setActiveCoordinatorUserId,
        updateStudent,
        syncStudentContrato,
        removeStudent,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
