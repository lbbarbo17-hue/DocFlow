import uuid
from typing import Optional
from app.domain.documentos.policies import validar_parecer_documento
from app.domain.enums import StatusDocumento
from app.domain.repositories.documento import IDocumentoRepository
from app.infrastructure.database.audit import create_audit_entry
from app.infrastructure.database.models.documento import Documento


class DocumentoNaoEncontradoError(LookupError):
    """Erro disparado quando o documento nao pertence ao tenant ou nao existe."""


class ValidateDocumentoUseCase:
    """Caso de uso para aprovacao ou recusa fundamentada de documento."""

    def __init__(self, doc_repo: IDocumentoRepository) -> None:
        self._doc_repo = doc_repo

    async def execute(
        self,
        documento_id: uuid.UUID,
        tenant_id: uuid.UUID,
        novo_status: StatusDocumento,
        justificativa_recusa: Optional[str],
        validado_por_user_id: Optional[uuid.UUID] = None,
    ) -> Documento:
        doc = await self._doc_repo.get_by_id(entity_id=documento_id, tenant_id=tenant_id)
        if not doc:
            raise DocumentoNaoEncontradoError("Documento nao encontrado.")

        justificativa_normalizada = validar_parecer_documento(
            novo_status=novo_status,
            justificativa_recusa=justificativa_recusa,
        )

        doc.status = novo_status
        doc.justificativa_recusa = justificativa_normalizada
        doc.validado_por_user_id = validado_por_user_id

        doc_atualizado = await self._doc_repo.update(doc)

        session = getattr(self._doc_repo, "session", None) or getattr(self._doc_repo, "_session", None)
        if session is not None:
            audit_action = (
                "DOCUMENT_APPROVAL"
                if novo_status == StatusDocumento.APROVADO
                else "DOCUMENT_REJECTION"
            )
            try:
                await create_audit_entry(
                    session=session,
                    action=audit_action,
                    resource_type="Documento",
                    resource_id=doc.id,
                    tenant_id=tenant_id,
                    user_id=validado_por_user_id,
                    detalhes={
                        "status": str(novo_status),
                        "justificativa": justificativa_normalizada,
                        "file_hash": doc.file_hash,
                    },
                )
            except Exception:
                pass

        return doc_atualizado
