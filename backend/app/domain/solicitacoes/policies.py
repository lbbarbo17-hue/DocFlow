import uuid
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional, Union
from app.domain.enums import (
    PerfilUsuario,
    StatusSolicitacaoDocumento,
    TipoDocumento,
    TipoVinculo,
)


class SolicitacaoBloqueadaError(PermissionError):
    """Disparado quando o estudante tenta enviar arquivo sem solicitacao ativa ou recusa aberta."""


class SolicitacaoPrazoInvalidoError(ValueError):
    """Disparado quando a solicitacao possui escopo, vinculo ou prazo invalido."""


class SolicitacaoNaoEncontradaError(LookupError):
    """Disparado quando a solicitacao nao existe no tenant."""


def normalizar_prazo_datetime(valor: Union[date, datetime]) -> datetime:
    """Converte date ou datetime para datetime timezone-aware em UTC."""
    if isinstance(valor, datetime):
        if valor.tzinfo is None:
            return valor.replace(tzinfo=timezone.utc)
        return valor.astimezone(timezone.utc)
    return datetime(valor.year, valor.month, valor.day, 23, 59, 59, tzinfo=timezone.utc)


def calcular_situacao_prazo(
    status: StatusSolicitacaoDocumento,
    prazo_limite: Union[date, datetime],
    agora: Optional[Union[date, datetime]] = None,
) -> str:
    """Calcula o status operacional considerando fluxo documental e data/hora limite."""
    if status == StatusSolicitacaoDocumento.CONCLUIDO:
        return "CONCLUIDO"
    if status == StatusSolicitacaoDocumento.CANCELADO:
        return "CANCELADO"
    if status == StatusSolicitacaoDocumento.ENVIADO:
        return "ENVIADO"
    if status == StatusSolicitacaoDocumento.RECUSADO:
        return "RECUSADO_REENVIO"

    prazo_dt = normalizar_prazo_datetime(prazo_limite)
    if agora is None:
        ref_dt = datetime.now(timezone.utc)
    elif isinstance(agora, datetime):
        ref_dt = (
            agora.replace(tzinfo=timezone.utc)
            if agora.tzinfo is None
            else agora.astimezone(timezone.utc)
        )
    else:
        ref_dt = datetime(agora.year, agora.month, agora.day, 12, 0, 0, tzinfo=timezone.utc)

    diff_seconds = (prazo_dt - ref_dt).total_seconds()
    if diff_seconds < 0:
        return "ATRASADO"
    if diff_seconds <= 5 * 24 * 3600:
        return "PROXIMO_PRAZO"
    return "PENDENTE"


def calcular_situacao_entrega(
    enviado_em: Optional[datetime],
    prazo_limite: Union[date, datetime],
) -> Optional[str]:
    """Retorna NO_PRAZO ou EM_ATRASO quando ha registro de envio para a solicitacao."""
    if enviado_em is None:
        return None
    enviado_dt = normalizar_prazo_datetime(enviado_em)
    prazo_dt = normalizar_prazo_datetime(prazo_limite)
    return "EM_ATRASO" if enviado_dt > prazo_dt else "NO_PRAZO"


def pode_estudante_enviar(
    status: StatusSolicitacaoDocumento,
    justificativa_recusa: Optional[str] = None,
) -> bool:
    """Estudante so envia com solicitacao ativa (PENDENTE) ou recusa com justificativa."""
    if status == StatusSolicitacaoDocumento.PENDENTE:
        return True
    if status == StatusSolicitacaoDocumento.RECUSADO:
        return bool(justificativa_recusa and justificativa_recusa.strip())
    return False


def validar_compatibilidade_documento_vinculo(
    tipo_documento: TipoDocumento,
    tipo_vinculo: TipoVinculo,
) -> None:
    """Garante separacao estrita entre documentos exclusivos de Aprendiz e Estagiario."""
    if tipo_vinculo == TipoVinculo.APRENDIZ and tipo_documento in (
        TipoDocumento.TERMO_COMPROMISSO_ESTAGIO,
        TipoDocumento.APOLICE_SEGURO,
    ):
        raise SolicitacaoPrazoInvalidoError(
            "Documento exclusivo de Estagiario nao pode ser solicitado para Jovem Aprendiz."
        )
    if tipo_vinculo == TipoVinculo.ESTAGIARIO and tipo_documento == TipoDocumento.CONTRATO_APRENDIZAGEM:
        raise SolicitacaoPrazoInvalidoError(
            "Contrato de Aprendizagem (CTPS) e exclusivo de Jovem Aprendiz."
        )


def coordenador_pode_acessar_aluno(
    perfil: PerfilUsuario,
    user_instituicao_id: Optional[uuid.UUID],
    user_empresa_id: Optional[uuid.UUID],
    aluno_instituicao_id: Optional[uuid.UUID],
    aluno_empresa_id: Optional[uuid.UUID],
) -> bool:
    """Respeita entidades Instituicao e Empresa independentes mesmo quando um lado nao tem coordenador."""
    if perfil == PerfilUsuario.ADMIN:
        return True
    if user_instituicao_id and user_empresa_id:
        return (
            aluno_instituicao_id == user_instituicao_id
            or aluno_empresa_id == user_empresa_id
        )
    if user_instituicao_id:
        return aluno_instituicao_id == user_instituicao_id
    if user_empresa_id:
        return aluno_empresa_id == user_empresa_id
    return True


def registrar_evento_prazo(
    historico: Optional[List[Dict[str, Any]]],
    evento: str,
    prazo_limite: Union[date, datetime],
    ator: str,
    detalhe: Optional[str] = None,
    situacao_entrega: Optional[str] = None,
    enviado_em: Optional[datetime] = None,
) -> List[Dict[str, Any]]:
    lista = list(historico or [])
    prazo_str = (
        normalizar_prazo_datetime(prazo_limite).isoformat()
        if isinstance(prazo_limite, datetime)
        else prazo_limite.isoformat()
    )
    entry: Dict[str, Any] = {
        "evento": evento,
        "prazo_limite": prazo_str,
        "ator": ator,
        "detalhe": detalhe,
        "registrado_em": datetime.now(timezone.utc).isoformat(),
    }
    if situacao_entrega is not None:
        entry["situacao_entrega"] = situacao_entrega
    if enviado_em is not None:
        entry["enviado_em"] = normalizar_prazo_datetime(enviado_em).isoformat()
    lista.append(entry)
    return lista
