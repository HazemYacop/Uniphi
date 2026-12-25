# AGENTS.md

Instructions for AI coding agents working on **Uniphi**.

## Project Overview

Uniphi is a university quiz workspace served by a single Go binary (`main.go`) that embeds the built React frontend (`web/dist`) and exposes the REST API + action endpoints.

- **Backend (`internal/`)**: Go (`net/http`, `pgx/v5`), config in `internal/config/`, Clerk JWT verification in `internal/auth/`, Cloudflare R2 in `internal/storage/`, handlers and actions in `internal/api/`.
- **Frontend (`web/`)**: React 19 + TypeScript + Vite + Tailwind CSS 4 + React Router under `web/src/`.
- **Database (`database/`)**: PostgreSQL with RLS and RPCs. Complete schema in `database/schema/00_complete_schema.sql`, incremental migrations in `database/migrations/`.
- **Auth**: Clerk Core 3 (`@clerk/react` and `@clerk/react/legacy` via `web/src/shims/`).
- **Storage**: Single Cloudflare R2 bucket (`R2_BUCKET=uniphi`) with `profile-images/` and `quizzes-images/` folders.
- **Email**: Brevo for email-change OTP verification.

## Common Commands

- **Dev (two terminals)**:
  - Backend: `go run .` (listens on `127.0.0.1:8080`, requires `web/dist` to exist for `go:embed`).
  - Frontend: `cd web && npm run dev` (Vite on `127.0.0.1:5173`, proxies `/api` to `127.0.0.1:8080`).
- **Build & Verify**:
  - Frontend: `cd web && npm run build` (runs `tsc --noEmit && vite build`).
  - Backend: `go test ./...`, `go vet ./...`, and `go build -o uniphi-server.exe .`.

---

## Mandatory Working Rules

### 1. Production VPS / Server Access (Strict)
- Never SSH into, run commands on, modify, or perform diagnostics against the production VPS or any production server/database unless the user **explicitly requests it in the current conversation**.
- Never assume permission from credentials, SSH keys, `vps_commands.txt`, deploy scripts, past access, or "read-only" intentions. Do not guess or take initiative.
- If production access seems needed, ask the user first and wait for clear approval before connecting.

### 2. Whole-Codebase Regression, Cleanup & Cross-Reference Checks
- After **every** change, search the entire codebase (`internal/`, `web/src/`, `database/`, configs, and docs) for callers, imports, types, shims, routes, and cross-references that could be affected.
- After **every** update, check for unused code, legacy code, unused dependencies, and dead files across the codebase and remove them to keep the repository clean.
- Keep code clean and concise—avoid redundant comments everywhere; only add comments where the *why* is non-obvious.
- Keep `.env.local` and `.env.local.example` up to date after each update and remove unused keys.

### 3. Post-Update Audit Checklist (Always Check All Four)
After every feature, fix, or refactor, explicitly verify:
1. **Database Schemas & Migrations**:
   - Always keep Go SQL queries, `database/migrations/*.sql`, and **all** `database/schema/*.sql` files (including `database/schema/00_complete_schema.sql`) in sync after every update or edit.
   - Verify any new migration is safe/idempotent and applied to the target database when requested or during testing.
   - Whenever a database change is needed (grants, migrations, fixes, or production data changes), write the exact SQL that must be run in a temporary `.sql` file in the repository root (for example `db_changes.sql`) so the user can apply it to the VPS later. Do not only describe the SQL in chat or bury it in docs.
2. **Security Vulnerabilities ("How can someone hack this after the update?")**:
   - Audit authentication (Clerk JWT verification, `UNIPHI_DEV_AUTH` never enabled in production), authorization/ownership checks (`instructor_id`, `class_instructors`, `student_id`, `quiz_students`), SQL parameterization, R2 object key/path validation (no path traversal or cross-user deletion), file upload size/MIME checks, rate limiting, and security headers.
3. **Notifications**:
   - Verify notification creation, `source_key` deduplication, `notification_preferences` filtering, and unread badge/read-state updates still work.
4. **Languages & Localization (English & Arabic / RTL)**:
   - Verify both `en` and `ar` UI strings/translations are complete, RTL layout mirroring works (`dir="auto"` on user-entered quiz/question text, logical Tailwind properties `ms-*`, `me-*`, `start-*`, `end-*`), and Arabic typography (`Alexandria` under `html[lang="ar"]`) is preserved.

### 4. Test Every Update's Functionality
- Always test what you changed end-to-end (frontend typecheck/build, `go test ./...`, live API endpoints, DB queries, and R2/integrations as applicable) unless the user explicitly tells you not to.
- Always run and check `internal/api/workflow_e2e_test.go` (`go test -v ./internal/api -run TestFullAppWorkflowE2E`) when testing changes, and always update `internal/api/workflow_e2e_test.go` whenever a new feature, endpoint, or action is introduced.
- If testing requires user flows (student/instructor/auth/etc.), create temporary test/fake accounts or test records, verify the behavior, and clean up temporary test data afterward.

### 5. Documentation, Design Skill, and Living `AGENTS.md`
- **Docs**: Never edit `README.md` unless the change is genuinely important and meant to be documented there (for example, major setup, deployment, or architecture changes). Do not add small fixes, routine notes, or minor updates to `README.md`. Keep `DESIGN.md`, `.env.local.example`, and inline docs/comments updated whenever behavior, stack, env vars, or UI patterns change.
- **Docker**: Update `Dockerfile` (and `docker-compose.yml` if present) in the same change whenever the stack, build steps, env vars, ports, or runtime dependencies change. Keep the Go stage tag matching the `go` directive in `go.mod`, the Node stage tag matching the Node version used for `web`, and the runtime Alpine tag on a supported release. Check that a Docker build still passes after the change.
- **UI/Frontend Skill**: Always read and follow the `impeccable` skill (`.agents/skills/impeccable/SKILL.md`) for any frontend/UI design, redesign, component, or polish work. That folder is local only and is not tracked in git.
- **Persist User Rules**: Whenever the user says to *always* do something from now on (or establishes a standing preference for future sessions), immediately add or update that rule in this `AGENTS.md` file.
