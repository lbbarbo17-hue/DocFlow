import { TipoDocumento, TipoVinculo } from '@/lib/types';

export type TipoDocumentoApi =
  | 'RG'
  | 'CPF'
  | 'COMPROVANTE_RESIDENCIA'
  | 'COMPROVANTE_MATRICULA'
  | 'CONTRATO_APRENDIZAGEM'
  | 'TERMO_COMPROMISSO_ESTAGIO'
  | 'APOLICE_SEGURO'
  | 'OUTROS';

const DIRECT_API_TYPES = new Set<string>([
  'RG',
  'CPF',
  'COMPROVANTE_RESIDENCIA',
  'COMPROVANTE_MATRICULA',
  'APOLICE_SEGURO',
]);

/**
 * Converte o tipo de documento exibido na interface para o enum aceito pela API.
 */
export function toBackendTipoDocumento(
  tipo: TipoDocumento | string,
  tipoVinculo: TipoVinculo = 'APRENDIZ'
): TipoDocumentoApi {
  if (tipo === 'CONTRATO_TCE') {
    return tipoVinculo === 'APRENDIZ'
      ? 'CONTRATO_APRENDIZAGEM'
      : 'TERMO_COMPROMISSO_ESTAGIO';
  }
  if (tipo === 'CONTRATO_APRENDIZAGEM' || tipo === 'TERMO_COMPROMISSO_ESTAGIO') {
    return tipo;
  }
  if (DIRECT_API_TYPES.has(tipo)) {
    return tipo as TipoDocumentoApi;
  }
  return 'OUTROS';
}
