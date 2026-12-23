import uuid
from datetime import date
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, Form, status
from app.domain.enums import (
    FaseDocumentoContrato,
    PerfilUsuario,
    TipoDocumento,
    StatusDocumento,
)
from app.domain.documentos.policies import JustificativaRecusaObrigatoriaError
from app.domain.schemas.documento import DocumentoRead, DocumentoValidate
from app.domain.solicitacoes.policies import SolicitacaoBloqueadaError
from app.application.documentos.use_cases import (
    ArquivoInvalidoError,
    ConflitoDocumentoError,
    DocumentoNaoEncontradoError,
    UploadDocumentoUseCase,
    ValidateDocumentoUseCase,
)
from app.application.services.storage_service import R2StorageService
from app.infrastructure.database.audit import record_audit_if_session
from app.infrastructure.database.models.usuario import Usuario
from app.infrastructure.repositories.documento_repository import SQLAlchemyDocumentoRepository
from app.infrastructure.repositories.aluno_repository import SQLAlchemyAlunoRepository
from app.infrastructure.repositories.solicitacao_repository import SQLAlchemySolicitacaoRepository
from app.infrastructure.api.dependencies import (
    STAFF_ROLES,
    get_current_tenant_id,
    get_documento_repository,
    get_aluno_repository,
    get_solicitacao_repository,
    get_storage_service,
    require_authenticated_user,
    require_roles,
)

router = APIRouter(prefix="/documentos", tags=["Documentos"])


async def _ensure_documento_aluno_access(
    current_user: Usuario,
    aluno_id: uuid.UUID,
    tenant_id: uuid.UUID,
    aluno_repo: SQLAlchemyAlunoRepository,
) -> None:
    if current_user.perfil != PerfilUsuario.ESTUDANTE:
        return
    aluno = await aluno_repo.get_by_id(entity_id=aluno_id, tenant_id=tenant_id)
    if not aluno or aluno.email.lower() != current_user.email.lower():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Estudante so pode acessar seus proprios documentos.",
        )

@router.post("/upload", response_model=DocumentoRead, status_code=status.HTTP_201_CREATED)
async def upload_documento(
    file: UploadFile = File(...),
    aluno_id: uuid.UUID = Form(...),
    tipo: TipoDocumento = Form(...),
    data_validade: Optional[date] = Form(None),
    solicitacao_id: Optional[uuid.UUID] = Form(None),
    contrato_id: Optional[uuid.UUID] = Form(None),
    fase_contrato: FaseDocumentoContrato = Form(FaseDocumentoContrato.CONTRATACAO),
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
    doc_repo: SQLAlchemyDocumentoRepository = Depends(get_documento_repository),
    solicitacao_repo: SQLAlchemySolicitacaoRepository = Depends(get_solicitacao_repository),
    storage_service: R2StorageService = Depends(get_storage_service)
):
    content = await file.read()
    use_case = UploadDocumentoUseCase(
        aluno_repo=aluno_repo,
        doc_repo=doc_repo,
        storage_service=storage_service,
        solicitacao_repo=solicitacao_repo,
    )
    try:
        return await use_case.execute(
            tenant_id=tenant_id,
            aluno_id=aluno_id,
            tipo=tipo,
            file_bytes=content,
            filename=file.filename or "documento",
            current_user=current_user,
            data_validade=data_validade,
            solicitacao_id=solicitacao_id,
            contrato_id=contrato_id,
            fase_contrato=fase_contrato,
        )
    except DocumentoNaoEncontradoError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except SolicitacaoBloqueadaError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc))
    except ArquivoInvalidoError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except ConflitoDocumentoError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))

@router.get("/aluno/{aluno_id}", response_model=List[DocumentoRead], status_code=status.HTTP_200_OK)
async def list_documentos_aluno(
    aluno_id: uuid.UUID,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
    doc_repo: SQLAlchemyDocumentoRepository = Depends(get_documento_repository)
):
    await _ensure_documento_aluno_access(current_user, aluno_id, tenant_id, aluno_repo)
    return await doc_repo.list_by_aluno(aluno_id=aluno_id, tenant_id=tenant_id)

@router.get("/{documento_id}", response_model=DocumentoRead, status_code=status.HTTP_200_OK)
async def get_documento(
    documento_id: uuid.UUID,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
    doc_repo: SQLAlchemyDocumentoRepository = Depends(get_documento_repository)
):
    doc = await doc_repo.get_by_id(entity_id=documento_id, tenant_id=tenant_id)
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Documento nao encontrado."
        )
    await _ensure_documento_aluno_access(current_user, doc.aluno_id, tenant_id, aluno_repo)
    return doc

@router.get("/{documento_id}/download-url", status_code=status.HTTP_200_OK)
async def get_documento_download_url(
    documento_id: uuid.UUID,
    redacted: bool = Query(True),
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
    doc_repo: SQLAlchemyDocumentoRepository = Depends(get_documento_repository),
    storage_service: R2StorageService = Depends(get_storage_service)
):
    doc = await doc_repo.get_by_id(entity_id=documento_id, tenant_id=tenant_id)
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Documento nao encontrado."
        )
    await _ensure_documento_aluno_access(current_user, doc.aluno_id, tenant_id, aluno_repo)
    url = storage_service.generate_download_url(file_path=doc.storage_path)
    await record_audit_if_session(
        session_or_repo=doc_repo,
        action="DOCUMENT_VIEW_REDACTED" if redacted else "DOCUMENT_VIEW_UNMASKED",
        resource_type="Documento",
        resource_id=doc.id,
        tenant_id=tenant_id,
        user_id=current_user.id,
        detalhes={
            "userNome": current_user.nome,
            "userRole": current_user.perfil.value if hasattr(current_user.perfil, "value") else str(current_user.perfil),
            "detalhes": (
                "Visualização de documento com tarjamento LGPD."
                if redacted
                else "Visualização de documento sem tarjamento (dados revelados)."
            ),
            "status": "SUCCESS",
        },
    )
    return {"download_url": url, "redacted": redacted}

@router.post("/{documento_id}/validate", response_model=DocumentoRead, status_code=status.HTTP_200_OK)
async def validate_documento(
    documento_id: uuid.UUID,
    payload: DocumentoValidate,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_roles(*STAFF_ROLES)),
    doc_repo: SQLAlchemyDocumentoRepository = Depends(get_documento_repository),
    solicitacao_repo: SQLAlchemySolicitacaoRepository = Depends(get_solicitacao_repository),
):
    use_case = ValidateDocumentoUseCase(doc_repo, solicitacao_repo=solicitacao_repo)
    try:
        return await use_case.execute(
            documento_id=documento_id,
            tenant_id=tenant_id,
            novo_status=payload.status,
            justificativa_recusa=payload.justificativa_recusa,
            validado_por_user_id=payload.validado_por_user_id or current_user.id,
            ator_nome=current_user.nome,
        )
    except DocumentoNaoEncontradoError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        )
    except JustificativaRecusaObrigatoriaError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        )

@router.get("", response_model=List[DocumentoRead], status_code=status.HTTP_200_OK)
async def list_all_documentos(
    skip: int = 0,
    limit: int = 100,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
    doc_repo: SQLAlchemyDocumentoRepository = Depends(get_documento_repository)
):
    if current_user.perfil == PerfilUsuario.ESTUDANTE:
        aluno = await aluno_repo.get_by_email(email=current_user.email, tenant_id=tenant_id)
        if not aluno:
            return []
        return await doc_repo.list_by_aluno(aluno_id=aluno.id, tenant_id=tenant_id)
    return await doc_repo.list_all(tenant_id=tenant_id, skip=skip, limit=limit)

@router.delete("/{documento_id}", status_code=status.HTTP_200_OK)
async def delete_documento(
    documento_id: uuid.UUID,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_roles(*STAFF_ROLES)),
    doc_repo: SQLAlchemyDocumentoRepository = Depends(get_documento_repository),
    storage_service: R2StorageService = Depends(get_storage_service)
):
    doc = await doc_repo.get_by_id(entity_id=documento_id, tenant_id=tenant_id)
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Documento nao encontrado."
        )

    storage_service.delete_file(file_path=doc.storage_path)
    await doc_repo.delete(entity_id=documento_id, tenant_id=tenant_id)
    await record_audit_if_session(
        session_or_repo=doc_repo,
        action="DOCUMENT_DELETED",
        resource_type="Documento",
        resource_id=documento_id,
        tenant_id=tenant_id,
        user_id=current_user.id,
        detalhes={
            "userNome": current_user.nome,
            "userRole": current_user.perfil.value if hasattr(current_user.perfil, "value") else str(current_user.perfil),
            "detalhes": f"Documento excluído (ID {documento_id}).",
            "status": "SUCCESS",
        },
    )
    return {"message": "Documento excluído com sucesso."}
