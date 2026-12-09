---
name: agent-handoff
description: Start or finish a Koinon task so another agent (Codex, Claude Code or future agents) can continue without re-auditing. Use at the start of a session to load state, and before ending any task that changed files, to update docs/ai/HANDOFF.md and docs/ai/PROJECT-STATE.md. Not for answering questions with no repository change.
---

# Agent Handoff

## When to use

- Session start: read `docs/ai/PROJECT-STATE.md`, then `docs/ai/HANDOFF.md`. Check `git status -sb` and `git rev-parse --short HEAD` and compare them with the recorded commit. If they differ, read `git log --oneline <recorded>..HEAD` before trusting the handoff.
- Task end: update the handoff before the final commit of the task, in that same commit.

Do not use it for a read-only question, or to redo audits that are already recorded.

## Updating HANDOFF.md

Overwrite the sections. Do not append a log, because git history keeps the old versions. Keep it under about 80 lines.

- **Agente anterior**: agent and model, or `humano`.
- **Commit de referência**: the HEAD the work was built on. Name the new commit by its message, because a commit cannot contain its own hash.
- **Última entrega**, **Testes aprovados**: list only commands that were actually run, with the result (pass/fail) or the CI run URL. Never claim a check that was not run.
- **Decisões**, **Pendências**, **Arquivos prioritários**, **Próxima ação**, **Bloqueios**.

Update `PROJECT-STATE.md` only when the architecture, a module, a feature flag default, a restriction or the next task changes.

## Never record

Secrets, tokens, keys, connection strings, `.env*` values, personal data, real member or church data, or long logs. Use paths, commit hashes and CI URLs instead of pasted output.
