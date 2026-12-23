import os
import uuid
from typing import Dict, Any, Optional
import httpx
from fastapi import HTTPException, status
from dotenv import load_dotenv

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")

class SupabaseAuthService:
    @staticmethod
    async def signup(email: str, password: str) -> Optional[uuid.UUID]:
        if not SUPABASE_URL:
            return None

        if SUPABASE_SERVICE_ROLE_KEY:
            admin_url = f"{SUPABASE_URL}/auth/v1/admin/users"
            admin_headers = {
                "apikey": SUPABASE_SERVICE_ROLE_KEY,
                "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
                "Content-Type": "application/json"
            }
            admin_payload = {
                "email": email,
                "password": password,
                "email_confirm": True
            }
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.post(admin_url, json=admin_payload, headers=admin_headers)
                if res.status_code in [200, 201]:
                    data = res.json()
                    user_id_str = data.get("id") or (data.get("user") or {}).get("id")
                    if user_id_str:
                        return uuid.UUID(user_id_str)

        if not SUPABASE_ANON_KEY:
            return None

        url = f"{SUPABASE_URL}/auth/v1/signup"
        headers = {
            "apikey": SUPABASE_ANON_KEY,
            "Content-Type": "application/json"
        }
        payload = {
            "email": email,
            "password": password
        }

        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(url, json=payload, headers=headers)
            if response.status_code in [200, 201]:
                data = response.json()
                user_id_str = data.get("id") or (data.get("user") or {}).get("id")
                if user_id_str:
                    return uuid.UUID(user_id_str)
            return None

    @staticmethod
    async def login(email: str, password: str) -> Dict[str, Any]:
        if not SUPABASE_URL or not SUPABASE_ANON_KEY:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Configuracoes do Supabase nao encontradas."
            )

        url = f"{SUPABASE_URL}/auth/v1/token?grant_type=password"
        headers = {
            "apikey": SUPABASE_ANON_KEY,
            "Content-Type": "application/json"
        }
        payload = {
            "email": email,
            "password": password
        }

        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(url, json=payload, headers=headers)
            if response.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="E-mail ou senha inválidos."
                )
            return response.json()

    @staticmethod
    async def recover_password(email: str) -> None:
        if not SUPABASE_URL or not SUPABASE_ANON_KEY:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Serviço de autenticação não configurado."
            )

        url = f"{SUPABASE_URL}/auth/v1/recover"
        headers = {
            "apikey": SUPABASE_ANON_KEY,
            "Content-Type": "application/json",
        }
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.post(url, json={"email": email}, headers=headers)
                if response.status_code >= 500:
                    raise HTTPException(
                        status_code=status.HTTP_502_BAD_GATEWAY,
                        detail="Não foi possível enviar o e-mail de recuperação agora. Tente novamente."
                    )
        except httpx.HTTPError:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Não foi possível conectar ao serviço de e-mail. Tente novamente."
            )

    @staticmethod
    async def change_password(email: str, current_password: str, new_password: str) -> None:
        auth_data = await SupabaseAuthService.login(email, current_password)
        access_token = auth_data.get("access_token")
        if not access_token:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Senha atual inválida."
            )

        url = f"{SUPABASE_URL}/auth/v1/user"
        headers = {
            "apikey": SUPABASE_ANON_KEY,
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        }
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.put(url, json={"password": new_password}, headers=headers)
            if response.status_code not in (200, 204):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Não foi possível atualizar a senha. Verifique os requisitos da nova senha."
                )

    @staticmethod
    async def delete_user(supabase_user_id: uuid.UUID) -> bool:
        if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
            return False
        admin_url = f"{SUPABASE_URL}/auth/v1/admin/users/{supabase_user_id}"
        admin_headers = {
            "apikey": SUPABASE_SERVICE_ROLE_KEY,
            "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
        }
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.delete(admin_url, headers=admin_headers)
                return res.status_code in (200, 204)
        except httpx.HTTPError:
            return False
