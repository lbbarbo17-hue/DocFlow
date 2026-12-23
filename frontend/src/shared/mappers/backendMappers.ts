import {
  AuditAction,
  AuditLog,
  DadosAprendiz,
  DadosEstagiario,
  Empresa,
  Instituicao,
  StatusDocumento,
  Student,
  TipoVinculo,
  Turma,
  UserRole,
} from '@/lib/types';
import {
  AlunoResponse,
  AuditLogBackendResponse,
  ContratoResponse,
  DocumentoResponse,
} from '@/lib/api';
import {
  computeStudentCompliance,
  createDefaultStudentDocuments,
} from '@/domains/documentos/domain/compliance';

export const EMPTY_STUDENT: Student = {
  id: '',
  nome: '',
  email: '',
  cpf: '',
  matricula: '',
  tipoVinculo: 'APRENDIZ',
  turmaId: '',
  turmaNome: '',
  curso: '',
  empresa: '',
  instituicao: '',
  percentualConformidade: 0,
  nivelRisco: 'BAIXO',
  statusGeral: 'PENDENTE',
  documentos: [],
};

export function mapBackendAuditLogToItem(b: AuditLogBackendResponse): AuditLog {
  const detalhesObj = (b.detalhes as Record<string, unknown>) || {};
  const detalhesStr =
    typeof detalhesObj.detalhes === 'string'
      ? detalhesObj.detalhes
      : typeof detalhesObj.justificativa === 'string'
      ? detalhesObj.justificativa
      : b.action;

  return {
    id: b.id,
    timestampUtc: b.timestamp_utc,
    userId: b.user_id || 'usr-system',
    userNome:
      (detalhesObj.userNome as string) ||
      (detalhesObj.aluno_nome as string) ||
      'Operador DocFlow',
    userRole: (detalhesObj.userRole as UserRole) || 'SUPERADMIN',
    action: b.action as AuditAction,
    resourceId: b.resource_id || b.id,
    resourceTipo: (detalhesObj.resourceTipo as string) || b.resource_type,
    ipAddress: b.ip_address || '127.0.0.1',
    status: (detalhesObj.status as 'SUCCESS' | 'FAILURE' | 'BLOCKED') || 'SUCCESS',
    detalhes: detalhesStr,
    sha256Hash:
      (detalhesObj.file_hash as string) || (detalhesObj.sha256Hash as string) || 'N/A',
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
  const tipoVinculo: TipoVinculo =
    aluno.tipo_vinculo === 'ESTAGIARIO' ? 'ESTAGIARIO' : 'APRENDIZ';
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
        numeroContratoAprendizagem:
          aluno.dados_aprendiz.numero_contrato_aprendizagem || undefined,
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
    curso:
      matchedTurma?.nomeCurso ||
      dadosEstagiario?.cursoSuperiorTecnico ||
      dadosAprendiz?.cursoAprendizagem ||
      'Técnico em Desenvolvimento de Sistemas',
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
