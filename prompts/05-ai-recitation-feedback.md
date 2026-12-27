# Task: AI recitation feedback — retired

**Status:** retired (14 December 2026). Superseded by ADR-018; do not execute as
written.
**Superseded by:** ADR-018 selects the Android-only
`ai.quranlab:tajweedformer` R&D path (SDK 4.1.2 since `0765abb`; M0 ran on
4.1.1). Model selection is decided, the `__DEV__` harness exists, M0 diagnostics
and take snapshots are committed (`86ac2a6`) and device-validated, and
M1.1a/M1.1b/M1.2a are committed (`0765abb`). A second model bake-off is not
authorised.

Remaining work and its status live in `PROJECT_STATE.md` §4 and
`docs/development/IMPLEMENTATION_PLAN.md`:

- M1.1b reference fetching and inspection — accepted for private R&D.
- M1.2a pure-Kotlin CTC/Viterbi aligner — implemented, 15 JVM tests passing; not
  wired to real `TakeSnapshot` timing data.
- M1.2b snapshot alignment integration — not started; needs separate approval.
- M2 calibrated decision engine — not started. A Viterbi path score is not
  Tajweed correctness.
- Any user-facing feedback — gated by `P-10`–`P-12` and ADR-018.

## Still-binding constraints

- Never fabricate accuracy figures.
- No microphone permission at launch; capture only inside the `__DEV__` harness.
- No model weights committed without a licence that allows it.
- No user-facing score, verdict or Tajweed grading claim.
