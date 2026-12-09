@AGENTS.md

# Claude Code · Koinon

`AGENTS.md` (imported above) is the shared source for Codex, Claude and other agents. It includes the Next.js block managed by `next dev`: keep that block. This file adds only what Claude needs. Read the `docs/ai/` files on demand; they are not imported, which keeps the startup context small.

## Start and finish

- Start: `git status -sb`, branch, HEAD, then `docs/ai/PROJECT-STATE.md` and `docs/ai/HANDOFF.md`. Never discard local changes you did not make.
- Finish every task that changed files: update `docs/ai/HANDOFF.md` (skill `agent-handoff`) in the same commit.

## Architecture (summary)

Next.js 16 App Router (web + BFF, `src/`), Flask (`backend/`), Supabase Postgres with RLS (`supabase/`), Firebase Auth disabled behind flags, plus Redis/RabbitMQ/Celery in `docker-compose.yml`. Details: `docs/ai/PROJECT-STATE.md`, `docs/ARCHITECTURE.md`, `docs/architecture/`.

## Security

- Never read or print `.env*` values (except `.env.example`), keys or tokens. Never send project or member data to external services.
- Never touch remote Supabase, Firebase, Vercel or the VPS. Do not apply migrations, deploy, merge or enable feature flags unless the user explicitly asks for that exact action.
- Auth, RLS, tenant or personal-data work: use `koinon-security`. Database work: use `koinon-database`.

## Tests

Run the narrowest relevant check (`koinon-quality-assurance`): `npm test -- <file>`, `npm run typecheck`, `npm run lint`, `pytest -c backend/pyproject.toml backend/tests/<file>`, and SQL tests only on a disposable local stack. Report only checks that actually ran. Run `git diff --check` before you commit.

## Skills

The canonical skills live in `.agents/skills/`. `.claude/skills/` holds generated pointer adapters: never edit them by hand. After you add or change a skill, run `node scripts/sync-claude-skills.mjs`. Use `--check` to verify. Catalog and precedence: `docs/ai/SKILLS-INDEX.md`.

## Context

Follow `docs/ai/TOKEN-POLICY.md`: use targeted `git grep`/`rg` searches, read only the files a task needs, never read lockfiles, `node_modules` or screenshots in full, and summarize long logs instead of pasting them.

# Compact instructions

When compacting, keep: the branch, HEAD, the files changed, the commands run and their results, open decisions, and the next action.
