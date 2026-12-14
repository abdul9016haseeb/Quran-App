# Task: Content data layer — DB version/checksum manifest (K-17)

**Status:** partially complete — the content layer, SQLite reader, FTS5 search and
repository boundary shipped; only the database manifest and upgrade hardening
remain.
**Premise checked:** 14 December 2026 — `assets/quran.db` (114 surahs, 6,236
ayahs) is bundled and read through `src/data/quranRepository.ts`; `K-16`
(existing-install upgrade) is resolved and `K-17` is open in `PROJECT_STATE.md`
§3.
**Read:** `AGENTS.md`; `PROJECT_STATE.md` §3 (`K-17`); `docs/development/TESTING.md`
§14 for the existing-install upgrade behaviour; `scripts/` for the build pipeline.

## Goal

Make a stale or corrupted bundled database detectable and safely replaceable,
without re-ingesting content that already ships.

1. Emit a version/checksum manifest for `assets/quran.db` from the existing
   `scripts/` build (edition names, surah/ayah counts, checksum, build date).
2. Verify the installed copy against that manifest before mounting it; announce
   or replace an outdated copy once, preserving `user_preferences.db`.
3. Keep displayed text untouched and never rebuild `assets/quran.db` inside this
   task without owner approval (`AGENTS.md` §3).

## Task constraints

- Read-only content tables stay separate from user tables.
- A failed check must fail visibly; never fall back to mock content silently.
- Adding a checksum *inside* the database is a schema change and needs owner
  approval; prefer a sidecar manifest.

## Verify

- `npm run verify`; `git diff --check`.
- Existing-install harness: normal open, outdated copy, checksum mismatch and
  first install; `user_preferences.db` survives each path.
- One search and one surah open after the check.

## Done when

- A stale or mismatched database is detected and handled once, with user settings
  preserved.
- The manifest is reproducible from `scripts/`.
- Documentation handoff prepared per `AGENTS.md` §6.
