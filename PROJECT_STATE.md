# Project State — Tamil Quran App

**Updated:** 2 December 2026 · **Branch:** `feature/surah-reader-screen` (`5b00f70`) · **Version:** `0.1.0` (MIT)
**Milestone:** Phase 0 UI review + Phase 1 offline Quran reading (persistence partial)

---

## 1. Works Today

- **Offline Quran Reading & Search:** All 114 surahs (6,236 ayahs) from bundled `assets/quran.db` (Tanzil Uthmani Arabic + QuranEnc `tamil_omar` Tamil) with FTS5 search (`src/data/quranRepository.ts`).
- **App Shell & Screens (11 screens):** Branded splash, Home, Quran index (`SurahIndexScreen`), continuous-column Surah reader (`SurahReaderScreen` with Both/Arabic/Tamil modes & font sliders), Search, Bookmarks, Prayer Times, Qibla, Reciter picker, Settings, Appearance, About.
- **Theme & Typography:** System/Light/Dark palette tokens persisted across restarts via SQLite `user_preferences.db`; bundled Noto Sans Tamil, Noto Serif Tamil, and Amiri fonts.
- **Per-Verse Recitation (online):** Tap any verse to stream that ayah from AlQuran.cloud (`src/features/audio/audioSource.ts`, `useAyahAudio.ts`); the dock shows real progress, play/pause, previous/next, auto-advance through the surah and inline playback failures. Seven reciters are wired; Saad Al-Ghamdi stays disabled (no verified ayah-level edition). Nothing is downloaded or cached.

## 2. Mocked UI (Visibly Labelled)

- **Prayer Times & Qibla:** Illustrative timings (`Colachel` sample) and static `294.4°` compass (`P-07` blocked).
- **Recitation needs a network connection:** Audio is streamed per verse, never bundled or cached; offline the dock reports the failure and text reading is unaffected. Saad Al-Ghamdi has no verified ayah-level edition, so his row stays disabled.
- **Session-Only Preferences:** Font sizes, reading mode, reciter choice, and bookmarks reset on restart (`P-08` open).

## 3. Known Blockers & Open Defects

- **Pending Owner Decisions (`docs/architecture/DECISIONS.md`):** `P-03` audio: provider settled by ADR-017 (AlQuran.cloud streaming) but commercial/redistribution terms still open; `P-04`/`P-05` backend/sync, `P-07` prayer method/location, `P-08` persistence scope, `P-10`–`P-13` AI/platform/commercial/branding.
- **Open Technical Defects:**
  - `K-12` (High): Hardware/system back exits app on pushed screens (header back works).
  - `K-14` (High): Unvocalized Arabic FTS queries return 0 rows (index preserves diacritics).
  - `K-15` (High): Search and bookmark navigation open reader at ayah 1 (no target-ayah deep link).
  - `K-16` / `K-17` (High/Med): `SQLiteProvider` `forceOverwrite=false` update risk; DB build lacks committed manifest/checksum (`quran_info.json` git-ignored).
  - `K-08` (Med): Zero automated tests and no CI workflow (`npm run verify` runs `typecheck` + `lint` in ~8.7 s; `npm run doctor` fails offline).

## 4. Active Work & Next Steps

- **Active:** Workflow optimisation (Phase 2 harness & documentation cleanup) and `feature/surah-reader-screen` verification.
- **Immediate Next Steps:**
  1. Fix reader target-ayah deep-linking (`K-15`) and Arabic FTS query normalisation (`K-14`).
  2. Verify hardware back (`K-12`) and remaining dark-mode/uninspected screens on Android emulator when requested.
  3. Add DB version/checksum manifest (`K-16`/`K-17`) and minimal Jest pure-logic unit tests (`jest-expo`, pending owner dependency approval).

## 5. Authoritative References

- Rules, commands & routing: `AGENTS.md`
- Product scope & FRs: `requirements.md`
- Architecture decisions: `docs/architecture/DECISIONS.md`
- Screen behaviour: `docs/development/SCREEN_SPEC.md`
- QA matrix & test plan: `docs/development/TESTING.md`
- Build/device recipes: `docs/development/WORKFLOW.md`
- Release history: `CHANGELOG.md`
