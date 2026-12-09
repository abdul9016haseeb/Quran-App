# Project State — Tamil Quran App

**Updated:** 9 December 2026 · **Branch:** `feature/quran-audio-ai-transcription` (HEAD `e828f79`) · **Version:** `0.1.0` (MIT)
**Milestone:** Phase 0 UI review + Phase 1 offline Quran reading (persistence partial); Android-only recitation-verification R&D (Stage 3 live-microphone lifecycle testing done on device, with an uncommitted cancellation-classification fix in the native module regression-tested on Waydroid; harness and fix uncommitted and unaccepted, not user-facing)

---

## 1. Works Today

- **Offline Quran Reading & Search:** All 114 surahs (6,236 ayahs) from bundled `assets/quran.db` (Tanzil Uthmani Arabic + QuranEnc `tamil_omar` Tamil) with FTS5 search (`src/data/quranRepository.ts`). Arabic queries match vocalised and unvocalised spelling through search-only normalisation (displayed Arabic/Tamil stay verbatim) and Tamil queries match the stored translation. Existing installations whose database predates the search columns are upgraded before `SQLiteProvider` mounts (`src/services/storage/quranDatabaseBootstrap.ts`), leaving `user_preferences.db` intact.
- **App Shell & Screens (11 screens):** Home, Quran index (`SurahIndexScreen`), continuous-column Surah reader (`SurahReaderScreen` with Both/Arabic/Tamil modes & font sliders), Search, Bookmarks, Prayer Times, Qibla, Reciter picker, Settings, Appearance, About. The Android build ships the branded launcher/adaptive/favicon icon set and a single continuous native startup splash that hands off directly onto the laid-out Home; Ionicons is preloaded with the Tamil/Arabic fonts. The Quran tab mounts eagerly (`lazy: false`) and the static 114-surah index is a memoised list inside a `ScrollView` (no `FlatList`), so the first tab switch is ready without a cold list mount.
- **Settings Persistence & Typography:** Theme (system/light/dark), Arabic font size, Tamil font size, reading mode and selected reciter persist across restarts as key/value rows in the existing SQLite `user_preferences.db`. Values are validated and clamped on load (`src/services/storage/preferenceSchema.ts`, `preferencesStorage.ts`) and hydrated synchronously before the first screen render. Bundled Noto Sans Tamil, Noto Serif Tamil, and Amiri fonts.
- **Per-Verse Recitation (online):** Tap any verse to stream that ayah from AlQuran.cloud (`src/features/audio/audioSource.ts`, `useAyahAudio.ts`); the dock shows real progress, play/pause, previous/next, Repeat One, auto-advance through the surah and inline playback failures. Seven reciters are wired; Saad Al-Ghamdi stays disabled (no verified ayah-level edition). Nothing is downloaded or cached. Repeat One repeats the active ayah across completion cycles; switching it off mid-ayah lets that ayah finish and then advances normally. Top-aligned autoscroll aligns each newly playing or resumed ayah to the top of the reading area below the header (`useAyahAutoscroll.ts`); manual scrolling works between ayah transitions and paused playback leaves scrolling unrestricted.
- **Measured performance (CPH2179, dev mode):** Reader/list scrolling improved. Raw measurements, evidence, and unverified release-APK checks are recorded in `docs/development/TESTING.md` §7 and §13; this state file summarises rather than duplicating them.
- **Android platform floor:** `minSdkVersion` is now 26 (Android 8.0) because the `tajweedformer:4.1.0` native SDK requires it (`plugins/withTajweedFormer.js`); Android 7.0/7.1 (API 24–25) devices are no longer supported. `npm run apk:release` now targets `arm64-v8a,armeabi-v7a`.

## 2. Mocked UI (Visibly Labelled)

- **Prayer Times & Qibla:** Illustrative timings (`Colachel` sample) and static `294.4°` compass (`P-07` blocked).
- **Recitation needs a network connection:** Audio is streamed per verse, never bundled or cached; offline the dock reports the failure and text reading is unaffected. Saad Al-Ghamdi has no verified ayah-level edition, so his row stays disabled.
- **Session-Only Content:** Bookmarks reset on restart and reading position is not tracked yet (`P-08` open); these are content data, not settings. Theme, font sizes, reading mode and reciter choice now persist (see §1). Repeat One resets when the surah changes or the audio dock is closed.

## 3. Known Blockers & Open Defects

- **Pending Owner Decisions (`docs/architecture/DECISIONS.md`):** `P-03` audio: provider settled by ADR-017 (AlQuran.cloud streaming) but commercial/redistribution terms still open; `P-04`/`P-05` backend/sync, `P-07` prayer method/location, `P-08` bookmarks/reading-position persistence scope, `P-10`–`P-13` AI/platform/commercial/branding.
- **Recitation verification is partial (Android only):** the native SDK bridge, a `__DEV__` sample-clip harness and live-microphone capture inside that harness exist (see §4); Quran reference alignment, calibrated feedback and any user-facing recitation screen are still not implemented, and no recitation-accuracy benchmark exists. A development SDK key is in use (production key, Play signing-certificate registration and iOS are pending), and `P-10` stays open. Scope: `requirements.md` §2.3, with NFR-05/NFR-06 reconciled on 9 December 2026 to the owner-selected "Quran Lab Option A" privacy posture (offline reading/search remains analytics-free; SDK registration and model download need connectivity; inference runs on device; the dev harness is the only microphone path). Evidence: `TESTING.md` §16–§18.
- **Open Technical Defects:**
  - `K-12` (High): Hardware/system back exits app on pushed screens (header back works).
  - `K-15` (High): Search and bookmark navigation open reader at ayah 1 (no target-ayah deep link).
  - `K-17` (Med): DB build lacks a committed manifest/checksum (`quran_info.json` is git-ignored).
  - `K-08` (Med): No committed automated test suite or CI workflow (`npm run verify` runs `typecheck` + `lint` in ~8.7 s; `npm run doctor` fails offline). Five pure-logic checks for `playbackState.ts` passed in an ad-hoc harness for the reader/audio change (`7868558`), but the harness is not in the repository.

## 4. Active Work & Next Steps

Status entries carry the branch and HEAD at which they were recorded; entries recorded on `feature/surah-reader-screen` were not re-checked for merge state in this 9 December update.

- **Active (Stage 3 uncommitted on `feature/quran-audio-ai-transcription`, HEAD `e828f79`):** Android-only on-device recitation-verification R&D (`modules/tajweed-engine/`, `ai.quranlab:tajweedformer:4.1.0`) plus the `__DEV__` smoke harness mounted from `src/app/AppRoot.tsx` and an uncommitted cancellation-classification fix in the native module.
  - **Stage 1:** Android SDK feasibility audit completed.
  - **Stage 2:** Native infrastructure and sample-clip recognition verified (committed `e828f79`; **Owner accepted**).
  - **Stage 3:** Live microphone lifecycle testing completed on Oppo A15s — **Partially implemented** as a `__DEV__`-harness extension only (uncommitted: Live Microphone card, Mic Diag readout, first-chunk latency and inter-chunk gap tracking, settled/tentative streams; no SDK or app-UI change). **Verified** statically (`npm run verify`, `git diff --check`) and **Device verified** on CPH2179 (Android 10 / API 29, debuggable dev build): `model.listen()` capture, streaming settled/tentative tokens, `stopListening()` releasing `AudioRecord` in ~77 ms with one `FINISHED` completion, cancel (`CANCELLED`) preserving partial results, background ending the session (`BACKGROUND`) without auto-restart, permission denial handled and capture restored on re-grant, no residual recording client, no native/Java crash. **Owner accepted:** not yet — Stage 3 awaits review and follow-up fixes.
  - Cancellation error classification (**Implemented**, uncommitted `modules/tajweed-engine/.../TajweedEngineModule.kt`): lifecycle-initiated `CANCELLED`/`BACKGROUND` completions no longer surface `onEngineError(code="cancelled")`, genuine `TajweedError`s such as `microphone_denied` still report, and a `stopListening()` + cancel race resolves cleanly. **Verified** by `npm run verify`, `git diff --check` and `./gradlew :tajweed-engine:compileDebugKotlin --offline` (0 warnings); **Device verified** on the rebuilt APK — CPH2179 for normal stop, cancel, background and permission recovery, and the Waydroid container (LineageOS 20, Android 13 / API 33, x86_64) for regression Tests A, D, E, B and C, all reaching `state=ready`/`listening=false` with 0 crashes. **Owner accepted:** not yet (uncommitted with Stage 3).
  - Performance investigation: pending (debuggable dev-build only — 1,435 ms frame stall, 19 MB young GC, skipped frames, ~444 MB PSS; root cause not established). Waydroid x86_64 results do not establish physical-device RAM, thermal or release performance.
  - Quran reference matcher: not implemented.
  - Calibrated recitation decision engine: not implemented.
  - Production Mushaf feedback UI: not implemented.
  - Accuracy benchmarking: not performed.

  Evidence: `TESTING.md` §16 (Stages 1–2), §17 (Stage 3) and §18 (Waydroid cancellation regression). The uncommitted `src/features/home/HomeScreen.tsx` change was deliberately excluded from `e828f79` and is unrelated to this record.
- **Active (uncommitted working tree on `feature/surah-reader-screen`, HEAD `8314b49`):** Branded app icon set, Ionicons preload, and single continuous native startup splash. **Implemented**; `npm run verify`, `git diff --check`, and `:app:compileDebugKotlin --offline` pass, so **Verified**. **Device verified:** owner-reported on a physical Oppo A15s (Android 10 / API 29). **Owner accepted.** No emulator run was executed from the CLI after the final edit, and `npx expo prebuild` would need the native `BrandSplashModule`/`MainActivity` overlay re-applied by hand (evidence and limits in `TESTING.md` §15).
- **Active (recorded at HEAD `1314506`; owner acceptance not recorded):** Task 1 — persist the five user-configurable settings (theme, Arabic size, Tamil size, reading mode, reciter) in the existing `user_preferences.db`, with no new database, dependency or schema change beyond new key/value rows; bookmarks and reading position remain session-only (`P-08`). **Implemented** and statically **Verified** (`npm run verify`, `git diff --check`, Metro dev bundle, and ad-hoc schema/storage harnesses — evidence in `TESTING.md` §14). **Not Device verified:** the Android emulator disconnected before the A–E restart tests could run. **Owner accepted:** not recorded. Includes Tamil disclosure-copy updates on Settings, Appearance and the reader with no layout change.
- **Active (committed `7868558`; owner acceptance not recorded):** Reader/list performance pass and Repeat One ayah playback on `feature/surah-reader-screen`. **Implemented**; `npm run verify` (typecheck + lint) and `git diff --check` pass, so **Verified**; CPH2179 dev-mode checks were reported, so **Device verified** (reported). Not yet verified: release-APK timing comparison, final-ayah completion on a live device, and reciter switching with Repeat One ON. Also active: documentation handoff workflow in `docs/development/WORKFLOW.md` §9 — **Implemented**, pending owner review.
- **Recently resolved (owner-verified on Android emulator, 7 Dec 2026):** `K-14` Arabic search normalisation (search-only dual FTS5 representations; display text unchanged) and `K-16` existing-install database upgrade (pre-mount check; outdated database replaced once; `user_preferences.db` preserved).
- **Immediate Next Steps:**
  1. Review and accept the uncommitted cancellation-classification fix and Stage 3 harness change together (`TESTING.md` §17–§18); the performance investigation, Oppo rebuilt-APK `microphone_denied` re-check, concurrent stop/cancel race and release-build benchmark stay open, as do the matching/feedback features.
  2. Fix reader target-ayah deep-linking (`K-15`).
  3. Verify hardware back (`K-12`) and remaining dark-mode/uninspected screens on Android emulator when requested.
  4. Add DB version/checksum manifest (`K-17`) and minimal Jest pure-logic unit tests (`jest-expo`, pending owner dependency approval).
  5. Review and accept the reader/audio performance work and the documentation handoff workflow (`docs/development/WORKFLOW.md` §9).
  6. Commit the accepted branded icon and startup-splash changes when the owner chooses; they remain uncommitted (`doc-sync` never commits).
  7. Run the outstanding device restart pass A–E for settings persistence (`TESTING.md` §14), then review and accept the uncommitted setting-persistence changes.

## 5. Authoritative References

- Rules, commands & routing: `AGENTS.md`
- Product scope & FRs: `requirements.md`
- Architecture decisions: `docs/architecture/DECISIONS.md`
- Screen behaviour: `docs/development/SCREEN_SPEC.md`
- QA matrix & test plan: `docs/development/TESTING.md`
- Build/device recipes: `docs/development/WORKFLOW.md`
- Release history: `CHANGELOG.md`
