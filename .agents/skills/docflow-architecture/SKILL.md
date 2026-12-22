---
name: docflow-architecture
description: Guia arquitetural DDD-Lite, regras de negócio críticas, identidade visual e restrições de segurança do projeto DocFlow. Use antes de criar, editar ou refatorar qualquer módulo no backend (FastAPI) ou frontend (Next.js).
---

# DocFlow — Padrão Arquitetural & Regras de Negócio (DDD-Lite)

## 1. Visão Geral e Princípio Inviolável
O DocFlow é uma plataforma B2B multi-tenant para guarda, conformidade e validação documental de **Jovens Aprendizes** e **Estagiários**.
- **Nunca misture** regra de negócio em rotas FastAPI, repositórios SQLAlchemy, componentes React ou contextos globais.
- **Nunca silencie erros de persistência** com `.catch(() => {})` ou `try/except: pass` simulando sucesso em `localStorage`.

---

## 2. Estrutura DDD-Lite

### 2.1. Backend (`backend/app/`)
Dependência estrita de fora para dentro (`infrastructure` → `application` → `domain`):
- `domain/<dominio>/`: Entidades, Value Objects (`CPF`, `CNPJ`, `VigenciaContrato`), Enums, Exceções de Domínio e Interfaces de Repositório (`ABC`). **Proibido** importar FastAPI, SQLAlchemy, Pydantic HTTP ou `httpx`.
- `application/<dominio>/use_cases/`: Casos de Uso (1 responsabilidade por classe/função). Coordena repositórios via Unit of Work, Storage R2, Auth e Auditoria.
- `infrastructure/database/`: Models SQLAlchemy, migrations Alembic e Repositórios concretos. **Repositórios só usam `flush()`, nunca `commit()`** — o `commit`/`rollback` pertence ao Unit of Work / sessão da requisição.
- `infrastructure/api/routes/`: Controllers finos. Apenas valida entrada, injeta `tenant_id` + `current_user` (RBAC), executa o UseCase e converte erros de domínio em HTTP (`400`, `401`, `403`, `404`, `409`, `422`).

### 2.2. Frontend (`frontend/src/`)
- `shared/`: `api/` (cliente HTTP único), `auth/` (sessão e proteção de rotas), `config/` (menu único por perfil), `ui/` (componentes base).
- `domains/<dominio>/`: organizado internamente em `domain/`, `application/`, `infrastructure/` e `ui/`.
  - Domínios ativos: `identidade-acesso`, `parceiros`, `vinculos`, `documentos`, `auditoria-lgpd`.
  - Domínios evolutivos: `comunicacao` (avisos/notificações), `acompanhamento` (ocorrências/agenda).
- `app/`: Apenas páginas/rotas App Router compondo componentes de `domains/*/ui`. **Proibido** manter regras de cálculo ou chamadas `fetch` diretas nas páginas ou em `AppContext`.

---

## 3. Regras de Negócio Obrigatórias

1. **`Aprendiz` vs. `Estagiário` (Separação Estrita)**
   - Todo estudante possui `tipo_vinculo` explícito (`APRENDIZ` ou `ESTAGIARIO`).
   - `APRENDIZ` usa `dados_aprendiz` (CTPS, série, CBO, curso de aprendizagem, contrato de aprendizagem) e checklist próprio (`COMPROVANTE_MATRICULA` como Frequência Escolar + `CONTRATO_APRENDIZAGEM`).
   - `ESTAGIARIO` usa `dados_estagiario` (TCE, apólice de seguro, seguradora, supervisor na empresa, curso superior/técnico, semestre) e checklist próprio (`COMPROVANTE_MATRICULA` como Declaração de Matrícula + `TERMO_COMPROMISSO_ESTAGIO` + `APOLICE_SEGURO`).
   - **Fonte única de verdade:** o checklist obrigatório e os enums de `TipoDocumento` devem estar sincronizados entre backend e frontend. Nunca criar tipos de documento no frontend inexistentes no enum do banco sem migration prévia.

2. **Vínculo `Instituição` ↔ `Empresa` ↔ `Turma` ↔ `Aluno` ↔ `Contrato`**
   - Todo registro operacional pertence a um único `tenant_id` e as relações (`instituicao_id`, `empresa_id`, `turma_id`, `aluno_id`) devem ser validadas dentro do mesmo `tenant_id`.
   - Tanto `APRENDIZ` quanto `ESTAGIARIO` mantêm vínculo com `Instituição` de Ensino e `Empresa` Concedente; **proibido** ocultar instituição por modalidade ou preencher nomes hardcoded de instituição/empresa como fallback.
   - Contratos devem validar `data_inicio <= data_fim`.

3. **Validação e Recusa Documental com Justificativa Obrigatória**
   - Aprovação e recusa são restritas a operadores autorizados (`COORDENADOR`, `RH`, `ADMIN`).
   - **Recusa (`RECUSADO`) exige `justificativa_recusa` não vazia (`trim().length > 0`)** validada tanto na UI quanto no UseCase de domínio no backend (retornar `422` se ausente ou em branco).
   - Não aprovar/recusar documento em estado `PENDENTE` (sem arquivo enviado).

4. **Cálculo Único de Conformidade**
   - Apenas documentos obrigatórios com status `APROVADO` contam como regularizados no percentual de conformidade. `EM_ANALISE` não deve ser contabilizado como "100% em dia".
   - Documentos `RECUSADO` ou `EXPIRADO` colocam o estudante em risco `CRITICO`.

5. **Segurança, LGPD e Auditoria**
   - Upload aceita apenas **PDF, JPEG ou PNG** até **10 MB**, validando **Magic Bytes**, calculando **SHA-256** e armazenando no Cloudflare R2 sob caminho com `tenant_id` e UUID/hash.
   - Download de arquivos somente via URL pré-assinada temporária; respeitar o modo de tarjamento LGPD na visualização.
   - Toda operação sensível (`UPLOAD`, `APROVACAO`, `RECUSA`, `DOWNLOAD`, alteração de perfil/cadastro) gera registro imutável em `audit_logs`.
   - **Proibido** liberar rotas da API apenas com `X-Tenant-ID` sem autenticação de usuário e checagem de perfil, ou usar fallback de login privilegiado no frontend.

---

## 4. Identidade Visual Obrigatória (UI)

- **Cor Primária Institucional:** `#085078` (hover `#063f60`; foco `focus:border-[#085078]`).
- **Superfícies e Fundos:**
  - Fundo geral da aplicação: `bg-slate-50 dark:bg-slate-950`
  - Cards e containers principais: `bg-white dark:bg-slate-900`
  - Painéis secundários: `bg-slate-50 dark:bg-slate-800/50`
- **Bordas e Cantos:**
  - Bordas padrão: `border border-slate-200 dark:border-slate-800`
  - Raio padrão de cards, inputs, modais e botões: **`rounded-lg`** (evitar `rounded-2xl`/`rounded-3xl` em novos componentes de painel).
- **Semântica de Status:**
  - Aprovado / Regular: `emerald` (`border-emerald-500`, badges `emerald-*`)
  - Em Análise / Atenção / Vencendo: `amber` (`border-amber-500`, badges `amber-*`)
  - Recusado / Crítico / Expirado: `rose` (`border-rose-500`, badges `rose-*`)
  - Pendente: `slate` (`border-slate-300 dark:border-slate-700`)
- **Tipografia:** `Plus Jakarta Sans` (interface) e `JetBrains Mono` (`font-mono` para CPF, CNPJ, matrícula, hash SHA-256 e números de contrato).

---

## 5. Checklist Obrigatório Antes de Finalizar Qualquer Mudança

1. **Alinhamento Backend ↔ Frontend:** enums (`TipoVinculo`, `TipoDocumento`, `StatusDocumento`, `PerfilUsuario`) e payloads conferidos ponta a ponta.
2. **Sem quebra de multi-tenancy/RBAC:** toda consulta filtra por `tenant_id` e respeita o escopo do perfil logado.
3. **Verificações obrigatórias após alteração:**
   - Backend: rodar `pytest` em `backend/` (incluindo testes de validadores, multi-tenancy e contratos) e checar migrations Alembic se houver mudança de schema.
   - Frontend: rodar `npm run lint` e `npm run build` em `frontend/` sem erros de TypeScript.
