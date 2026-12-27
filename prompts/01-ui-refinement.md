# Task: UI refinement

**Status:** active
**Premise checked:** 14 December 2026 — presentation-only; no feature or decision
dependency.
**Read:** `AGENTS.md`; the `docs/development/SCREEN_SPEC.md` sections for the
screens you touch; `mockup/original/` as the visual reference.

## Goal

Improve the look, feel, responsiveness and accessibility of existing screens
without changing what the app does.

Priority order:

1. Visual fidelity to `mockup/original/` — green/white identity, gold accent,
   spacing rhythm, card elevation, header composition.
2. Typography — Tamil line height and clipping at every supported size, Arabic
   RTL layout, hierarchy consistency.
3. Dark mode — every surface, border, badge and icon legible.
4. Responsiveness — 320 dp through tablet, safe areas, no clipped content.
5. Accessibility — labels, roles, 44 dp targets, contrast.
6. Micro-interactions — press states and built-in React Native transitions only.

## Task constraints

- No new dependencies, capabilities or data sources (`AGENTS.md` §2–§3).
- One screen or shared primitive per change; do not restructure navigation to
  fix styling.

## Verify

- `npm run verify`, then `git diff --check`.
- List the concrete defects fixed (screen and cause), not "made it nicer".
- Light mode, dark mode and ~320 dp width for each touched screen. Without an
  owner-provided device or Metro session, report this as **not performed**.

## Done when

- `npm run verify` passes with zero warnings.
- Every touched screen is checked in light and dark mode, or the gap is stated.
- Placeholder disclosures are intact and no capability was added.
- Visible behaviour changed → documentation handoff per `AGENTS.md` §6.
