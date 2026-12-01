import { DocumentItem, NivelRisco, TipoVinculo } from '@/lib/types';

export interface StudentComplianceSummary {
  percentualConformidade: number;
  nivelRisco: NivelRisco;
  statusGeral: 'REGULAR' | 'PENDENTE' | 'ALERTA_CRITICO';
}

/**
 * Calcula conformidade considerando apenas documentos obrigatorios efetivamente APROVADOS.
 */
export function computeStudentCompliance(docs: DocumentItem[]): StudentComplianceSummary {
  const essentialDocs = docs.filter((d) => d.obrigatorio);
  const approvedCount = essentialDocs.filter((d) => d.status === 'APROVADO').length;
  const percentualConformidade =
    essentialDocs.length > 0 ? Math.round((approvedCount / essentialDocs.length) * 100) : 100;
  const hasCritico = essentialDocs.some(
    (d) => d.status === 'EXPIRADO' || d.status === 'RECUSADO'
  );
  const nivelRisco: NivelRisco = hasCritico
    ? 'CRITICO'
    : percentualConformidade === 100
    ? 'BAIXO'
    : 'MEDIO';
  const statusGeral = hasCritico
    ? 'ALERTA_CRITICO'
    : percentualConformidade === 100
    ? 'REGULAR'
    : 'PENDENTE';

  return { percentualConformidade, nivelRisco, statusGeral };
}

/**
 * Gera os itens obrigatorios do checklist conforme o tipo de vinculo (Aprendiz vs Estagiario).
 */
export function createDefaultStudentDocuments(
  alunoId: string,
  cpf: string,
  tipoVinculo: TipoVinculo = 'APRENDIZ'
): DocumentItem[] {
  const baseDocs: DocumentItem[] = [
    {
      id: `doc-rg-${alunoId}`,
      tipo: 'RG',
      nomeExibicao: 'Carteira de Identidade (RG)',
      descricao: 'Frente e verso nítidos com foto visível e órgão expedidor legível.',
      obrigatorio: true,
      status: 'PENDENTE',
      conteudoSensivelSimulado: { cpfNumero: cpf },
    },
    {
      id: `doc-cpf-${alunoId}`,
      tipo: 'CPF',
      nomeExibicao: 'Comprovante de Inscrição no CPF',
      descricao: 'Comprovante oficial da Receita Federal com QR Code ou cartão com CPF regular.',
      obrigatorio: true,
      status: 'PENDENTE',
      conteudoSensivelSimulado: { cpfNumero: cpf },
    },
    {
      id: `doc-res-${alunoId}`,
      tipo: 'COMPROVANTE_RESIDENCIA',
      nomeExibicao: 'Comprovante de Residência Atualizado',
      descricao: 'Conta de consumo (água, luz, gás ou internet) emitida nos últimos 90 dias.',
      obrigatorio: true,
      status: 'PENDENTE',
    },
  ];

  if (tipoVinculo === 'ESTAGIARIO') {
    return [
      ...baseDocs,
      {
        id: `doc-mat-${alunoId}`,
        tipo: 'COMPROVANTE_MATRICULA',
        nomeExibicao: 'Declaração de Matrícula',
        descricao: 'Declaração semestral oficial da instituição de ensino com período letivo atual.',
        obrigatorio: true,
        recorrente: true,
        status: 'PENDENTE',
      },
      {
        id: `doc-tce-${alunoId}`,
        tipo: 'CONTRATO_TCE',
        nomeExibicao: 'Termo de Compromisso de Estágio (TCE)',
        descricao: 'Termo assinado com vigência, supervisor e dados da empresa e instituição de ensino.',
        obrigatorio: true,
        status: 'PENDENTE',
      },
      {
        id: `doc-seg-${alunoId}`,
        tipo: 'APOLICE_SEGURO',
        nomeExibicao: 'Apólice de Seguro',
        descricao: 'Apólice vigente de seguro contra acidentes pessoais para cobertura do estágio.',
        obrigatorio: true,
        status: 'PENDENTE',
      },
    ];
  }

  return [
    ...baseDocs,
    {
      id: `doc-mat-${alunoId}`,
      tipo: 'COMPROVANTE_MATRICULA',
      nomeExibicao: 'Frequência Escolar',
      descricao: 'Comprovante de frequência escolar regular emitido pela instituição de ensino.',
      obrigatorio: true,
      recorrente: true,
      status: 'PENDENTE',
    },
    {
      id: `doc-tce-${alunoId}`,
      tipo: 'CONTRATO_TCE',
      nomeExibicao: 'Contrato de Aprendizagem (CTPS)',
      descricao: 'Contrato de aprendizagem profissional e registro em Carteira de Trabalho (CTPS).',
      obrigatorio: true,
      status: 'PENDENTE',
    },
  ];
}
