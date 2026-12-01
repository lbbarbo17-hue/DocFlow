import uuid
from unittest.mock import AsyncMock, MagicMock
import pytest
from app.application.documentos.use_cases import (
    DocumentoNaoEncontradoError,
    ValidateDocumentoUseCase,
)
from app.domain.documentos.policies import (
    JustificativaRecusaObrigatoriaError,
    get_required_documents_by_vinculo,
    validar_parecer_documento,
)
from app.domain.enums import StatusDocumento, TipoVinculo


def test_required_documents_aprendiz_vs_estagiario():
    aprendiz_tipos = {d["tipo"] for d in get_required_documents_by_vinculo(TipoVinculo.APRENDIZ)}
    estagiario_tipos = {d["tipo"] for d in get_required_documents_by_vinculo(TipoVinculo.ESTAGIARIO)}

    assert "CONTRATO_APRENDIZAGEM" in aprendiz_tipos
    assert "TERMO_COMPROMISSO_ESTAGIO" not in aprendiz_tipos

    assert "TERMO_COMPROMISSO_ESTAGIO" in estagiario_tipos
    assert "APOLICE_SEGURO" in estagiario_tipos
    assert "CONTRATO_APRENDIZAGEM" not in estagiario_tipos


def test_recusa_sem_justificativa_ou_espacos_dispara_erro():
    with pytest.raises(JustificativaRecusaObrigatoriaError):
        validar_parecer_documento(StatusDocumento.RECUSADO, None)

    with pytest.raises(JustificativaRecusaObrigatoriaError):
        validar_parecer_documento(StatusDocumento.RECUSADO, "   ")


def test_aprovacao_limpa_justificativa_recusa():
    assert validar_parecer_documento(StatusDocumento.APROVADO, "texto antigo") is None


@pytest.mark.asyncio
async def test_validate_documento_use_case_recusa_com_justificativa():
    doc = MagicMock()
    doc.id = uuid.uuid4()
    doc.file_hash = "a" * 64

    repo = AsyncMock()
    repo.get_by_id.return_value = doc
    repo.update.return_value = doc
    repo.session = MagicMock()

    use_case = ValidateDocumentoUseCase(repo)
    result = await use_case.execute(
        documento_id=doc.id,
        tenant_id=uuid.uuid4(),
        novo_status=StatusDocumento.RECUSADO,
        justificativa_recusa="  Assinatura ilegivel  ",
    )

    assert result.status == StatusDocumento.RECUSADO
    assert result.justificativa_recusa == "Assinatura ilegivel"
    repo.update.assert_awaited_once()


@pytest.mark.asyncio
async def test_validate_documento_use_case_not_found():
    repo = AsyncMock()
    repo.get_by_id.return_value = None

    use_case = ValidateDocumentoUseCase(repo)
    with pytest.raises(DocumentoNaoEncontradoError):
        await use_case.execute(
            documento_id=uuid.uuid4(),
            tenant_id=uuid.uuid4(),
            novo_status=StatusDocumento.APROVADO,
            justificativa_recusa=None,
        )
