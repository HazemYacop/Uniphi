# Uniphi

University quiz workspace for instructors and students. A single Go binary serves the REST API, action endpoints, and embedded React frontend.

## Stack

- **Backend:** Go (`net/http`, `pgx/v5`) under `internal/`
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, React Router under `web/src/`
- **Database:** PostgreSQL with RLS and RPCs (`database/schema/00_complete_schema.sql`)
- **Auth:** Clerk (`@clerk/react` on the frontend, JWT verification + Backend API in Go)
- **Storage:** Cloudflare R2 (`R2_BUCKET=uniphi` with `profile-images/` and `quizzes-images/` folders)
- **Email:** Brevo for email-change OTP verification

## Project Structure

```text
Dockerfile               Multi-stage build: Node builds web/dist, Go embeds it
main.go                 Entrypoint, embeds web/dist, serves SPA + API
internal/
  config/               Runtime configuration and .env.local loader
  db/                   pgx pool and per-user RLS transactions
  auth/                 Clerk JWT verification and user lookup
  storage/              Cloudflare R2 upload, delete, and signed URLs
  api/                  REST handlers, action endpoints, and page loaders
web/
  src/pages/            Route pages (auth, student, instructor, exam)
  src/components/       UI primitives, layouts, and feature components
  src/lib/              API client, session context, i18n, and helpers
database/
  schema/               Complete schema and modular SQL definitions
  migrations/           Incremental SQL migrations
```

## Prerequisites

- Go 1.26+
- Node.js 20.9+ and npm
- PostgreSQL 15+
- Clerk application keys (optional in local dev mode)
- Cloudflare R2 bucket and Brevo API key (for image uploads and email change)

## Environment Setup

Copy `.env.local.example` to `.env.local` in the project root and fill in your values:

| Variable | Description |
| --- | --- |
| `DATABASE_URL` (or `NEON_DATABASE_URL`) | PostgreSQL connection string |
| `PORT` | HTTP server port (default `8080`) |
| `APP_URL` (or `NEXT_PUBLIC_APP_URL`) | Public base URL (e.g. `http://localhost:8080`) |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk publishable key (read by both Vite and Go) |
| `CLERK_SECRET_KEY` | Clerk Backend API secret key |
| `CLERK_ISSUER`, `CLERK_JWKS_URL`, `CLERK_API_URL` | Optional Clerk overrides (derived from publishable key by default) |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Cloudflare R2 credentials |
| `R2_BUCKET` | R2 bucket name (default `uniphi`) |
| `R2_PROFILE_IMAGES_PREFIX`, `R2_QUESTION_IMAGES_PREFIX` | Optional folder prefixes (default `profile-images` and `quizzes-images`) |
| `R2_PUBLIC_URL` | Optional public R2 URL |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` | Brevo transactional email settings |
| `EMAIL_CHANGE_OTP_SECRET` | Secret used to hash email-change OTP codes |
| `WEB_DIR` | Optional path to serve `web/dist` from disk instead of the embedded assets |
| `UNIPHI_DEV_AUTH` | Set to `1` to enable local dev auth headers (never enable in production) |

## Database Setup

Apply the complete schema to a fresh PostgreSQL database:

```bash
psql "$DATABASE_URL" -f database/schema/00_complete_schema.sql
```

For existing databases, apply the incremental scripts in `database/migrations/` in order.

## Development

Build the frontend once so `web/dist` exists for Go's `//go:embed`, then run the backend and Vite dev server in two terminals:

```bash
# Terminal 1: Go backend (http://127.0.0.1:8080)
go run .

# Terminal 2: Vite frontend with HMR (http://127.0.0.1:5173, proxies /api to :8080)
cd web
npm install
npm run dev
```

Open `http://127.0.0.1:5173` in your browser. Restart `go run .` when you modify Go files; frontend changes hot-reload automatically.

## Production Build

```bash
cd web
npm ci
npm run build
cd ..
go build -o uniphi-server .
./uniphi-server
```

## Docker / Railway Deployment

The root `Dockerfile` builds the React frontend (Node stage) and then compiles the Go binary with the embedded `web/dist` (Go stage), and runs the result on a minimal Alpine image. Railway detects the Dockerfile automatically. Without `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, the frontend falls back to the local dev sign-in card.

Railway setup:

1. Create a service from this repo (Dockerfile deploy type).
2. Add a PostgreSQL service (e.g. Railway Postgres) and set `DATABASE_URL` on the web service.
3. Pass `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` as a Docker build argument (Railway: set it in the service's build environment); Vite exposes it to the frontend bundle via its `NEXT_PUBLIC_` env prefix. Set the remaining runtime env vars from the Environment Setup table (`APP_URL`, Clerk secret/issuer keys, R2, Brevo, `EMAIL_CHANGE_OTP_SECRET`), and `APP_URL` to the service's public `*.up.railway.app` URL.
4. Deploy. Railway injects `PORT` if you use one; the server defaults to `8080`.

## Development Auth (Optional)

When `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` is omitted, the login page renders a local dev sign-in card. Run the Go server with `UNIPHI_DEV_AUTH=1` to accept `X-Dev-User-Id`, `X-Dev-Email`, `X-Dev-Name`, and `X-Dev-Role` (`student` or `instructor`). Never enable `UNIPHI_DEV_AUTH` in production.

## API Overview

- `GET /api/session`, `GET /api/server-time`, `GET /api/shell`
- `POST /api/actions/{action}`: form/JSON action endpoints returning `{ error, success, redirect, ... }`
- `GET /api/student/...`: student dashboard, classes, quizzes, results, complaints, notifications, leaderboard
- `GET /api/instructor/...`: instructor dashboard, classes, quizzes, results, complaints, invitations, notifications
- `GET /api/exam/quiz/{quizId}/lobby|take|submitted|simulate`: exam room endpoints
- `POST /api/quizzes/...`, `POST /api/attempts/...`: quiz lifecycle, answers, proctoring events, and submissions
