# Task: AI recitation feedback — retired

**Status:** retired (14 December 2026). Superseded by ADR-018; do not execute as
written.
**Superseded by:** ADR-018 selects the Android-only
`ai.quranlab:tajweedformer:4.1.1` R&D path. Model selection is decided, the
`__DEV__` harness exists, and M0 diagnostics and take snapshots are committed
(`86ac2a6`) and device-validated. A second model bake-off is not authorised.

Remaining work and its status live in `PROJECT_STATE.md` §4 and
`docs/development/IMPLEMENTATION_PLAN.md`:

- M1 single-Ayah reference matcher — not started; blocked on the reference
  pack's size, integrity and licence review.
- M2 calibrated decision engine — not started.
- Any user-facing feedback — gated by `P-10`–`P-12` and ADR-018.

## Still-binding constraints

- Never fabricate accuracy figures.
- No microphone permission at launch; capture only inside the `__DEV__` harness.
- No model weights committed without a licence that allows it.
- No user-facing score, verdict or Tajweed grading claim.
