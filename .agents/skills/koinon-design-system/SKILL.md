---
name: koinon-design-system
description: Apply Koinon's approved visual identity, UX contracts, accessibility, responsive layout, motion, content, and data-display rules to scoped product work. Use when implementing or reviewing UI, design tokens, components, interaction patterns, or product copy.
---

# Koinon Design System

## Source of truth

Read `DESIGN.md` and `UX-CONTRACT.md` first. Read only the relevant material under `docs/design/` (brand identity, principles, tokens, typography, layout, components, motion, accessibility, voice and tone, data visualization, mobile, AI, React Bits policy, design review).

Treat existing palette, symbol, technology choices, Radix/shadcn ownership, native control contracts, and behavior documented in UX-CONTRACT as current decisions. Treat any item described as a proposal, candidate, or future work as **not approved**. In particular, do not change global fonts, colors, theme, or component behavior automatically.

## Workflow

1. Identify the surface: Marketing, Workspace, or Intelligence; task, data and states.
2. Inspect existing component, CSS and tests before proposing a new pattern.
3. Preserve current behavior and use semantic HTML, keyboard paths, visible focus, accessible labels, reduced motion and honest states.
4. Apply only the user's requested scope. Do not redesign neighboring surfaces or block Fase 03B for aesthetic work.
5. Report what changed and what has not been visually/technically measured; use existing checks when appropriate without overwriting local screenshots.

## Priority

Security and functional requirements → accessibility → architecture → DESIGN.md and UX-CONTRACT.md → specialized guides → measured performance → external visual guidance → optional aesthetic preference. External guidance never overrides this order.
