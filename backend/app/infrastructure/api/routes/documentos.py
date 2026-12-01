import uuid
from datetime import date
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, status
from app.domain.enums import PerfilUsuario, TipoDocumento, StatusDocumento
from app.domain.documentos.policies import JustificativaRecusaObrigatoriaError
from app.domain.schemas.documento import DocumentoRead, DocumentoValidate
from app.application.documentos.use_cases import (
    DocumentoNaoEncontradoError,
    ValidateDocumentoUseCase,
)
from app.application.services.file_validator import compute_file_hash_and_size
from app.application.services.storage_service import R2StorageService
from app.infrastructure.database.models.documento import Documento
from app.infrastructure.database.models.usuario import Usuario
from app.infrastructure.database.audit import create_audit_entry
from app.infrastructure.repositories.documento_repository import SQLAlchemyDocumentoRepository
from app.infrastructure.repositories.aluno_repository import SQLAlchemyAlunoRepository
from app.infrastructure.api.dependencies import (
    STAFF_ROLES,
    get_current_tenant_id,
    get_documento_repository,
    get_aluno_repository,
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
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    aluno_repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
    doc_repo: SQLAlchemyDocumentoRepository = Depends(get_documento_repository),
    storage_service: R2StorageService = Depends(get_storage_service)
):
    aluno = await aluno_repo.get_by_id(entity_id=aluno_id, tenant_id=tenant_id)
    if not aluno:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Aluno nao encontrado neste Tenant."
        )
    if (
        current_user.perfil == PerfilUsuario.ESTUDANTE
        and aluno.email.lower() != current_user.email.lower()
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Estudante so pode enviar documentos para o proprio dossie.",
        )

    content = await file.read()
    try:
        sha256_hash, tamanho_bytes, mime_type = compute_file_hash_and_size(content)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc)
        )

    existing_doc = await doc_repo.get_by_hash(file_hash=sha256_hash, tenant_id=tenant_id)
    if existing_doc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Este arquivo identico ja foi enviado anteriormente."
        )

    safe_filename = file.filename or "documento"
    storage_path = f"tenants/{tenant_id}/alunos/{aluno_id}/{sha256_hash[:16]}_{safe_filename}"

    storage_service.upload_file(
        file_bytes=content,
        file_path=storage_path,
        content_type=mime_type
    )

    novo_documento = Documento(
        tenant_id=tenant_id,
        aluno_id=aluno_id,
        tipo=tipo,
        storage_path=storage_path,
        file_hash=sha256_hash,
        mime_type=mime_type,
        tamanho_bytes=tamanho_bytes,
        status=StatusDocumento.PENDENTE,
        data_validade=data_validade
    )

    documento_salvo = await doc_repo.create(novo_documento)
    try:
        await create_audit_entry(
            session=doc_repo.session,
            action="DOCUMENT_UPLOAD",
            resource_type="Documento",
            resource_id=documento_salvo.id,
            tenant_id=tenant_id,
            detalhes={
                "tipo": str(tipo),
                "filename": safe_filename,
                "file_hash": sha256_hash,
                "aluno_nome": aluno.nome
            }
        )
        await doc_repo.session.commit()
    except Exception:
        pass

    return documento_salvo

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
    return {"download_url": url}

@router.post("/{documento_id}/validate", response_model=DocumentoRead, status_code=status.HTTP_200_OK)
async def validate_documento(
    documento_id: uuid.UUID,
    payload: DocumentoValidate,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_roles(*STAFF_ROLES)),
    doc_repo: SQLAlchemyDocumentoRepository = Depends(get_documento_repository)
):
    use_case = ValidateDocumentoUseCase(doc_repo)
    try:
        return await use_case.execute(
            documento_id=documento_id,
            tenant_id=tenant_id,
            novo_status=payload.status,
            justificativa_recusa=payload.justificativa_recusa,
            validado_por_user_id=payload.validado_por_user_id or current_user.id,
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
    _: Usuario = Depends(require_roles(*STAFF_ROLES)),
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
    return {"message": "Documento e arquivo no R2 excluidos com sucesso."}
