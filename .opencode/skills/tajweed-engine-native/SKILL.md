---
name: TajweedFormer Native Engine
description: Load when changing modules/tajweed-engine/** (Kotlin bridge, TS facade), the __DEV__ recitation harness, SDK lifecycle/cancellation, take snapshots or diagnostics. Not for UI, audio playback or general Gradle work.
---

# TajweedFormer Native Engine

## Load only

`AGENTS.md` §4 (bridge convention), this skill, and the specific Kotlin/TS files
you touch. Scope and approval: `requirements.md` §2.3 + ADR-018. Evidence and
device results: `TESTING.md` §16–§19 (read the relevant section only). Do not
re-derive or re-run historical M0 measurements.

## Architecture you must preserve

- Local Expo module: Kotlin `TajweedEngineModule.kt` + `TakeSnapshot.kt`, typed
  facade in `modules/tajweed-engine/src/`. SDK `ai.quranlab:tajweedformer:4.1.1`,
  minSdk 26, key from `android/local.properties`.
- One active session at a time, identified by `takeId`. `stop` and `cancel` are
  different operations; cancellation is classified as `CANCELLED`, must not
  surface an engine error, and emits exactly one take-completed event.
- Snapshot retention is a **single slot**, newest-wins. Releasing a stale
  `takeId` is a no-op; it must never clear a newer take.
- Only **shape, counts, names and lengths** may cross the bridge (frame counts,
  class counts, byte sizes, head and token names). Per-frame matrices, tensors
  and `log_probs` must never be bridged to JS.
- Errors resolve as `{ code, message, fix, docs, cause? }`; never throw raw
  exceptions across the bridge and never emit error events for cancellations.
- `isDownloaded=false` means the reference pack is absent. Do not download,
  fetch or retry implicitly, and do not treat absence as success.
- Calibration thresholds are diagnostics applied in native code. They are never
  a user-facing Tajweed score or an accuracy claim.

## Procedure

1. Read the native function and its TypeScript type together; the contract is
   both sides.
2. Change Kotlin and TS in the same edit. Keep names, optionals and nullability
   aligned.
3. Preserve lifecycle invariants above; add no second session, slot or retry
   loop.
4. Keep the `__DEV__`-only harness gating intact. Nothing starts on launch;
   model download, microphone capture and recording follow an explicit tap.
5. Compile the module, then run the JS gate.

## Verification

| Step | Command |
|---|---|
| Static gate | `npm run verify` |
| Kotlin module | `cd android && ./gradlew :tajweed-engine:compileDebugKotlin --offline` |
| App compile (manifest/deps) | `cd android && ./gradlew :app:compileDebugKotlin --offline` |
| Device behaviour (owner-requested) | `npm run device:list` → `device:install` → `device:logcat` |

When device evidence is collected, record the SDK version, model id/build,
backend, context, take outcomes and anything **not** observed. Never call an
untested path verified.

## Pitfalls to prevent

- Duplicating cancellation handling or emitting two take-completed events.
- Holding more than one snapshot, or retaining unbounded native memory.
- Bridging arrays for convenience, or formatting native numbers into user-facing
  text.
- Logging or returning the SDK key, or committing `local.properties`.
- Starting the model, microphone or download implicitly at app launch.
- Bumping the SDK version without owner approval and re-validation.
- Implying M1 (reference matching) or M2 (calibrated decisions) exists — both
  are unimplemented.

## Stop and ask

SDK version change, `minSdk` change, new native dependency, reference-pack
download, microphone behaviour outside `__DEV__`, a production key, or anything
that would produce a recitation score or verdict.
