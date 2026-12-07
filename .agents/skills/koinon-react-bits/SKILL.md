---
name: koinon-react-bits
description: Evaluate a React Bits visual pattern for a specifically requested Koinon landing-page or microinteraction task. Use only when a concrete user benefit is identified; never treat React Bits as Koinon's design system.
---

# Koinon React Bits Policy

Read `DESIGN.md` and `docs/design/react-bits-policy.md` first. Use `UX-CONTRACT.md` and the relevant brand, motion, accessibility, mobile, and data guides as constraints. Existing components and package choices take precedence.

## Selection

- **Count Up:** only when a real changing metric benefits from a short, once-per-update cue. Respect reduced motion; never animate a fake/static metric as if live.
- **Animated List:** only for meaningful arrival/reordering in Marketing/demo contexts. Avoid frequent/high-density operational lists; provide stable nonanimated fallback.
- **Spotlight Card:** optional pointer-following decoration for an explicitly requested marketing feature. Disable for touch/reduced motion and preserve focus/contrast; do not use for workspace cards.
- **Magic Bento:** composition reference for a marketing feature grid, not a base layout or reusable dashboard pattern. Preserve Koinon grid/type/color and real content.
- **Blur Text:** avoid in operational UI. Consider only a short, nonessential marketing entrance with readable final text immediately available and reduced-motion behavior.
- **Aurora:** do not use as a default background. Only consider a static, low-contrast, nonessential marketing accent after performance, contrast, SSR and mobile review; no continuous workspace backdrop.

## Before adoption

Verify the exact component source, license, dependencies, bundle cost, SSR/hydration behavior, keyboard and screen-reader access, touch and reduced-motion behavior, and mobile cost. Prefer TypeScript and Tailwind-compatible implementations. Do not install components or dependencies in an evaluation task. Do not copy a whole showcase or replace the brand. Describe the proposed pattern and tradeoff before adding it; apply only when requested.
