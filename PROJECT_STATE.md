# Project State — Tamil Quran App

**Updated:** 8 December 2026 · **Branch:** `feature/surah-reader-screen` (HEAD `8314b49`) · **Version:** `0.1.0` (MIT)
**Milestone:** Phase 0 UI review + Phase 1 offline Quran reading (persistence partial)

---

## 1. Works Today

- **Offline Quran Reading & Search:** All 114 surahs (6,236 ayahs) from bundled `assets/quran.db` (Tanzil Uthmani Arabic + QuranEnc `tamil_omar` Tamil) with FTS5 search (`src/data/quranRepository.ts`). Arabic queries match vocalised and unvocalised spelling through search-only normalisation (displayed Arabic/Tamil stay verbatim) and Tamil queries match the stored translation. Existing installations whose database predates the search columns are upgraded before `SQLiteProvider` mounts (`src/services/storage/quranDatabaseBootstrap.ts`), leaving `user_preferences.db` intact.
- **App Shell & Screens (11 screens):** Home, Quran index (`SurahIndexScreen`), continuous-column Surah reader (`SurahReaderScreen` with Both/Arabic/Tamil modes & font sliders), Search, Bookmarks, Prayer Times, Qibla, Reciter picker, Settings, Appearance, About. The Android build ships the branded launcher/adaptive/favicon icon set and a single continuous native startup splash that hands off directly onto the laid-out Home; Ionicons is preloaded with the Tamil/Arabic fonts. The Quran tab mounts eagerly (`lazy: false`) and the static 114-surah index is a memoised list inside a `ScrollView` (no `FlatList`), so the first tab switch is ready without a cold list mount.
- **Settings Persistence & Typography:** Theme (system/light/dark), Arabic font size, Tamil font size, reading mode and selected reciter persist across restarts as key/value rows in the existing SQLite `user_preferences.db`. Values are validated and clamped on load (`src/services/storage/preferenceSchema.ts`, `preferencesStorage.ts`) and hydrated synchronously before the first screen render. Bundled Noto Sans Tamil, Noto Serif Tamil, and Amiri fonts.
- **Per-Verse Recitation (online):** Tap any verse to stream that ayah from AlQuran.cloud (`src/features/audio/audioSource.ts`, `useAyahAudio.ts`); the dock shows real progress, play/pause, previous/next, Repeat One, auto-advance through the surah and inline playback failures. Seven reciters are wired; Saad Al-Ghamdi stays disabled (no verified ayah-level edition). Nothing is downloaded or cached. Repeat One repeats the active ayah across completion cycles; switching it off mid-ayah lets that ayah finish and then advances normally. Top-aligned autoscroll aligns each newly playing or resumed ayah to the top of the reading area below the header (`useAyahAutoscroll.ts`); manual scrolling works between ayah transitions and paused playback leaves scrolling unrestricted.
- **Measured performance (CPH2179, dev mode):** Reader/list scrolling improved. Raw measurements, evidence, and unverified release-APK checks are recorded in `docs/development/TESTING.md` §7 and §13; this state file summarises rather than duplicating them.

## 2. Mocked UI (Visibly Labelled)

- **Prayer Times & Qibla:** Illustrative timings (`Colachel` sample) and static `294.4°` compass (`P-07` blocked).
- **Recitation needs a network connection:** Audio is streamed per verse, never bundled or cached; offline the dock reports the failure and text reading is unaffected. Saad Al-Ghamdi has no verified ayah-level edition, so his row stays disabled.
- **Session-Only Content:** Bookmarks reset on restart and reading position is not tracked yet (`P-08` open); these are content data, not settings. Theme, font sizes, reading mode and reciter choice now persist (see §1). Repeat One resets when the surah changes or the audio dock is closed.

## 3. Known Blockers & Open Defects

- **Pending Owner Decisions (`docs/architecture/DECISIONS.md`):** `P-03` audio: provider settled by ADR-017 (AlQuran.cloud streaming) but commercial/redistribution terms still open; `P-04`/`P-05` backend/sync, `P-07` prayer method/location, `P-08` bookmarks/reading-position persistence scope, `P-10`–`P-13` AI/platform/commercial/branding.
- **Open Technical Defects:**
  - `K-12` (High): Hardware/system back exits app on pushed screens (header back works).
  - `K-15` (High): Search and bookmark navigation open reader at ayah 1 (no target-ayah deep link).
  - `K-17` (Med): DB build lacks a committed manifest/checksum (`quran_info.json` is git-ignored).
  - `K-08` (Med): No committed automated test suite or CI workflow (`npm run verify` runs `typecheck` + `lint` in ~8.7 s; `npm run doctor` fails offline). Five pure-logic checks for `playbackState.ts` passed in an ad-hoc harness for the reader/audio change (`7868558`), but the harness is not in the repository.

## 4. Active Work & Next Steps

- **Active (uncommitted working tree on `feature/surah-reader-screen`, HEAD `8314b49`):** Branded app icon set, Ionicons preload, and single continuous native startup splash. **Implemented**; `npm run verify`, `git diff --check`, and `:app:compileDebugKotlin --offline` pass, so **Verified**. **Device verified:** owner-reported on a physical Oppo A15s (Android 10 / API 29). **Owner accepted.** No emulator run was executed from the CLI after the final edit, and `npx expo prebuild` would need the native `BrandSplashModule`/`MainActivity` overlay re-applied by hand (evidence and limits in `TESTING.md` §15).
- **Active (recorded at HEAD `1314506`; owner acceptance not recorded):** Task 1 — persist the five user-configurable settings (theme, Arabic size, Tamil size, reading mode, reciter) in the existing `user_preferences.db`, with no new database, dependency or schema change beyond new key/value rows; bookmarks and reading position remain session-only (`P-08`). **Implemented** and statically **Verified** (`npm run verify`, `git diff --check`, Metro dev bundle, and ad-hoc schema/storage harnesses — evidence in `TESTING.md` §14). **Not Device verified:** the Android emulator disconnected before the A–E restart tests could run. **Owner accepted:** not recorded. Includes Tamil disclosure-copy updates on Settings, Appearance and the reader with no layout change.
- **Active (committed `7868558`; owner acceptance not recorded):** Reader/list performance pass and Repeat One ayah playback on `feature/surah-reader-screen`. **Implemented**; `npm run verify` (typecheck + lint) and `git diff --check` pass, so **Verified**; CPH2179 dev-mode checks were reported, so **Device verified** (reported). Not yet verified: release-APK timing comparison, final-ayah completion on a live device, and reciter switching with Repeat One ON. Also active: documentation handoff workflow in `docs/development/WORKFLOW.md` §9 — **Implemented**, pending owner review.
- **Recently resolved (owner-verified on Android emulator, 7 Dec 2026):** `K-14` Arabic search normalisation (search-only dual FTS5 representations; display text unchanged) and `K-16` existing-install database upgrade (pre-mount check; outdated database replaced once; `user_preferences.db` preserved).
- **Immediate Next Steps:**
  1. Fix reader target-ayah deep-linking (`K-15`).
  2. Verify hardware back (`K-12`) and remaining dark-mode/uninspected screens on Android emulator when requested.
  3. Add DB version/checksum manifest (`K-17`) and minimal Jest pure-logic unit tests (`jest-expo`, pending owner dependency approval).
  4. Review and accept the reader/audio performance work and the documentation handoff workflow (`docs/development/WORKFLOW.md` §9).
  5. Commit the accepted branded icon and startup-splash changes when the owner chooses; they remain uncommitted (`doc-sync` never commits).
  6. Run the outstanding device restart pass A–E for settings persistence (`TESTING.md` §14), then review and accept the uncommitted setting-persistence changes.

## 5. Authoritative References

- Rules, commands & routing: `AGENTS.md`
- Product scope & FRs: `requirements.md`
- Architecture decisions: `docs/architecture/DECISIONS.md`
- Screen behaviour: `docs/development/SCREEN_SPEC.md`
- QA matrix & test plan: `docs/development/TESTING.md`
- Build/device recipes: `docs/development/WORKFLOW.md`
- Release history: `CHANGELOG.md`
