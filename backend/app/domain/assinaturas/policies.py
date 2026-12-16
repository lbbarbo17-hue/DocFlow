from typing import Optional
from app.domain.enums import PapelAssinatura, PerfilUsuario, StatusAssinaturaPapel


class AssinaturaInvalidaError(ValueError):
    """Erro disparado quando a acao de assinatura viola papel ou justificativa obrigatoria."""


class AssinaturaNaoEncontradaError(LookupError):
    """Erro disparado quando o ciclo de assinatura nao existe no tenant."""


def validar_acao_assinatura_papel(
    perfil_usuario: PerfilUsuario,
    papel: PapelAssinatura,
    novo_status: StatusAssinaturaPapel,
    justificativa: Optional[str],
) -> Optional[str]:
    """Garante permissao por papel e justificativa obrigatoria em caso de recusa."""
    if perfil_usuario == PerfilUsuario.ESTUDANTE and papel != PapelAssinatura.ALUNO:
        raise AssinaturaInvalidaError(
            "Estudante so pode registrar assinatura ou recusa no papel de ALUNO."
        )

    justificativa_limpa = justificativa.strip() if justificativa else ""
    if novo_status == StatusAssinaturaPapel.RECUSADO and not justificativa_limpa:
        raise AssinaturaInvalidaError(
            "Justificativa e obrigatoria ao recusar assinatura do documento recorrente."
        )

    if novo_status == StatusAssinaturaPapel.PENDENTE:
        raise AssinaturaInvalidaError("Acao de assinatura deve resultar em ASSINADO ou RECUSADO.")

    return justificativa_limpa or None
