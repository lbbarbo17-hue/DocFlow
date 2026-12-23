# GUIA DE TRANSIÇÃO E RECUPERAÇÃO DE MÁQUINA - DOCFLOW

## 1. Links Oficiais
- Repositório GitHub: https://github.com/lbbarbo17-hue/DocFlow.git
- Painel Supabase: https://supabase.com/dashboard/project/vbqfgyyjryvxqafwkyhd
- Painel Render (API Online): https://dashboard.render.com
- Swagger Online: https://docflow-lesl.onrender.com/docs
- Painel Cloudflare R2: https://dash.cloudflare.com

---

## 2. Arquivos de Ambiente Necessários

### backend/.env
```env
DATABASE_URL=postgresql+asyncpg://<USER>:<PASSWORD>@<HOST>:6543/postgres
SUPABASE_URL=https://<PROJECT_REF>.supabase.co
SUPABASE_ANON_KEY=<SUPABASE_ANON_KEY>
SUPABASE_SERVICE_ROLE_KEY=<SUPABASE_SERVICE_ROLE_KEY>
CLOUDFLARE_R2_BUCKET=docflow-documents
CLOUDFLARE_R2_ACCOUNT_ID=<CLOUDFLARE_R2_ACCOUNT_ID>
CLOUDFLARE_R2_ACCESS_KEY_ID=<CLOUDFLARE_R2_ACCESS_KEY_ID>
CLOUDFLARE_R2_SECRET_ACCESS_KEY=<CLOUDFLARE_R2_SECRET_ACCESS_KEY>
```

### frontend/.env.local
```env
NEXT_PUBLIC_SUPABASE_URL=https://<PROJECT_REF>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<SUPABASE_ANON_KEY>
NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
```

---

## 3. Dados Globais de Autenticação
- SuperAdmin: `<ADMIN_EMAIL>`
- Senha: `<ADMIN_PASSWORD>` (armazenada apenas no cofre de senhas da equipe)
- Tenant ID: `<TENANT_ID>`

---

## 4. Instruções de Setup na Máquina Nova
1. git clone https://github.com/lbbarbo17-hue/DocFlow.git
2. cd DocFlow
3. git checkout pre-atualizacao
4. Criar backend/.env e frontend/.env.local
5. Backend: python -m venv .venv && .venv\Scripts\pip install -r requirements.txt && .venv\Scripts\uvicorn app.main:app --reload --port 8000
6. Frontend: npm install && npm run dev
