from typing import Dict, List, Optional
from app.domain.enums import StatusDocumento, TipoDocumento, TipoVinculo


class JustificativaRecusaObrigatoriaError(ValueError):
    """Erro de dominio disparado quando um documento e recusado sem justificativa valida."""


def get_required_documents_by_vinculo(tipo_vinculo: TipoVinculo) -> List[Dict[str, str]]:
    """Retorna os documentos obrigatorios do checklist conforme o vinculo do estudante."""
    base_docs = [
        {"tipo": TipoDocumento.RG.value, "nome": "RG"},
        {"tipo": TipoDocumento.CPF.value, "nome": "CPF"},
        {"tipo": TipoDocumento.COMPROVANTE_RESIDENCIA.value, "nome": "Comprovante de Residência"},
    ]
    if tipo_vinculo == TipoVinculo.ESTAGIARIO:
        return base_docs + [
            {"tipo": TipoDocumento.COMPROVANTE_MATRICULA.value, "nome": "Declaração de Matrícula"},
            {"tipo": TipoDocumento.TERMO_COMPROMISSO_ESTAGIO.value, "nome": "Termo de Compromisso de Estágio (TCE)"},
            {"tipo": TipoDocumento.APOLICE_SEGURO.value, "nome": "Apólice de Seguro"},
        ]
    return base_docs + [
        {"tipo": TipoDocumento.COMPROVANTE_MATRICULA.value, "nome": "Frequência Escolar"},
        {"tipo": TipoDocumento.CONTRATO_APRENDIZAGEM.value, "nome": "Contrato de Aprendizagem (CTPS)"},
    ]


def validar_parecer_documento(
    novo_status: StatusDocumento,
    justificativa_recusa: Optional[str],
) -> Optional[str]:
    """Valida e normaliza o parecer de aprovacao ou recusa documental."""
    justificativa_limpa = justificativa_recusa.strip() if justificativa_recusa else ""

    if novo_status == StatusDocumento.RECUSADO and not justificativa_limpa:
        raise JustificativaRecusaObrigatoriaError(
            "Justificativa e obrigatoria para recusa de documento."
        )

    if novo_status == StatusDocumento.APROVADO:
        return None

    return justificativa_limpa or None
