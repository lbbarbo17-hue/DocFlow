import uuid
import csv
import io
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, status, Response
from app.domain.enums import PerfilUsuario, TipoVinculo
from app.domain.documentos.policies import get_required_documents_by_vinculo
from app.domain.vinculos.exceptions import (
    ConflitoCadastroError,
    EntidadeVinculoNaoEncontradaError,
)
from app.domain.schemas.aluno import AlunoCreate, AlunoUpdate, AlunoRead
from app.application.vinculos.use_cases import CadastrarEstudanteUseCase
from app.infrastructure.database.audit import record_audit_if_session
from app.infrastructure.database.models.aluno import DadosAprendiz, DadosEstagiario
from app.infrastructure.database.models.usuario import Usuario
from app.infrastructure.repositories.aluno_repository import SQLAlchemyAlunoRepository
from app.infrastructure.repositories.catalogo_repository import (
    SQLAlchemyEmpresaRepository,
    SQLAlchemyInstituicaoRepository,
)
from app.infrastructure.repositories.turma_repository import SQLAlchemyTurmaRepository
from app.infrastructure.repositories.usuario_repository import SQLAlchemyUsuarioRepository
from app.infrastructure.api.dependencies import (
    STAFF_ROLES,
    get_current_tenant_id,
    get_aluno_repository,
    get_empresa_repository,
    get_instituicao_repository,
    get_storage_service,
    get_turma_repository,
    get_usuario_repository,
    require_authenticated_user,
    require_roles,
)
from app.application.services.file_validator import compute_file_hash_and_size
from app.application.services.storage_service import R2StorageService

router = APIRouter(prefix="/alunos", tags=["Alunos"])

def _ensure_aluno_access(current_user: Usuario, aluno_email: str) -> None:
    if (
        current_user.perfil == PerfilUsuario.ESTUDANTE
        and aluno_email.lower() != current_user.email.lower()
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Estudante so pode acessar seus proprios dados.",
        )


@router.post("", response_model=AlunoRead, status_code=status.HTTP_201_CREATED)
async def create_aluno(
    aluno_in: AlunoCreate,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_roles(*STAFF_ROLES)),
    repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
    usuario_repo: SQLAlchemyUsuarioRepository = Depends(get_usuario_repository),
    instituicao_repo: SQLAlchemyInstituicaoRepository = Depends(get_instituicao_repository),
    empresa_repo: SQLAlchemyEmpresaRepository = Depends(get_empresa_repository),
    turma_repo: SQLAlchemyTurmaRepository = Depends(get_turma_repository),
):
    use_case = CadastrarEstudanteUseCase(
        aluno_repo=repo,
        usuario_repo=usuario_repo,
        instituicao_repo=instituicao_repo,
        empresa_repo=empresa_repo,
        turma_repo=turma_repo,
    )
    try:
        criado = await use_case.execute(tenant_id=tenant_id, aluno_in=aluno_in)
        await record_audit_if_session(
            session=getattr(repo, "session", None),
            action="STUDENT_CREATED",
            resource_type="Estudante",
            resource_id=getattr(criado, "id", None),
            tenant_id=tenant_id,
            user_id=current_user.id,
            detalhes={
                "userNome": current_user.nome,
                "userRole": current_user.perfil.value if hasattr(current_user.perfil, "value") else str(current_user.perfil),
                "detalhes": f"Estudante cadastrado(a): {getattr(criado, 'nome', aluno_in.nome)} ({getattr(criado, 'matricula', aluno_in.matricula)}).",
                "status": "SUCCESS",
            },
        )
        return criado
    except ConflitoCadastroError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        )
    except EntidadeVinculoNaoEncontradaError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        )

@router.get("", response_model=List[AlunoRead], status_code=status.HTTP_200_OK)
async def list_alunos(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository)
):
    if current_user.perfil == PerfilUsuario.ESTUDANTE:
        proprio = await repo.get_by_email(email=current_user.email, tenant_id=tenant_id)
        return [proprio] if proprio else []
    return await repo.list_all(tenant_id=tenant_id, skip=skip, limit=limit)

@router.get("/export", status_code=status.HTTP_200_OK)
async def export_alunos_csv(
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    _: Usuario = Depends(require_roles(*STAFF_ROLES)),
    repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository)
):
    alunos = await repo.list_all(tenant_id=tenant_id, skip=0, limit=1000)
    output = io.StringIO()
    output.write("\ufeff")
    writer = csv.writer(output, delimiter=";")
    writer.writerow(["Nome", "Matricula", "CPF", "Email", "Status", "Ativo"])
    for aluno in alunos:
        writer.writerow([
            aluno.nome,
            aluno.matricula,
            aluno.cpf,
            aluno.email,
            aluno.status.value if hasattr(aluno.status, "value") else str(aluno.status),
            "Sim" if aluno.ativo else "Nao"
        ])
    content = output.getvalue()
    return Response(
        content=content,
        media_type="text/csv",
        headers={
            "Content-Disposition": "attachment; filename=relatorio_estudantes.csv"
        }
    )

@router.get("/{aluno_id}", response_model=AlunoRead, status_code=status.HTTP_200_OK)
async def get_aluno(
    aluno_id: uuid.UUID,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository)
):
    aluno = await repo.get_by_id(entity_id=aluno_id, tenant_id=tenant_id)
    if not aluno:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Aluno nao encontrado."
        )
    _ensure_aluno_access(current_user, aluno.email)
    return aluno

@router.get("/{aluno_id}/documentos-obrigatorios", status_code=status.HTTP_200_OK)
async def get_aluno_required_documents(
    aluno_id: uuid.UUID,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository)
):
    aluno = await repo.get_by_id(entity_id=aluno_id, tenant_id=tenant_id)
    if not aluno:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Aluno nao encontrado."
        )
    _ensure_aluno_access(current_user, aluno.email)
    vinculo = getattr(aluno, "tipo_vinculo", None) or TipoVinculo.APRENDIZ
    return {
        "aluno_id": str(aluno.id),
        "tipo_vinculo": vinculo.value if hasattr(vinculo, "value") else str(vinculo),
        "documentos": get_required_documents_by_vinculo(vinculo),
    }


@router.patch("/{aluno_id}", response_model=AlunoRead, status_code=status.HTTP_200_OK)
async def update_aluno(
    aluno_id: uuid.UUID,
    aluno_in: AlunoUpdate,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_roles(*STAFF_ROLES)),
    repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository)
):
    aluno = await repo.get_by_id(entity_id=aluno_id, tenant_id=tenant_id)
    if not aluno:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Aluno nao encontrado."
        )

    update_data = aluno_in.model_dump(exclude_unset=True)
    dados_aprendiz_in = update_data.pop("dados_aprendiz", None)
    dados_estagiario_in = update_data.pop("dados_estagiario", None)

    for field, value in update_data.items():
        setattr(aluno, field, value)

    if dados_aprendiz_in is not None:
        if aluno.dados_aprendiz is not None:
            for k, v in dados_aprendiz_in.items():
                setattr(aluno.dados_aprendiz, k, v)
        else:
            aluno.dados_aprendiz = DadosAprendiz(tenant_id=tenant_id, **dados_aprendiz_in)

    if dados_estagiario_in is not None:
        if aluno.dados_estagiario is not None:
            for k, v in dados_estagiario_in.items():
                setattr(aluno.dados_estagiario, k, v)
        else:
            aluno.dados_estagiario = DadosEstagiario(tenant_id=tenant_id, **dados_estagiario_in)

    aluno_atualizado = await repo.update(aluno)
    await record_audit_if_session(
        session=getattr(repo, "session", None),
        action="STUDENT_UPDATED",
        resource_type="Estudante",
        resource_id=getattr(aluno_atualizado, "id", aluno_id),
        tenant_id=tenant_id,
        user_id=current_user.id,
        detalhes={
            "userNome": current_user.nome,
            "userRole": current_user.perfil.value if hasattr(current_user.perfil, "value") else str(current_user.perfil),
            "detalhes": f"Cadastro do estudante atualizado: {getattr(aluno_atualizado, 'nome', '')}.",
            "status": "SUCCESS",
        },
    )
    return aluno_atualizado

@router.delete("/{aluno_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_aluno(
    aluno_id: uuid.UUID,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_roles(*STAFF_ROLES)),
    repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository)
):
    removido = await repo.delete(entity_id=aluno_id, tenant_id=tenant_id)
    if not removido:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Aluno nao encontrado."
        )
    await record_audit_if_session(
        session=getattr(repo, "session", None),
        action="STUDENT_DELETED",
        resource_type="Estudante",
        resource_id=aluno_id,
        tenant_id=tenant_id,
        user_id=current_user.id,
        detalhes={
            "userNome": current_user.nome,
            "userRole": current_user.perfil.value if hasattr(current_user.perfil, "value") else str(current_user.perfil),
            "detalhes": f"Estudante removido (ID {aluno_id}).",
            "status": "SUCCESS",
        },
    )
    return None

@router.post("/{aluno_id}/avatar", response_model=AlunoRead, status_code=status.HTTP_200_OK)
async def upload_aluno_avatar(
    aluno_id: uuid.UUID,
    file: UploadFile = File(...),
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
    storage_service: R2StorageService = Depends(get_storage_service)
):
    aluno = await repo.get_by_id(entity_id=aluno_id, tenant_id=tenant_id)
    if not aluno:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Aluno nao encontrado."
        )
    _ensure_aluno_access(current_user, aluno.email)

    content = await file.read()
    try:
        sha256_hash, _, mime_type = compute_file_hash_and_size(content)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc)
        )

    if mime_type not in ["image/jpeg", "image/png"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Foto de perfil deve ser imagem JPEG ou PNG."
        )

    ext = "jpg" if mime_type == "image/jpeg" else "png"
    storage_path = f"tenants/{tenant_id}/alunos/{aluno_id}/avatar_{sha256_hash[:8]}.{ext}"

    storage_service.upload_file(
        file_bytes=content,
        file_path=storage_path,
        content_type=mime_type
    )

    aluno.avatar_path = storage_path
    aluno_atualizado = await repo.update(aluno)
    return aluno_atualizado

@router.get("/{aluno_id}/avatar-url", status_code=status.HTTP_200_OK)
async def get_aluno_avatar_url(
    aluno_id: uuid.UUID,
    tenant_id: uuid.UUID = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(require_authenticated_user),
    repo: SQLAlchemyAlunoRepository = Depends(get_aluno_repository),
    storage_service: R2StorageService = Depends(get_storage_service)
):
    aluno = await repo.get_by_id(entity_id=aluno_id, tenant_id=tenant_id)
    if not aluno:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Aluno nao encontrado."
        )
    _ensure_aluno_access(current_user, aluno.email)

    if not aluno.avatar_path:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Aluno nao possui foto de perfil."
        )

    url = storage_service.generate_download_url(file_path=aluno.avatar_path)
    return {"avatar_url": url}
