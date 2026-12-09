---
name: koinon-quality-assurance
description: Plan or run focused Koinon validation with Vitest, Pytest, Playwright, screenshots, mobile layouts, accessibility states, or regression cases. Use before claiming a behavior, visual, accessibility, or performance result is verified.
---

# Koinon Quality Assurance

## Read first

Read `docs/design/design-review.md`, the relevant `UX-CONTRACT.md` row, test configuration, and tests covering the changed feature. Identify local modifications and screenshot ownership before running browser tasks.

## Validation map

- Domain/business logic and client utilities: Vitest (`npm test -- --run <target>` or repository script conventions).
- Python backend: Pytest in `backend/tests/` with the repository's documented environment.
- End-to-end browser behavior: Playwright in `tests/` via `npm run test:e2e -- <target>`.
- Responsive: relevant existing mobile spec and viewport; check page overflow and task controls at narrow widths.
- Visual evidence: capture before/after only when baseline ownership is clear. Never replace already-modified screenshots without comparing and preserving them.
- Accessibility: keyboard and visible focus, accessible names, form errors/status announcements, reduced motion, contrast and touch target review; automated tooling does not prove full WCAG conformance.

## Interactive browser check

After a visual implementation, also inspect it in a real browser with the `playwright-cli` skill, following `docs/ai/SKILLS-INDEX.md` (section "Validação no navegador"): local synthetic data first, VPS tunnel only with specific authorization, never the user's personal browser profile, no credentials or destructive actions. It complements the Playwright suite and CI and never replaces or weakens them.

## Method

1. Pick the narrowest relevant checks; do not run unrelated or destructive tests.
2. Include states: loading, empty, error, success after confirmation, disabled, and boundary/extreme data when applicable.
3. Use test fixtures/demo records. Never use real member data or production credentials.
4. Do not add tests unless the user/task asks for verification or the change requires a regression check; do not claim checks that were not run.
5. Report exact commands, environment constraints, failures, and unmeasured areas. Do not infer performance from source inspection.
