import { isPublicAuthRoute } from '@/shared/config/navigation';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === 'production'
    ? 'https://docflow-lesl.onrender.com/api/v1'
    : 'http://localhost:8000/api/v1');

export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('docflow_access_token');
}

export function setAuthToken(token: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem('docflow_access_token', token);
}

export function clearAuthSession(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('docflow_access_token');
  localStorage.removeItem('docflow_tenant_id');
  localStorage.removeItem('docflow_current_user');
  localStorage.removeItem('docflow_user_role');
  localStorage.removeItem('docflow_current_role');
  localStorage.removeItem('docflow_current_student_id');
  localStorage.removeItem('docflow_student_data');
}

export function getTenantId(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('docflow_tenant_id') || '6a7eb67b-bddc-4ad1-8898-0106ff268ed5';
}

export function setTenantId(tenantId: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem('docflow_tenant_id', tenantId);
}

export interface AuthUserResponse {
  id: string;
  email: string;
  nome: string;
  perfil: string;
  tenant_id: string;
  instituicao_id?: string | null;
  empresa_id?: string | null;
  avatar_path?: string | null;
  ativo: boolean;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  user: AuthUserResponse;
}

export interface DocumentoResponse {
  id: string;
  tenant_id: string;
  aluno_id: string;
  contrato_id?: string | null;
  solicitacao_id?: string | null;
  fase_contrato?: 'CONTRATACAO' | 'DURANTE_CONTRATO';
  tipo: string;
  storage_path: string;
  file_hash: string;
  mime_type: string;
  tamanho_bytes: number;
  status: string;
  data_validade?: string | null;
  justificativa_recusa?: string | null;
  validado_por_user_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TurmaResponse {
  id: string;
  tenant_id: string;
  nome: string;
  codigo: string;
  semestre_referencia?: string;
  ano_letivo?: number;
  instituicao_id?: string | null;
  ativo: boolean;
}

export interface ConformidadeResponse {
  turma_id: string;
  codigo?: string;
  nome?: string;
  nome_turma?: string;
  total_alunos: number;
  alunos_regulares: number;
  alunos_em_risco: number;
  percentual_conformidade?: number;
  taxa_conformidade_percentual?: number;
}

export interface DadosAprendizApi {
  numero_ctps?: string | null;
  serie_ctps?: string | null;
  cbo?: string | null;
  curso_aprendizagem?: string | null;
  numero_contrato_aprendizagem?: string | null;
}

export interface DadosEstagiarioApi {
  numero_tce?: string | null;
  apolice_seguro?: string | null;
  seguradora?: string | null;
  supervisor_empresa?: string | null;
  curso_superior_tecnico?: string | null;
  semestre_atual?: string | null;
}

export interface AlunoResponse {
  id: string;
  tenant_id: string;
  nome: string;
  cpf: string;
  email: string;
  matricula: string;
  tipo_vinculo?: 'APRENDIZ' | 'ESTAGIARIO';
  status: string;
  turma_id?: string | null;
  instituicao_id?: string | null;
  empresa_id?: string | null;
  avatar_path?: string | null;
  dados_aprendiz?: DadosAprendizApi | null;
  dados_estagiario?: DadosEstagiarioApi | null;
  ativo: boolean;
}

export interface InstituicaoResponse {
  id: string;
  tenant_id: string;
  razao_social: string;
  nome_fantasia?: string | null;
  cnpj: string;
  cidade?: string | null;
  codigo_mec?: string | null;
  ativo: boolean;
}

export interface EmpresaResponse {
  id: string;
  tenant_id: string;
  razao_social: string;
  nome_fantasia?: string | null;
  cnpj: string;
  cidade?: string | null;
  ramo_atividade?: string | null;
  ativo: boolean;
}

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

function translateApiErrorMessage(msg: string): string {
  const lower = msg.toLowerCase();
  if (
    lower.includes('not a valid email address') ||
    lower.includes('must have an @-sign') ||
    lower.includes('special-use or reserved name')
  ) {
    return 'Informe um endereço de e-mail válido.';
  }
  if (lower.includes('field required')) {
    return 'Campo obrigatório não preenchido.';
  }
  if (lower.includes('string should have at least')) {
    return 'O valor informado é muito curto.';
  }
  return msg;
}

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${API_BASE_URL}${cleanEndpoint}`;

  const headers = new Headers(options.headers || {});

  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const token = getAuthToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const tenantId = getTenantId();
  if (tenantId && !headers.has('X-Tenant-ID')) {
    headers.set('X-Tenant-ID', tenantId);
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    clearAuthSession();
    if (
      typeof window !== 'undefined' &&
      !isPublicAuthRoute(window.location.pathname)
    ) {
      window.location.href = '/login';
    }
  }

  if (!response.ok) {
    let errorDetail = 'Erro na requisição';
    let errorData: unknown = null;
    try {
      errorData = await response.json();
      if (typeof errorData === 'object' && errorData !== null && 'detail' in errorData) {
        const detail = (errorData as { detail: unknown }).detail;
        if (typeof detail === 'string') {
          errorDetail = translateApiErrorMessage(detail);
        } else if (Array.isArray(detail)) {
          const translated = detail
            .map((err) =>
              typeof err === 'object' && err !== null && 'msg' in err
                ? translateApiErrorMessage(String(err.msg))
                : translateApiErrorMessage(String(err))
            );
          errorDetail = Array.from(new Set(translated)).join(' ');
        }
      }
    } catch {
      errorDetail = response.statusText || errorDetail;
    }
    throw new ApiError(errorDetail, response.status, errorData);
  }

  if (response.status === 204) {
    return {} as T;
  }

  return response.json();
}

export const authApi = {
  login: async (email: string, senha: string): Promise<LoginResponse> => {
    return apiRequest<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, senha }),
    });
  },
  register: async (payload: {
    tenant_id: string;
    email: string;
    nome: string;
    perfil: string;
    senha?: string;
    instituicao_id?: string | null;
    empresa_id?: string | null;
  }): Promise<AuthUserResponse> => {
    return apiRequest<AuthUserResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateUser: async (
    userId: string,
    payload: {
      nome?: string;
      perfil?: string;
      instituicao_id?: string | null;
      empresa_id?: string | null;
      ativo?: boolean;
    }
  ): Promise<AuthUserResponse> => {
    return apiRequest<AuthUserResponse>(`/auth/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  deleteUser: async (userId: string): Promise<void> => {
    await apiRequest<Record<string, never>>(`/auth/users/${userId}`, {
      method: 'DELETE',
    });
  },
  getMe: async (): Promise<AuthUserResponse> => {
    return apiRequest<AuthUserResponse>('/auth/me');
  },
  listUsers: async (): Promise<AuthUserResponse[]> => {
    return apiRequest<AuthUserResponse[]>('/auth/users');
  },
  uploadAvatar: async (file: File): Promise<AuthUserResponse> => {
    const formData = new FormData();
    formData.append('file', file);
    return apiRequest<AuthUserResponse>('/auth/me/avatar', {
      method: 'POST',
      body: formData,
    });
  },
  getAvatarUrl: async (): Promise<{ avatar_url: string }> => {
    return apiRequest<{ avatar_url: string }>('/auth/me/avatar-url');
  },
  updateMe: async (payload: { nome?: string }): Promise<AuthUserResponse> => {
    return apiRequest<AuthUserResponse>('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  changePassword: async (
    senha_atual: string,
    nova_senha: string
  ): Promise<{ message: string }> => {
    return apiRequest<{ message: string }>('/auth/me/password', {
      method: 'POST',
      body: JSON.stringify({ senha_atual, nova_senha }),
    });
  },
  forgotPassword: async (email: string): Promise<{ message: string }> => {
    return apiRequest<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },
};

export const documentosApi = {
  listAll: async (skip = 0, limit = 100): Promise<DocumentoResponse[]> => {
    return apiRequest<DocumentoResponse[]>(`/documentos?skip=${skip}&limit=${limit}`);
  },
  listByAluno: async (alunoId: string): Promise<DocumentoResponse[]> => {
    return apiRequest<DocumentoResponse[]>(`/documentos/aluno/${alunoId}`);
  },
  upload: async (formData: FormData): Promise<DocumentoResponse> => {
    return apiRequest<DocumentoResponse>('/documentos/upload', {
      method: 'POST',
      body: formData,
    });
  },
  getDownloadUrl: async (
    docId: string,
    redacted = true
  ): Promise<{ download_url: string; redacted?: boolean }> => {
    return apiRequest<{ download_url: string; redacted?: boolean }>(
      `/documentos/${docId}/download-url?redacted=${redacted}`
    );
  },
  delete: async (docId: string): Promise<{ message: string }> => {
    return apiRequest<{ message: string }>(`/documentos/${docId}`, {
      method: 'DELETE',
    });
  },
  validate: async (
    docId: string,
    payload: {
      status: string;
      justificativa_recusa?: string;
      validado_por_user_id?: string;
    }
  ): Promise<DocumentoResponse> => {
    return apiRequest<DocumentoResponse>(`/documentos/${docId}/validate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};

export interface HealthConnectionsResponse {
  status: 'healthy' | 'degraded' | 'unhealthy';
  database: {
    connected: boolean;
    latency_ms: number;
    provider: string;
  };
  auth: {
    connected: boolean;
    provider: string;
  };
  storage: {
    connected: boolean;
    bucket: string;
    provider: string;
  };
}

export const healthApi = {
  checkConnections: async (): Promise<HealthConnectionsResponse> => {
    return apiRequest<HealthConnectionsResponse>('/health/connections');
  },
};

export const turmasApi = {
  list: async (skip = 0, limit = 100): Promise<TurmaResponse[]> => {
    return apiRequest<TurmaResponse[]>(`/turmas?skip=${skip}&limit=${limit}`);
  },
  getConformidade: async (turmaId: string): Promise<ConformidadeResponse> => {
    return apiRequest<ConformidadeResponse>(`/turmas/${turmaId}/conformidade`);
  },
  create: async (payload: {
    codigo: string;
    nome: string;
    semestre_referencia?: string;
    instituicao_id?: string;
  }): Promise<TurmaResponse> => {
    return apiRequest<TurmaResponse>('/turmas', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  update: async (
    turmaId: string,
    payload: {
      codigo?: string;
      nome?: string;
      semestre_referencia?: string;
    }
  ): Promise<TurmaResponse> => {
    return apiRequest<TurmaResponse>(`/turmas/${turmaId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  delete: async (turmaId: string): Promise<void> => {
    await apiRequest<void>(`/turmas/${turmaId}`, {
      method: 'DELETE',
    });
  },
};

export const instituicoesApi = {
  list: async (skip = 0, limit = 100): Promise<InstituicaoResponse[]> => {
    return apiRequest<InstituicaoResponse[]>(`/instituicoes?skip=${skip}&limit=${limit}`);
  },
  create: async (payload: {
    razao_social: string;
    nome_fantasia?: string;
    cnpj: string;
    cidade?: string;
    codigo_mec?: string;
  }): Promise<InstituicaoResponse> => {
    return apiRequest<InstituicaoResponse>('/instituicoes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};

export const empresasApi = {
  list: async (skip = 0, limit = 100): Promise<EmpresaResponse[]> => {
    return apiRequest<EmpresaResponse[]>(`/empresas?skip=${skip}&limit=${limit}`);
  },
  create: async (payload: {
    razao_social: string;
    nome_fantasia?: string;
    cnpj: string;
    cidade?: string;
    ramo_atividade?: string;
  }): Promise<EmpresaResponse> => {
    return apiRequest<EmpresaResponse>('/empresas', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  update: async (
    empresaId: string,
    payload: {
      razao_social?: string;
      nome_fantasia?: string;
      cnpj?: string;
      cidade?: string;
      ramo_atividade?: string;
    }
  ): Promise<EmpresaResponse> => {
    return apiRequest<EmpresaResponse>(`/empresas/${empresaId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  delete: async (empresaId: string): Promise<void> => {
    await apiRequest<Record<string, never>>(`/empresas/${empresaId}`, {
      method: 'DELETE',
    });
  },
};

export const alunosApi = {
  list: async (skip = 0, limit = 100): Promise<AlunoResponse[]> => {
    return apiRequest<AlunoResponse[]>(`/alunos?skip=${skip}&limit=${limit}`);
  },
  getById: async (alunoId: string): Promise<AlunoResponse> => {
    return apiRequest<AlunoResponse>(`/alunos/${alunoId}`);
  },
  create: async (payload: {
    nome: string;
    cpf: string;
    email: string;
    matricula: string;
    tipo_vinculo?: 'APRENDIZ' | 'ESTAGIARIO';
    status?: string;
    turma_id?: string;
    instituicao_id?: string;
    empresa_id?: string;
    dados_aprendiz?: DadosAprendizApi;
    dados_estagiario?: DadosEstagiarioApi;
  }): Promise<AlunoResponse> => {
    return apiRequest<AlunoResponse>('/alunos', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  uploadAvatar: async (alunoId: string, file: File): Promise<AlunoResponse> => {
    const formData = new FormData();
    formData.append('file', file);
    return apiRequest<AlunoResponse>(`/alunos/${alunoId}/avatar`, {
      method: 'POST',
      body: formData,
    });
  },
  getAvatarUrl: async (alunoId: string): Promise<{ avatar_url: string }> => {
    return apiRequest<{ avatar_url: string }>(`/alunos/${alunoId}/avatar-url`);
  },
  update: async (
    alunoId: string,
    payload: {
      nome?: string;
      email?: string;
      matricula?: string;
      tipo_vinculo?: 'APRENDIZ' | 'ESTAGIARIO';
      status?: string;
      instituicao_id?: string;
      empresa_id?: string | null;
      turma_id?: string;
      dados_aprendiz?: DadosAprendizApi;
      dados_estagiario?: DadosEstagiarioApi;
    }
  ): Promise<AlunoResponse> => {
    return apiRequest<AlunoResponse>(`/alunos/${alunoId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  delete: async (alunoId: string): Promise<void> => {
    await apiRequest<Record<string, never>>(`/alunos/${alunoId}`, {
      method: 'DELETE',
    });
  },
  exportCsv: async (): Promise<Blob> => {
    const headers = new Headers();
    const token = getAuthToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const tenantId = getTenantId();
    if (tenantId) headers.set('X-Tenant-ID', tenantId);
    const res = await fetch(`${API_BASE_URL}/alunos/export`, { headers });
    if (!res.ok) {
      throw new ApiError('Não foi possível exportar o relatório CSV.', res.status);
    }
    return res.blob();
  },
};
export interface ContratoResponse {
  id: string;
  tenant_id: string;
  aluno_id: string;
  empresa_id?: string | null;
  instituicao_id?: string | null;
  numero_contrato: string;
  tipo_vinculo?: 'APRENDIZ' | 'ESTAGIARIO' | null;
  etapa?: 'CONTRATACAO' | 'VIGENTE' | 'RENOVACAO' | 'ENCERRADO' | 'RESCINDIDO';
  observacoes_contratacao?: string | null;
  data_inicio: string;
  data_fim: string;
  valor_bolsa?: string | number | null;
  ativo: boolean;
  created_at: string;
  updated_at: string;
}

export const contratosApi = {
  list: async (skip = 0, limit = 100): Promise<ContratoResponse[]> => {
    return apiRequest<ContratoResponse[]>(`/contratos?skip=${skip}&limit=${limit}`);
  },
  listByAluno: async (alunoId: string): Promise<ContratoResponse[]> => {
    return apiRequest<ContratoResponse[]>(`/contratos/aluno/${alunoId}`);
  },
  create: async (payload: {
    aluno_id: string;
    numero_contrato: string;
    data_inicio: string;
    data_fim: string;
    valor_bolsa?: number;
    empresa_id?: string;
    instituicao_id?: string;
    tipo_vinculo?: 'APRENDIZ' | 'ESTAGIARIO';
    etapa?: 'CONTRATACAO' | 'VIGENTE' | 'RENOVACAO' | 'ENCERRADO' | 'RESCINDIDO';
    observacoes_contratacao?: string;
  }): Promise<ContratoResponse> => {
    return apiRequest<ContratoResponse>('/contratos', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getById: async (contratoId: string): Promise<ContratoResponse> => {
    return apiRequest<ContratoResponse>(`/contratos/${contratoId}`);
  },
  update: async (
    contratoId: string,
    payload: {
      data_inicio?: string;
      data_fim?: string;
      valor_bolsa?: number;
      numero_contrato?: string;
      etapa?: 'CONTRATACAO' | 'VIGENTE' | 'RENOVACAO' | 'ENCERRADO' | 'RESCINDIDO';
      empresa_id?: string | null;
      instituicao_id?: string | null;
      observacoes_contratacao?: string | null;
    }
  ): Promise<ContratoResponse> => {
    return apiRequest<ContratoResponse>(`/contratos/${contratoId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
};

export interface SolicitacaoResponse {
  id: string;
  tenant_id: string;
  aluno_id: string;
  contrato_id?: string | null;
  criado_por_user_id?: string | null;
  criado_por_nome?: string | null;
  tipo_documento: string;
  fase_contrato: 'CONTRATACAO' | 'DURANTE_CONTRATO';
  titulo: string;
  descricao?: string | null;
  prazo_limite: string;
  status: 'PENDENTE' | 'ENVIADO' | 'RECUSADO' | 'CONCLUIDO' | 'CANCELADO';
  situacao_prazo:
    | 'PENDENTE'
    | 'PROXIMO_PRAZO'
    | 'ATRASADO'
    | 'ENVIADO'
    | 'RECUSADO_REENVIO'
    | 'CONCLUIDO'
    | 'CANCELADO';
  pode_enviar: boolean;
  documento_id?: string | null;
  enviado_em?: string | null;
  entregue_em_atraso?: boolean | null;
  situacao_entrega?: 'NO_PRAZO' | 'EM_ATRASO' | null;
  justificativa_recusa?: string | null;
  historico_prazos: Array<{
    evento: string;
    prazo_limite: string;
    ator: string;
    detalhe?: string | null;
    situacao_entrega?: 'NO_PRAZO' | 'EM_ATRASO';
    enviado_em?: string;
    registrado_em: string;
  }>;
  created_at: string;
  updated_at: string;
}

export const solicitacoesApi = {
  list: async (params?: {
    aluno_id?: string;
    turma_id?: string;
    tipo_vinculo?: 'APRENDIZ' | 'ESTAGIARIO';
  }): Promise<SolicitacaoResponse[]> => {
    const query = new URLSearchParams();
    if (params?.aluno_id) query.set('aluno_id', params.aluno_id);
    if (params?.turma_id) query.set('turma_id', params.turma_id);
    if (params?.tipo_vinculo) query.set('tipo_vinculo', params.tipo_vinculo);
    const qs = query.toString();
    return apiRequest<SolicitacaoResponse[]>(`/solicitacoes${qs ? `?${qs}` : ''}`);
  },
  listByAluno: async (alunoId: string): Promise<SolicitacaoResponse[]> => {
    return apiRequest<SolicitacaoResponse[]>(`/solicitacoes/aluno/${alunoId}`);
  },
  create: async (payload: {
    aluno_id?: string;
    turma_id?: string;
    tipo_vinculo?: 'APRENDIZ' | 'ESTAGIARIO';
    contrato_id?: string;
    tipo_documento: string;
    fase_contrato: 'CONTRATACAO' | 'DURANTE_CONTRATO';
    titulo: string;
    descricao?: string;
    prazo_limite: string;
  }): Promise<SolicitacaoResponse[]> => {
    return apiRequest<SolicitacaoResponse[]>('/solicitacoes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updatePrazo: async (
    solicitacaoId: string,
    payload: { prazo_limite: string; motivo?: string }
  ): Promise<SolicitacaoResponse> => {
    return apiRequest<SolicitacaoResponse>(`/solicitacoes/${solicitacaoId}/prazo`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  cancel: async (
    solicitacaoId: string,
    payload: { motivo?: string } = {}
  ): Promise<SolicitacaoResponse> => {
    return apiRequest<SolicitacaoResponse>(`/solicitacoes/${solicitacaoId}/cancelar`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
};

export interface AssinaturaCicloResponse {
  id: string;
  tenant_id: string;
  aluno_id: string;
  contrato_id?: string | null;
  documento_id?: string | null;
  modulo_semestre: string;
  titulo: string;
  status_professor: 'PENDENTE' | 'ASSINADO' | 'RECUSADO';
  assinado_professor_por?: string | null;
  assinado_professor_em?: string | null;
  justificativa_professor?: string | null;
  status_gestor: 'PENDENTE' | 'ASSINADO' | 'RECUSADO';
  assinado_gestor_por?: string | null;
  assinado_gestor_em?: string | null;
  justificativa_gestor?: string | null;
  status_aluno: 'PENDENTE' | 'ASSINADO' | 'RECUSADO';
  assinado_aluno_por?: string | null;
  assinado_aluno_em?: string | null;
  justificativa_aluno?: string | null;
  registro_historico: Array<{
    evento: string;
    ator: string;
    detalhe: string;
    registrado_em: string;
  }>;
  created_at: string;
  updated_at: string;
}

export const assinaturasApi = {
  listByAluno: async (alunoId: string): Promise<AssinaturaCicloResponse[]> => {
    return apiRequest<AssinaturaCicloResponse[]>(`/assinaturas-ciclo/aluno/${alunoId}`);
  },
  create: async (payload: {
    aluno_id: string;
    contrato_id?: string;
    modulo_semestre: string;
    titulo: string;
  }): Promise<AssinaturaCicloResponse> => {
    return apiRequest<AssinaturaCicloResponse>('/assinaturas-ciclo', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  assinar: async (
    cicloId: string,
    payload: {
      papel: 'PROFESSOR' | 'GESTOR_COORDENADOR' | 'ALUNO';
      status: 'ASSINADO' | 'RECUSADO';
      justificativa?: string;
      assinante_nome?: string;
    }
  ): Promise<AssinaturaCicloResponse> => {
    return apiRequest<AssinaturaCicloResponse>(`/assinaturas-ciclo/${cicloId}/assinar`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  anexarFisico: async (cicloId: string, file: File): Promise<AssinaturaCicloResponse> => {
    const formData = new FormData();
    formData.append('file', file);
    return apiRequest<AssinaturaCicloResponse>(`/assinaturas-ciclo/${cicloId}/anexo-fisico`, {
      method: 'POST',
      body: formData,
    });
  },
};

export interface ObservacaoResponse {
  id: string;
  tenant_id: string;
  aluno_id: string;
  contrato_id?: string | null;
  autor_user_id?: string | null;
  autor_nome: string;
  tipo: 'OBSERVACAO' | 'OCORRENCIA' | 'ADVERTENCIA' | 'ELOGIO' | 'ACOMPANHAMENTO';
  ciclo_referencia?: string | null;
  titulo: string;
  descricao: string;
  data_evento: string;
  created_at: string;
  updated_at: string;
}

export const acompanhamentoApi = {
  listByAluno: async (alunoId: string): Promise<ObservacaoResponse[]> => {
    return apiRequest<ObservacaoResponse[]>(`/acompanhamento/observacoes/aluno/${alunoId}`);
  },
  create: async (payload: {
    aluno_id: string;
    contrato_id?: string;
    tipo: 'OBSERVACAO' | 'OCORRENCIA' | 'ADVERTENCIA' | 'ELOGIO' | 'ACOMPANHAMENTO';
    ciclo_referencia?: string;
    titulo: string;
    descricao: string;
    data_evento?: string;
  }): Promise<ObservacaoResponse> => {
    return apiRequest<ObservacaoResponse>('/acompanhamento/observacoes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
export interface AuditLogBackendResponse {
  id: string;
  tenant_id: string;
  user_id?: string | null;
  action: string;
  resource_id?: string | null;
  resource_type: string;
  ip_address?: string | null;
  detalhes?: Record<string, unknown> | null;
  timestamp_utc: string;
}

export const auditoriaApi = {
  list: async (skip = 0, limit = 100): Promise<AuditLogBackendResponse[]> => {
    return apiRequest<AuditLogBackendResponse[]>(`/auditoria?skip=${skip}&limit=${limit}`);
  },
  create: async (payload: {
    action: string;
    resource_type: string;
    resource_id?: string;
    user_id?: string;
    ip_address?: string;
    detalhes?: Record<string, unknown>;
  }): Promise<AuditLogBackendResponse> => {
    return apiRequest<AuditLogBackendResponse>('/auditoria', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
