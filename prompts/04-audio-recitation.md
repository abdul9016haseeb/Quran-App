# Task: Recitation audio expansion

**Status:** partially complete and blocked — per-ayah streaming shipped (ADR-017);
commercial rights (`P-03`, `P-12`) and every expansion item need owner approval.
**Premise checked:** 14 December 2026 — tap-to-stream from AlQuran.cloud with a
real dock, Repeat One and auto-advance is implemented; nothing is downloaded or
cached; Saad Al-Ghamdi stays disabled (no verified ayah-level edition).
**Read:** `AGENTS.md`; ADR-017 and `P-03`/`P-06`/`P-12` in
`docs/architecture/DECISIONS.md`; `docs/development/SCREEN_SPEC.md` §3 and §8.

## Goal

Extend the existing streaming playback only for items the owner has explicitly
approved. Do not rebuild what already ships.

Each item needs its own decision:

1. Production/licensed audio source and its attribution (`P-03`, `P-12`).
2. Offline downloads or caching (currently forbidden — nothing is bundled or
   cached).
3. Background playback, lock-screen controls and interruption handling.
4. Word-level timing, only if verified timing data exists.

## Task constraints

- No bundled or hotlinked audio without documented rights; no "temporary" URLs.
- Reciter URLs and templates stay in one module (`src/features/audio/`).
- Incomplete reciter sets are marked; no gapless or word-level claim unless
  measured.
- Playback needs no microphone permission.

## Verify

- `npm run verify`; `npm run doctor` if dependencies changed; `git diff --check`.
- `npm run apk:debug` plus an owner-requested device pass: play, pause,
  next/previous, rapid switching, end of surah, network loss, backgrounding,
  audio-focus loss, headphone unplug.
- If downloads are approved: offline playback, cache size and eviction.

## Done when

- Only licensed audio is used and attributed.
- The dock reports real availability, buffering and offline state.
- No unlicensed asset or unapproved platform mode is committed.
