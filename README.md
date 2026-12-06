# LifeOS Agent (SmartDocs)

An AI assistant for the paperwork in your life. Upload a lease, insurance policy, loan agreement, bill or medical record. LifeOS reads it, pulls out the dates, amounts and parties, sets reminders for the deadlines, and answers questions about your documents in plain language.

- Frontend: https://hckprs-ps-eta.vercel.app/
- API: https://smartdocs-3jmq.onrender.com (`/docs` for the OpenAPI UI, `/health` for status)

## The problem

Important documents pile up as PDFs and photos in folders and email. The details that matter are buried in them: when a lease renews, when a premium is due, what the notice period is. People miss renewals, pay late fees, and keep subscriptions they forgot about. Nothing connects the documents to each other either. A medical bill, an insurance policy and a loan may all have deadlines that clash, and nobody notices.

General chatbots don't solve this well. They aren't tied to your files, they can invent details, and sending personal documents to them raises privacy concerns.

## What LifeOS does

- **Reads documents.** Accepts PDF, JPG, PNG, TXT and MD. It extracts text from the PDF text layer, with an OCR fallback for scans.
- **Classifies and extracts.** A small pipeline of LLM steps (classification, extraction, validation) turns each document into structured fields. The validator checks that every extracted date and amount appears word for word in the source text, which cuts down on made-up values.
- **Tracks deadlines.** Extracted dates become reminders. You can export a reminder to your calendar as an `.ics` file.
- **Answers questions.** Chat uses retrieval-augmented generation (RAG). Answers are grounded in your own documents and show which ones they came from.
- **Finds cross-document issues.** The insights engine flags date clashes, renewal risks and unused subscriptions across all your documents.
- **Shares documents.** You can share a document with another user as view or edit, with an optional expiry.
- **Respects privacy.** You can delete your account and all data, and view an audit log of actions on your account.

## Security

| Area | How it's handled |
|---|---|
| Auth | JWT access and refresh tokens, bcrypt password hashing |
| Tenant isolation | Every query is scoped by `user_id`. Vector search filters by user in SQL, not in the prompt. An isolation test suite covers this. |
| Files at rest | Encrypted with Fernet before being stored |
| Abuse | Per-user or per-IP rate limiting (slowapi) |
| Prompt injection | Document text is treated as data. A test PDF with injected instructions is in `docs/test-fixtures/`. |
| Malicious files | Signature and structure checks on upload |
| Audit and deletion | Audit log of user actions. Hard delete on account removal. |

Known limits are documented in `docs/threat-model.md`. For example, JWTs can't be revoked before they expire.

## Architecture

```
Browser (Next.js on Vercel)
        |  HTTPS + JWT
FastAPI (Render)
  routers: auth, documents, chat, reminders, insights, account, notifications
  services: llm (Groq), rag, embeddings, storage, filecheck, jobs, audit
        |
PostgreSQL + pgvector (Supabase)      encrypted files on disk
```

Upload flow: `upload -> text extraction -> classify -> extract -> validate -> save fields -> create reminders -> refresh insights -> chunk and embed`.

More detail: `docs/architecture.md`, `docs/data-flow.md`, `docs/threat-model.md`, `docs/retention-policy.md`.

## Tech stack

| Layer | Technology |
|---|---|
| Backend | Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic |
| Database | PostgreSQL on Supabase, with `pgvector` |
| LLM | Groq (`openai/gpt-oss-120b`) |
| Embeddings | `all-MiniLM-L6-v2`, 384-dim, run locally. Optional. |
| Frontend | Next.js 14 (App Router), TypeScript, Tailwind CSS, framer-motion |
| Hosting | Render (API), Vercel (web), Supabase (database) |

## Repository layout

```
backend/    FastAPI app, migrations, tests, scripts
web/        Next.js frontend
docs/       architecture, data flow, threat model, retention, deployment
android/    placeholder for a future Android app
render.yaml Render blueprint for the backend
```

## Run locally

Requirements: Python 3.12 or newer, Node 18 or newer, a Supabase Postgres database, and a Groq API key.

**Backend**
```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
# optional, enables vector RAG locally (large download):
# pip install -r requirements-embeddings.txt
copy .env.example .env     # then fill in the values below
alembic upgrade head
uvicorn app.main:app --reload
```

Key `.env` values:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Supabase connection string (use the Session pooler) |
| `JWT_SECRET` | Token signing secret, 32+ random characters |
| `DOC_ENCRYPTION_KEY` | Fernet key for files at rest. Never change it once files exist. |
| `LLM_API_KEY`, `LLM_PROVIDER=groq`, `LLM_MODEL` | LLM access |
| `CORS_ORIGINS` | Allowed frontend origins, comma-separated |
| `PREWARM_EMBEDDINGS` | `true` to load the embedding model at startup (needs more than 512 MB RAM) |

Generate the secrets:
```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

**Frontend**
```powershell
cd web
npm install
copy .env.example .env.local   # NEXT_PUBLIC_API_BASE=http://127.0.0.1:8000
npm run dev
```
Open http://localhost:3000.

**Tests**
```powershell
cd backend
pytest
```

## API overview

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/register`, `/auth/login`, `/auth/refresh` |
| Documents | `POST /documents/upload`, `GET /documents`, `GET/DELETE /documents/{id}`, `GET /documents/shared-with-me`, `POST /documents/{id}/share` |
| Chat | `POST /chat`, `POST /chat/stream`, `GET /chat/conversations`, `GET /chat/conversations/{id}/messages` |
| Reminders | `GET/POST /reminders`, `PATCH /reminders/{id}`, `GET /reminders/{id}/calendar.ics` |
| Insights | `GET /insights` |
| Account | `GET /account/plan`, `POST /account/upgrade`, `GET /account/audit-log`, `DELETE /account` |
| Ops | `GET /health`, `GET /metrics` |

Full schema at `/docs` on the running API.

## Deployment

The backend runs on Render's free tier, the frontend on Vercel, and the database on Supabase. See `docs/DEPLOYMENT.md` for the steps. Things to know on the free tier:

- The API sleeps after 15 minutes idle, and the first request takes about 50 seconds.
- Render's disk is ephemeral, so uploaded files are lost on restart or redeploy.
- Local embeddings are left out of the default install because they exceed the 512 MB limit. RAG falls back to whole-document grounding.
- Scanned-PDF OCR needs the Tesseract and Poppler binaries, which the plain Python runtime doesn't have.

## Status

Phases 1 to 3 are implemented: MVP, productization and security hardening. `report-features.md` lists every feature and how it was verified. Two deliberate deviations from the original plan: the agent pipeline uses plain orchestrated Groq calls instead of CrewAI, and the job queue is stored in the database instead of Celery and Redis.
