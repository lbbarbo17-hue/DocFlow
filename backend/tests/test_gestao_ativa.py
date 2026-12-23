import uuid
from datetime import date, datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.application.acompanhamento.use_cases import RegistrarObservacaoUseCase
from app.application.assinaturas.use_cases import RegistrarAssinaturaPapelUseCase
from app.application.documentos.use_cases import (
    UploadDocumentoUseCase,
    ValidateDocumentoUseCase,
)
from app.application.solicitacoes.use_cases import (
    AtualizarPrazoSolicitacaoUseCase,
    CancelarSolicitacaoUseCase,
    CriarSolicitacaoUseCase,
)
from app.domain.assinaturas.policies import AssinaturaInvalidaError
from app.domain.enums import (
    FaseDocumentoContrato,
    PapelAssinatura,
    PerfilUsuario,
    StatusAssinaturaPapel,
    StatusDocumento,
    StatusSolicitacaoDocumento,
    TipoDocumento,
    TipoObservacao,
    TipoVinculo,
)
from app.domain.schemas.acompanhamento import ObservacaoCreate
from app.domain.schemas.assinatura import AssinaturaPapelAction
from app.domain.schemas.solicitacao import (
    SolicitacaoCancelar,
    SolicitacaoCreateBatch,
    SolicitacaoPrazoUpdate,
)
from app.domain.solicitacoes.policies import (
    SolicitacaoBloqueadaError,
    SolicitacaoPrazoInvalidoError,
    calcular_situacao_entrega,
    calcular_situacao_prazo,
    coordenador_pode_acessar_aluno,
)


def test_calcular_situacao_prazo_estados():
    hoje = date(2026, 6, 10)
    assert (
        calcular_situacao_prazo(StatusSolicitacaoDocumento.PENDENTE, hoje - timedelta(days=1), hoje)
        == "ATRASADO"
    )
    assert (
        calcular_situacao_prazo(StatusSolicitacaoDocumento.PENDENTE, hoje + timedelta(days=3), hoje)
        == "PROXIMO_PRAZO"
    )
    assert (
        calcular_situacao_prazo(StatusSolicitacaoDocumento.PENDENTE, hoje + timedelta(days=10), hoje)
        == "PENDENTE"
    )
    assert (
        calcular_situacao_prazo(StatusSolicitacaoDocumento.RECUSADO, hoje + timedelta(days=10), hoje)
        == "RECUSADO_REENVIO"
    )
    assert (
        calcular_situacao_prazo(StatusSolicitacaoDocumento.ENVIADO, hoje + timedelta(days=10), hoje)
        == "ENVIADO"
    )
    assert (
        calcular_situacao_prazo(StatusSolicitacaoDocumento.CONCLUIDO, hoje + timedelta(days=10), hoje)
        == "CONCLUIDO"
    )


def test_calcular_situacao_prazo_com_data_e_hora():
    agora = datetime(2026, 12, 16, 15, 0, tzinfo=timezone.utc)
    assert (
        calcular_situacao_prazo(
            StatusSolicitacaoDocumento.PENDENTE,
            datetime(2026, 12, 16, 14, 0, tzinfo=timezone.utc),
            agora,
        )
        == "ATRASADO"
    )
    assert (
        calcular_situacao_prazo(
            StatusSolicitacaoDocumento.PENDENTE,
            datetime(2026, 12, 18, 18, 0, tzinfo=timezone.utc),
            agora,
        )
        == "PROXIMO_PRAZO"
    )
    assert (
        calcular_situacao_prazo(
            StatusSolicitacaoDocumento.PENDENTE,
            datetime(2026, 12, 30, 18, 0, tzinfo=timezone.utc),
            agora,
        )
        == "PENDENTE"
    )


def test_calcular_situacao_entrega_no_prazo_e_em_atraso():
    prazo = datetime(2026, 12, 20, 18, 0, tzinfo=timezone.utc)
    assert (
        calcular_situacao_entrega(datetime(2026, 12, 20, 17, 59, tzinfo=timezone.utc), prazo)
        == "NO_PRAZO"
    )
    assert (
        calcular_situacao_entrega(datetime(2026, 12, 20, 18, 1, tzinfo=timezone.utc), prazo)
        == "EM_ATRASO"
    )
    assert calcular_situacao_entrega(None, prazo) is None


@pytest.mark.asyncio
async def test_upload_estudante_sem_solicitacao_ativa_bloqueia_envio_avulso():
    tenant_id = uuid.uuid4()
    aluno_id = uuid.uuid4()

    aluno = MagicMock()
    aluno.id = aluno_id
    aluno.nome = "Ana Aprendiz"
    aluno.email = "ana@aluno.sp.gov.br"

    user = MagicMock()
    user.id = uuid.uuid4()
    user.nome = "Ana Aprendiz"
    user.email = "ana@aluno.sp.gov.br"
    user.perfil = PerfilUsuario.ESTUDANTE

    aluno_repo = AsyncMock(get_by_id=AsyncMock(return_value=aluno))
    doc_repo = AsyncMock(list_by_aluno=AsyncMock(return_value=[]))
    solicitacao_repo = AsyncMock(find_ativa_para_envio=AsyncMock(return_value=None))
    storage_service = MagicMock()

    use_case = UploadDocumentoUseCase(
        aluno_repo=aluno_repo,
        doc_repo=doc_repo,
        storage_service=storage_service,
        solicitacao_repo=solicitacao_repo,
    )

    with pytest.raises(SolicitacaoBloqueadaError, match="Envio avulso bloqueado"):
        await use_case.execute(
            tenant_id=tenant_id,
            aluno_id=aluno_id,
            tipo=TipoDocumento.RG,
            file_bytes=b"%PDF-1.4\nconteudo",
            filename="rg.pdf",
            current_user=user,
        )

    storage_service.upload_file.assert_not_called()
    doc_repo.create.assert_not_called()


@pytest.mark.asyncio
async def test_upload_estudante_bloqueia_tipo_divergente_da_solicitacao():
    tenant_id = uuid.uuid4()
    aluno_id = uuid.uuid4()
    sol_id = uuid.uuid4()

    aluno = MagicMock(id=aluno_id, nome="Ana", email="ana@aluno.sp.gov.br")
    user = MagicMock(id=uuid.uuid4(), nome="Ana", email="ana@aluno.sp.gov.br", perfil=PerfilUsuario.ESTUDANTE)
    solicitacao = MagicMock(
        id=sol_id,
        aluno_id=aluno_id,
        tipo_documento=TipoDocumento.COMPROVANTE_MATRICULA,
        status=StatusSolicitacaoDocumento.PENDENTE,
    )

    aluno_repo = AsyncMock(get_by_id=AsyncMock(return_value=aluno))
    doc_repo = AsyncMock()
    solicitacao_repo = AsyncMock(get_by_id=AsyncMock(return_value=solicitacao))
    storage_service = MagicMock()

    use_case = UploadDocumentoUseCase(
        aluno_repo=aluno_repo,
        doc_repo=doc_repo,
        storage_service=storage_service,
        solicitacao_repo=solicitacao_repo,
    )

    with pytest.raises(SolicitacaoBloqueadaError, match="nao corresponde a solicitacao"):
        await use_case.execute(
            tenant_id=tenant_id,
            aluno_id=aluno_id,
            tipo=TipoDocumento.RG,
            file_bytes=b"%PDF-1.4\nconteudo",
            filename="rg.pdf",
            current_user=user,
            solicitacao_id=sol_id,
        )


@pytest.mark.asyncio
async def test_upload_com_solicitacao_registra_no_prazo_e_em_atraso():
    tenant_id = uuid.uuid4()
    aluno_id = uuid.uuid4()
    sol_id = uuid.uuid4()

    aluno = MagicMock()
    aluno.id = aluno_id
    aluno.nome = "Lucas Estagiario"
    aluno.email = "lucas@aluno.sp.gov.br"

    user_estudante = MagicMock()
    user_estudante.id = uuid.uuid4()
    user_estudante.nome = "Lucas Estagiario"
    user_estudante.email = "lucas@aluno.sp.gov.br"
    user_estudante.perfil = PerfilUsuario.ESTUDANTE

    prazo_futuro = datetime.now(timezone.utc) + timedelta(days=3)
    solicitacao = MagicMock()
    solicitacao.id = sol_id
    solicitacao.aluno_id = aluno_id
    solicitacao.contrato_id = uuid.uuid4()
    solicitacao.tipo_documento = TipoDocumento.OUTROS
    solicitacao.fase_contrato = FaseDocumentoContrato.DURANTE_CONTRATO
    solicitacao.prazo_limite = prazo_futuro
    solicitacao.status = StatusSolicitacaoDocumento.PENDENTE
    solicitacao.justificativa_recusa = None
    solicitacao.historico_prazos = []

    aluno_repo = AsyncMock(get_by_id=AsyncMock(return_value=aluno))
    doc_repo = AsyncMock()
    doc_repo.session = MagicMock()
    doc_repo.get_by_hash.return_value = None
    doc_repo.create.side_effect = lambda entity: setattr(entity, "id", uuid.uuid4()) or entity
    solicitacao_repo = AsyncMock(
        get_by_id=AsyncMock(return_value=solicitacao),
        update=AsyncMock(side_effect=lambda entity: entity),
    )
    storage_service = MagicMock()

    upload_uc = UploadDocumentoUseCase(
        aluno_repo=aluno_repo,
        doc_repo=doc_repo,
        storage_service=storage_service,
        solicitacao_repo=solicitacao_repo,
    )

    doc_salvo = await upload_uc.execute(
        tenant_id=tenant_id,
        aluno_id=aluno_id,
        tipo=TipoDocumento.OUTROS,
        file_bytes=b"%PDF-1.4\naditivo",
        filename="aditivo.pdf",
        current_user=user_estudante,
        solicitacao_id=sol_id,
    )

    assert solicitacao.status == StatusSolicitacaoDocumento.ENVIADO
    assert solicitacao.entregue_em_atraso is False
    assert solicitacao.enviado_em is not None
    assert doc_salvo.fase_contrato == FaseDocumentoContrato.DURANTE_CONTRATO
    assert solicitacao.historico_prazos[-1]["evento"] == "DOCUMENTO_ENVIADO"
    assert solicitacao.historico_prazos[-1]["situacao_entrega"] == "NO_PRAZO"

    # Agora testa recusa com justificativa obrigatoria reabrindo a solicitacao
    doc_repo.get_by_id.return_value = doc_salvo
    doc_repo.update.side_effect = lambda entity: entity
    validate_uc = ValidateDocumentoUseCase(doc_repo=doc_repo, solicitacao_repo=solicitacao_repo)

    await validate_uc.execute(
        documento_id=doc_salvo.id,
        tenant_id=tenant_id,
        novo_status=StatusDocumento.RECUSADO,
        justificativa_recusa="Falta assinatura da empresa concedente.",
        ator_nome="Coord. Helena",
    )
    assert solicitacao.status == StatusSolicitacaoDocumento.RECUSADO
    assert solicitacao.justificativa_recusa == "Falta assinatura da empresa concedente."

    # Simula prazo vencido no reenvio -> deve registrar entrega em atraso
    solicitacao.prazo_limite = datetime.now(timezone.utc) - timedelta(hours=2)
    doc_reenviado = await upload_uc.execute(
        tenant_id=tenant_id,
        aluno_id=aluno_id,
        tipo=TipoDocumento.OUTROS,
        file_bytes=b"%PDF-1.4\naditivo-corrigido",
        filename="aditivo_corrigido.pdf",
        current_user=user_estudante,
        solicitacao_id=sol_id,
    )
    assert solicitacao.entregue_em_atraso is True
    assert solicitacao.historico_prazos[-1]["situacao_entrega"] == "EM_ATRASO"

    # E depois aprovacao concluindo a solicitacao
    doc_repo.get_by_id.return_value = doc_reenviado
    await validate_uc.execute(
        documento_id=doc_reenviado.id,
        tenant_id=tenant_id,
        novo_status=StatusDocumento.APROVADO,
        justificativa_recusa=None,
        ator_nome="Coord. Helena",
    )
    assert solicitacao.status == StatusSolicitacaoDocumento.CONCLUIDO


@pytest.mark.asyncio
async def test_criar_solicitacao_separa_aprendiz_estagiario_e_respeita_entidade():
    tenant_id = uuid.uuid4()
    inst_id = uuid.uuid4()
    emp_a_id = uuid.uuid4()
    emp_b_id = uuid.uuid4()

    aluno_aprendiz = MagicMock(
        id=uuid.uuid4(),
        tipo_vinculo=TipoVinculo.APRENDIZ,
        instituicao_id=inst_id,
        empresa_id=emp_a_id,
    )
    aluno_estagiario = MagicMock(
        id=uuid.uuid4(),
        tipo_vinculo=TipoVinculo.ESTAGIARIO,
        instituicao_id=inst_id,
        empresa_id=emp_b_id,
    )

    coord_emp_a = MagicMock(
        id=uuid.uuid4(),
        nome="RH Empresa A",
        perfil=PerfilUsuario.RH,
        instituicao_id=None,
        empresa_id=emp_a_id,
    )

    assert coordenador_pode_acessar_aluno(
        PerfilUsuario.COORDENADOR, inst_id, None, inst_id, emp_a_id
    )
    assert not coordenador_pode_acessar_aluno(
        PerfilUsuario.RH, None, emp_a_id, inst_id, emp_b_id
    )

    solicitacao_repo = AsyncMock(create=AsyncMock(side_effect=lambda entity: entity))
    aluno_repo = AsyncMock(
        list_all=AsyncMock(return_value=[aluno_aprendiz, aluno_estagiario]),
        get_by_id=AsyncMock(return_value=aluno_aprendiz),
    )

    use_case = CriarSolicitacaoUseCase(solicitacao_repo=solicitacao_repo, aluno_repo=aluno_repo)

    # Nao permite solicitar TCE para Jovem Aprendiz
    with pytest.raises(SolicitacaoPrazoInvalidoError, match="exclusivo de Estagiario"):
        await use_case.execute(
            tenant_id=tenant_id,
            payload=SolicitacaoCreateBatch(
                aluno_id=aluno_aprendiz.id,
                tipo_documento=TipoDocumento.TERMO_COMPROMISSO_ESTAGIO,
                titulo="TCE Assinado",
                prazo_limite=datetime(2026, 12, 22, 18, 0, tzinfo=timezone.utc),
            ),
            criador_user_id=coord_emp_a.id,
            criador_nome=coord_emp_a.nome,
            criador_user=coord_emp_a,
        )

    # Coordenador da empresa A cria solicitacao de Frequencia Escolar filtrando APRENDIZ
    criadas = await use_case.execute(
        tenant_id=tenant_id,
        payload=SolicitacaoCreateBatch(
            tipo_vinculo=TipoVinculo.APRENDIZ,
            tipo_documento=TipoDocumento.COMPROVANTE_MATRICULA,
            titulo="Frequencia Mensal",
            prazo_limite=datetime(2026, 12, 22, 18, 0, tzinfo=timezone.utc),
        ),
        criador_user_id=coord_emp_a.id,
        criador_nome=coord_emp_a.nome,
        criador_user=coord_emp_a,
    )
    assert len(criadas) == 1
    assert criadas[0].aluno_id == aluno_aprendiz.id
    assert criadas[0].criado_por_nome == "RH Empresa A"


@pytest.mark.asyncio
async def test_atualizar_prazo_e_cancelar_solicitacao():
    tenant_id = uuid.uuid4()
    sol = MagicMock()
    sol.id = uuid.uuid4()
    sol.aluno_id = uuid.uuid4()
    sol.status = StatusSolicitacaoDocumento.PENDENTE
    sol.prazo_limite = datetime(2026, 12, 20, 18, 0, tzinfo=timezone.utc)
    sol.enviado_em = None
    sol.historico_prazos = []

    sol_repo = AsyncMock(
        get_by_id=AsyncMock(return_value=sol),
        update=AsyncMock(side_effect=lambda entity: entity),
    )

    novo_prazo = datetime(2026, 12, 25, 20, 0, tzinfo=timezone.utc)
    atualizar_uc = AtualizarPrazoSolicitacaoUseCase(solicitacao_repo=sol_repo)
    atualizada = await atualizar_uc.execute(
        solicitacao_id=sol.id,
        tenant_id=tenant_id,
        payload=SolicitacaoPrazoUpdate(prazo_limite=novo_prazo, motivo="Prorrogacao"),
        ator_nome="Coord. Helena",
    )
    assert atualizada.prazo_limite == novo_prazo
    assert atualizada.historico_prazos[-1]["evento"] == "PRAZO_ATUALIZADO"

    cancelar_uc = CancelarSolicitacaoUseCase(solicitacao_repo=sol_repo)
    cancelada = await cancelar_uc.execute(
        solicitacao_id=sol.id,
        tenant_id=tenant_id,
        payload=SolicitacaoCancelar(motivo="Demanda substituida"),
        ator_nome="Coord. Helena",
    )
    assert cancelada.status == StatusSolicitacaoDocumento.CANCELADO
    assert cancelada.historico_prazos[-1]["evento"] == "SOLICITACAO_CANCELADA"


@pytest.mark.asyncio
async def test_assinatura_digital_ciclo_exige_papel_e_justificativa():
    tenant_id = uuid.uuid4()
    ciclo_id = uuid.uuid4()

    ciclo = MagicMock()
    ciclo.id = ciclo_id
    ciclo.registro_historico = []

    ciclo_repo = AsyncMock(
        get_by_id=AsyncMock(return_value=ciclo),
        update=AsyncMock(side_effect=lambda entity: entity),
    )
    use_case = RegistrarAssinaturaPapelUseCase(ciclo_repo=ciclo_repo)

    user_estudante = MagicMock(id=uuid.uuid4(), nome="Lucas", perfil=PerfilUsuario.ESTUDANTE)
    with pytest.raises(AssinaturaInvalidaError, match="papel de ALUNO"):
        await use_case.execute(
            ciclo_id=ciclo_id,
            tenant_id=tenant_id,
            payload=AssinaturaPapelAction(
                papel=PapelAssinatura.PROFESSOR,
                status=StatusAssinaturaPapel.ASSINADO,
            ),
            current_user=user_estudante,
        )

    user_coord = MagicMock(id=uuid.uuid4(), nome="Prof. Carlos", perfil=PerfilUsuario.COORDENADOR)
    with pytest.raises(AssinaturaInvalidaError, match="Justificativa e obrigatoria"):
        await use_case.execute(
            ciclo_id=ciclo_id,
            tenant_id=tenant_id,
            payload=AssinaturaPapelAction(
                papel=PapelAssinatura.PROFESSOR,
                status=StatusAssinaturaPapel.RECUSADO,
                justificativa="  ",
            ),
            current_user=user_coord,
        )

    atualizado = await use_case.execute(
        ciclo_id=ciclo_id,
        tenant_id=tenant_id,
        payload=AssinaturaPapelAction(
            papel=PapelAssinatura.PROFESSOR,
            status=StatusAssinaturaPapel.ASSINADO,
        ),
        current_user=user_coord,
    )
    assert atualizado.status_professor == StatusAssinaturaPapel.ASSINADO
    assert atualizado.assinado_professor_por == "Prof. Carlos"


@pytest.mark.asyncio
async def test_registrar_observacao_vincula_aluno_contrato_e_ciclo():
    tenant_id = uuid.uuid4()
    aluno_id = uuid.uuid4()
    contrato_id = uuid.uuid4()

    aluno = MagicMock(id=aluno_id)
    autor = MagicMock(id=uuid.uuid4(), nome="Coord. Helena")

    obs_repo = AsyncMock(create=AsyncMock(side_effect=lambda entity: entity))
    aluno_repo = AsyncMock(get_by_id=AsyncMock(return_value=aluno))

    use_case = RegistrarObservacaoUseCase(obs_repo=obs_repo, aluno_repo=aluno_repo)
    obs = await use_case.execute(
        tenant_id=tenant_id,
        payload=ObservacaoCreate(
            aluno_id=aluno_id,
            contrato_id=contrato_id,
            tipo=TipoObservacao.OCORRENCIA,
            ciclo_referencia="2026.2",
            titulo="Reuniao de alinhamento",
            descricao="Contrato prorrogado com empresa parceira.",
        ),
        autor=autor,
    )
    assert obs.aluno_id == aluno_id
    assert obs.contrato_id == contrato_id
    assert obs.ciclo_referencia == "2026.2"
    assert obs.autor_nome == "Coord. Helena"
