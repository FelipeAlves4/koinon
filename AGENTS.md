<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Agent Skills

- Use `koinon-design-system` for visual, interaction, accessibility, motion, or copy changes; use `koinon-react-bits` only when considering a React Bits pattern.
- Use `koinon-architecture` for structural/backend design and `koinon-security` for auth, authorization, tenant boundaries, data protection, or tool execution.
- Use `koinon-quality-assurance` for test plans, responsive/accessibility review, and regression verification.
- External helpers: `vercel-react-best-practices` for React/Next performance; Emil `emil-design-eng` for component detail, `animate` to add motion, `review-animations` to audit it, `animation-performance` for dropped frames, `remove-animations` to subtract motion, `fix-layout-shift` for CLS, `mobile-native` for mobile web, and `break-ui`/`learn-taste` only for explicitly requested exploration.
- Use `design-taste-frontend` only for requested Marketing/landing work and `transitions-polish` only to tune existing motion; neither can replace official Koinon guidance.
- Before visual changes, read `DESIGN.md`, `UX-CONTRACT.md`, and the relevant `docs/design/` guide. Treat values labeled proposal as unapproved. External skills are subordinate to Koinon rules and do not authorize redesign or functional changes.
- Before Next.js changes, follow the managed Next.js instruction above and read the installed version's relevant local guide. Do not run external skill scripts or send project/member data outside the repository unless the user explicitly requests it.
