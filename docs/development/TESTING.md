# Testing and QA — Tamil Quran App

**Last updated:** 14 December 2026
**Applies to:** Phase 0 UI + Phase 1 offline Quran content. The Android
recitation-verification R&D in §16–§19 is **historical**: that integration was
removed on `feature/open-quran-ai-stack-evaluation` (see §20).

There is no committed automated test suite or CI yet (`K-08`). A 5/5 ad-hoc
pure-logic check for the playback-state helpers was run for the reader/audio
change (`7868558`) on 8 Dec 2026, but that harness is not in the repository.
Two further ad-hoc harnesses for the settings-persistence schema and storage
(14/14 and 5/5) were run for Task 1 on 8 Dec 2026; they are also not in the
repository (see §14).
This document defines the manual and tooling checks that gate a change, plus
the test plan for the data layer that now exists.

---

## 1. Automated checks

| Check | Command | Pass condition |
|---|---|---|
| Fast gate (typecheck + lint) | `npm run verify` | exit 0, 0 errors/warnings |
| TypeScript | `npm run typecheck` | exit 0, no errors |
| ESLint | `npm run lint` | exit 0, 0 warnings |
| Dependency/config health | `npm run doctor` | passes when online (dep/Expo config changes only) |
| Android bundle | `npx expo export --platform android` | export completes |
| Native build (when native deps change) | `npx expo run:android` | installs and launches |

Notes

- `npx expo lint` is unreliable in this environment; always use `npm run lint`.
- `npm run doctor` runs `npx expo-doctor` (requires `registry.npmjs.org` network access) and is excluded from `npm run verify`.
- `expo export` is a bundling smoke test, not a runtime test.
- `npm audit` advisories are transitive toolchain issues; do not force-fix.

---

## 2. Device / emulator matrix

Phase 0 minimum:

| Dimension | Values |
|---|---|
| Platform | Android (primary) |
| Theme | light, dark, system-follow |
| Width | ~320 dp (small), ~393 dp (typical), tablet if available |
| Font scale | default, large (system accessibility) |
| Reader sizes | Arabic 22 / 30 / 46, Tamil 13 / 17 / 26 |
| Orientation | portrait (locked in `app.json`) |

iOS is not verified in this environment; state that explicitly in reports.

---

## 3. Screen-by-screen smoke test

Run after any navigation, theme or component change.

| # | Step | Expected |
|---|---|---|
| 1 | Cold launch | One continuous branded splash (emblem + spinner) until Home lays out, then a 150 ms fade; no white flash or logo re-render |
| 2 | Home | Hero, continue card, next prayer, quick actions visible |
| 3 | Theme toggle from Home | Light/dark switches without restart; contrast holds |
| 4 | Quick action: Search | Search screen opens, back returns to Home |
| 5 | Quick action: Qibla | Separate Qibla screen + caveat copy |
| 6 | Quick action: Bookmarks | List or empty state; back works |
| 7 | Quran tab | 114 surah rows and the offline-source notice |
| 8 | Search "பகரா" / "2" | Al-Baqarah row appears; tap opens reader |
| 9 | Reader | Header, reading modes, all DB ayahs, source note (no sample badge) |
| 10 | Reader mode Arabic-only | Tamil hidden, Arabic RTL, no layout jump |
| 11 | Reader mode Tamil-only | Arabic hidden, line height intact |
| 12 | Reader bookmark | Icon fills; entry appears in Bookmarks |
| 13 | Reader audio dock | Play/pause, previous/next and progress act on the streamed verse; AlQuran.cloud attribution is shown; nothing is downloaded or cached |
| 14 | Prayer tab | Location, five prayers, tomorrow, monthly table |
| 15 | Prayer → Qibla shortcut | Separate screen, same caveat |
| 16 | Settings | All rows navigate or explain; reset works |
| 17 | Appearance | Theme, sizes, mode, live preview |
| 18 | Reciter picker | Selection reflected in reader dock |
| 19 | About | Milestone status, MIT licence, repo link, source attribution |
| 20 | Android back | Predictable at every level; no empty stack |
| 21 | Reader auto-scroll | Playback start/resume/advance aligns the active ayah to the top below the header (12 dp offset); manual scrolling works between transitions; paused playback scrolls freely |
| 22 | Repeat One | Dock switch repeats the active ayah across completion cycles; disabling mid-ayah lets that ayah finish then advances; the final ayah with Repeat One off stops instead of wrapping |

---

## 4. Layout and typography checks

- Tamil ascenders/descenders are not clipped at every font size.
- Arabic diacritics render correctly and text is right-aligned.
- No horizontal scrolling except the monthly table, which must remain usable.
- Cards do not overflow at 320 dp.
- Safe areas respected on notch/punch-hole devices and gesture navigation.
- Bottom tab bar does not cover list content.
- Reader audio dock does not hide the last ayah.
- Long Tamil labels wrap instead of truncating mid-word where meaning matters.
- Gold on white (`goldText` vs `gold`) meets contrast for small text.

---

## 5. Accessibility checks

- TalkBack: every icon button announces a meaningful Tamil label.
- The sample-data badge is reachable and announced near the content.
- Touch targets are at least 44×44 dp.
- Colour is never the only signal for selection (check marks + text also used).
- System font scaling does not break the tab bar or setting rows.
- Reduce-motion: navigation animations remain acceptable (default OS behaviour).

---

## 6. Content integrity checks

These verify that real scripture is intact and that mock UI is still labelled.

- [ ] `assets/quran.db` opens and contains 114 surahs / 6,236 ayahs.
- [ ] No empty Arabic or Tamil fields; `(surah, ayah)` is unique.
- [ ] DB ayahs show no sample badge; the fallback path does.
- [ ] Tanzil (CC BY 3.0) and QuranEnc attribution is visible in the reader/About.
- [ ] Prayer times are described as illustrative.
- [ ] Qibla bearing is described as a sample.
- [ ] Reciter rows mark Saad Al-Ghamdi as having no verified ayah-level audio;
      the other seven offer streaming audio.
- [ ] About states MIT and links the repository.
- [ ] Reading and search make no network request; audio requests occur only
      after an explicit verse play (verify with device network inspector).

---

## 7. Performance checks (manual baseline)

- Cold start to Home: measure on the emulator; record seconds.
- Reader scroll with 3 ayahs and both fonts at maximum size: no visible jank.
- Surah list scroll: stable frame rate.
- Theme toggle: no full-screen remount flash.
- Memory: no unbounded growth after visiting all screens repeatedly.

**Measured 8 December 2026 (CPH2179, dev mode, reader/audio change `7868558`):**

- Quran tab switch 95th percentile 17 ms (previously 61 ms).
- 114-surah fast scroll: 11.25% jank with zero blank rows.
- Al-Baqarah audio-active scroll: 30.71% jank with 0 slow draw commands
  (previously 47.54% with 5) and zero blank gaps during fast multi-fling.

These are dev-mode measurements, not release-APK figures. The release timing
comparison, live-device final-ayah completion boundary and reciter switching
with Repeat One ON remain unverified.

Record numbers in this section. Summarise the outcome in `PROJECT_STATE.md` and
link here; do not duplicate the measurements. Do not claim 60 fps without
measurement.

---

## 8. Future automated test plan

Now that the Phase 1 data layer exists:

1. **Unit tests** (Jest + React Native Testing Library)
   - repository mapping and validation,
   - surah/ayah lookup,
   - bookmark reducer logic,
   - prayer-time formatting,
   - qibla bearing maths.
2. **Content validation tests**
   - 114 surahs, expected ayah totals, unique keys,
   - checksum match against the manifest,
   - no empty Arabic or Tamil fields.
3. **Component tests**
   - reader renders both scripts and respects mode/size props,
   - placeholder badge appears when `isPlaceholder`,
   - empty states.
4. **E2E** (Maestro or Detox) for the manual smoke matrix in §3.
5. **Accessibility** checks in CI where tooling permits.

Testing libraries must be added with owner approval and SDK-compatible versions.

---

## 9. Bug report template

```text
Title:
Build/commit:
Device + Android version:
Theme + font scale:
Screen:
Steps:
Expected:
Actual:
Screenshot/recording:
Is content mock or real?
```

---

## 10. Release gate (future)

A build is not releasable until:

- typecheck, lint, doctor, and tests pass,
- the content manifest validates,
- licences for text, translation and audio are on file,
- attribution is visible,
- accessibility and small-screen checks pass,
- the app makes no unlicensed network call,
- `PROJECT_STATE.md` and `CHANGELOG.md` match the build.

---

## 11. Arabic search regression (K-14)

Run after any change to `assets/quran.db`, the database builder
(`scripts/build_quran_db.py`) or the search layer (`src/data/quranRepository.ts`).
The expected totals below are **complete, uncapped FTS5 matches** from the
regenerated bundled database. The Search screen renders at most 40 ayah rows per
query, so a larger total is not a UI defect and a capped list is not evidence of
the full count.

| Query | Expected total | Notes |
|---|---|---|
| `الرحيم` | 34 | unvocalised |
| `ٱلرَّحِيمِ` | 34 | vocalised Uthmani form; must equal the unvocalised total |
| `الرحمن` | 45 | unvocalised |
| `الكتاب` | 151 | standard Imla'i spelling; must match Uthmani dagger-Alef text |
| `அல்லாஹ்` | 2,194 | Tamil; translation search must keep working |

Pass conditions:

- Vocalised and unvocalised Arabic spellings of the same word return the same
  total.
- Search result rows show the stored Tamil translation unchanged; the reader
  shows the stored Arabic and Tamil text verbatim (`ayahs.arabic_uthmani`,
  `ayahs.tamil_translation`). Normalisation applies to matching only and must
  never rewrite displayed text.
- An Arabic query returning 0 rows is a regression, not an accepted limitation.
- `arabic_normalized` and `arabic_imlaei` both exist on `ayahs_search`, and all
  6,236 ayahs are indexed.

Static checks performed:

| Check | Result |
|---|---|
| `npm run typecheck` | passed |
| `npm run lint` | passed |
| `git diff --check` | passed |
| `assets/quran.db` read-only SQLite check | `integrity_check` = `ok`; 114 surahs, 6,236 ayahs, 6,236 `ayahs_search` rows |

[Verified] These are tooling results, not runtime coverage. There is still no
automated unit/integration suite (`K-08`).

---

## 12. Existing-install database upgrade (K-16)

Bootstrap: `src/services/storage/quranDatabaseBootstrap.ts`, invoked from
`src/app/AppRoot.tsx` before `SQLiteProvider` mounts.

### Owner-performed Android emulator test — 7 December 2026 [Owner-verified]

1. Backed up the existing Quran and preferences databases.
2. Seeded the installed app with the previous database from Git commit `dc480ca`.
3. Confirmed the old database lacked `arabic_normalized` and `arabic_imlaei`.
4. Installed the updated application over the existing installation without
   uninstalling or clearing app data.
5. Confirmed the new database contained both required columns.
6. Confirmed SQLite integrity returned `ok`.
7. Confirmed 114 surahs and 6,236 ayahs.
8. Confirmed the Arabic search for `الرحيم` returned 34 matches.
9. Confirmed the theme preference remained `light` before and after.
10. Force-stopped and relaunched the application.
11. Confirmed the Quran database SHA-256 hash remained identical across the two
    post-upgrade snapshots.

The emulator model, Android API level and build metadata were not recorded; do
not invent them in reports.

**Not verified:** the no-repeat-copy path on ordinary later launches is enforced
by the bootstrap logic (a compatible database returns `ready` without any file
copy), but it was not separately instrumented during this test; only hash
stability after relaunch was observed.

### Expected behaviour

- Required-column detection uses `PRAGMA table_info(ayahs_search)` and checks
  for both `arabic_normalized` and `arabic_imlaei`.
- An outdated database is closed, deleted (including WAL/SHM sidecars) and
  re-imported from the bundled asset, then re-verified. A failed re-verification
  raises an error instead of continuing with a broken index.
- A compatible database is not copied again on subsequent launches.
- `user_preferences.db` is a separate database, so the theme preference survives
  the upgrade.

---

## 13. Reader performance, auto-scroll and Repeat One (8 December 2026)

Feature commit `7868558`; documentation commit `5dc7e2f`. **Implemented** and
**Verified** statically. **Device verified** on CPH2179 (dev mode) as reported by
the build agent; not re-observed during this documentation audit. **Owner
accepted:** not recorded (see `PROJECT_STATE.md` §4). Performance measurements
are in §7; do not duplicate them here.

### Static checks

| Check | Result |
|---|---|
| `npm run verify` (`tsc --noEmit` + `eslint .`) | passed |
| `git diff --check` | passed |
| Playback-state pure-logic checks | 5/5 passed (ad-hoc harness; no committed Jest suite) |

### Device checks — CPH2179, dev mode [Reported]

1. Performance: see §7 for tab-switch, fast-scroll, and audio-active jank
   measurements; zero blank rows/gaps were observed.
2. Top-aligned auto-scroll verified on Al-Baqarah and Al-Ikhlaas: each newly
   playing or resumed ayah aligns below `ScreenHeader`; manual scrolling works
   between transitions; paused playback scrolls freely.
3. Repeat One ON repeats 112:1 across completion cycles.
4. Repeat One disabled mid-ayah finishes 112:1 and advances cleanly to 112:2
   with top alignment.

### Not verified

- Release-APK timing comparison (all performance figures in §7 are dev mode).
- Live-device final-ayah completion boundary with Repeat One off and on.
- Reciter switching while Repeat One is ON.
- iOS or any device other than CPH2179.
- No committed automated regression test covers these behaviours yet (`K-08`).

---

## 14. Settings persistence (Task 1, 8 December 2026)

Branch `feature/surah-reader-screen`, HEAD `1314506`; uncommitted working-tree
changes. **Implemented** and statically **Verified**. **Device verified:** not
run. **Owner accepted:** not recorded (see `PROJECT_STATE.md` §4).

### Scope under test

Five settings persist in the existing `user_preferences.db` `preferences` table:
`theme_preference` (system/light/dark), `arabic_font_size` (22–46, default 30),
`tamil_font_size` (13–26, default 17), `reading_mode` (both/arabic/tamil, default
both) and `reciter_id` (default `alafasy`). Validation and defaults live in the
native-free `src/services/storage/preferenceSchema.ts`; I/O lives in
`preferencesStorage.ts`; hydration is a single synchronous read in
`PreferencesProvider`'s first render. Bookmarks and reading position remain
session-only.

### Commands and results

| Check | Command | Result |
|---|---|---|
| Fast gate | `npm run verify` (`tsc --noEmit` + `eslint .`) | exit 0 |
| Whitespace / diff integrity | `git diff --check` | exit 0 |
| Metro Android dev bundle | `index.bundle` for android requested from Metro | HTTP 200, 5,898,240 bytes; new module included |
| Preference validation harness | ad-hoc Node harness against the compiled `preferenceSchema.ts` | 14/14 checks passed |
| Storage round-trip harness | ad-hoc Node harness using `node:sqlite` with the same SQL statements as `preferencesStorage.ts` | 5/5 checks passed |

### Preference validation harness — 14/14

Covered: defaults on empty storage; valid restore; unknown theme; Arabic sizes
30 and 40 restore; out-of-range clamping; corrupt numeric fallback; rounding;
unknown reading mode; blank reciter id; reciter kept/rejected; default reciter;
font clamping.

### Storage round-trip harness — 5/5

Covered: saved values survive a reopened connection; repeated saves replace in
place; theme-only installs upgrade and receive defaults; corrupt values rejected
on read; reset returns first-install defaults.

### Device testing

None completed. An Android 14 emulator (`sdk_gphone64_x86_64`, package
`com.tamilquran.app`) was briefly attached and then disconnected; it was not
relaunched by instruction. Device details: Android 14 emulator,
`sdk_gphone64_x86_64`, Metro dev bundle. No physical device and no iOS check.

### Not verified

- Device restart tests A–E were not run: reciter persistence plus playback using
  the restored reciter; Arabic size 30 and 40 across restarts; other settings
  across restarts; first-install defaults; hydration flicker and cross-screen
  consistency.
- iOS and any physical device.
- There is still no committed automated test suite or CI (`K-08`); both
  harnesses are ad-hoc and are not in the repository.

---

## 15. Branded icon and continuous startup splash (8 December 2026)

Branch `feature/surah-reader-screen`, HEAD `8314b49`; uncommitted working-tree
changes. **Implemented**, statically **Verified**, owner-reported **Device
verified**, and **Owner accepted** (see `PROJECT_STATE.md` §4).

### Scope under test

- Branded `assets/*.png` launcher, adaptive (foreground/background/monochrome)
  and favicon artwork, Android `mipmap-*` launcher icons and
  `drawable-*/splashscreen_logo.png` (green `#0B5D3B` + gold `#C5A059` emblem).
- `plugins/withBrandedSplash.js` and `app.json`: `#0B5D3B` splash background,
  `@drawable/branded_splash` for API <31, and `windowSplashScreen*` values for
  API 31+.
- Native `MainActivity` overlay (288 dp emblem, 22 dp gold spinner, `topMargin`
  116 dp, fading in after 180 ms) and `BrandSplashModule.hide()`.
- JS handoff: `src/app/brandSplash.ts`, `src/app/startupReadiness.ts`,
  `HomeScreen` `onLayout`, and `Ionicons.font` in the `useFonts()` map.

### Commands and results

| Check | Command | Result |
|---|---|---|
| Fast gate | `npm run verify` (`tsc --noEmit` + `eslint .`) | exit 0, 0 errors/warnings |
| Whitespace / diff integrity | `git diff --check` | exit 0 |
| Kotlin compile | `cd android && ./gradlew :app:compileDebugKotlin --offline` | `BUILD SUCCESSFUL in 39s` |

### Device testing [Owner-reported]

Owner confirmed "verified in my phone": physical Oppo A15s, Android 10 (API 29).
The owner treats the launch sequence, splash-to-Home handoff and icon rendering
as checked on that phone; no CLI/adb capture was taken.

### Not verified

- No emulator run was executed from the CLI after the final edit.
- Android 12+ (API 31+) `windowSplashScreen*` rendering, because the test phone
  runs API 29.
- iOS and web launch behaviour.
- Re-running `npx expo prebuild` regenerates `android/` and would drop the manual
  `BrandSplashModule.kt`, `MainApplication.kt` registration and `MainActivity`
  overlay; that preservation step is not automated yet.
- No committed automated test covers startup handoff or splash dismissal
  (`K-08`).

---

> **Retired record (14 December 2026):** §16–§19 document the TajweedFormer /
> Quran Lab R&D that was removed from the codebase on
> `feature/open-quran-ai-stack-evaluation` (code baseline `0d70cf1`). They are
> preserved verbatim as historical evidence and their results still stand as
> history, but the files and commands they cite
> (`modules/tajweed-engine/`, `:tajweed-engine:compileDebugKotlin`, the `__DEV__`
> harness, SDK 4.1.1 model preparation) **no longer exist on this branch** and
> must not be re-run. Current removal evidence is in §20.

## 16. Android TajweedFormer V4 infrastructure and Stage 2 sample-clip smoke test (9 December 2026)

Branch `feature/quran-audio-ai-transcription`, HEAD `e828f79`. **Implemented**
and **Verified** statically and by native build; **Device verified** on CPH2179
for the sample-clip path only. **Owner accepted:** Stage 1 native infrastructure
and the Stage 2 sample-clip smoke test (committed in `e828f79`); the complete
Quran recitation/verification feature is **not** built or accepted. The
unrelated uncommitted `src/features/home/HomeScreen.tsx` change was excluded from
`e828f79` and is out of scope here.

### Scope under test

- `modules/tajweed-engine/` — Android-only local Expo Module
  (`expo-module.config.json` declares `"platforms": ["android"]`) wrapping
  `ai.quranlab:tajweedformer:4.1.0` from Maven Central. Process-scoped
  `TajweedClient`/`TajweedModel`, Kotlin coroutines on `Dispatchers.IO`,
  mutex-guarded engine/session operations, one active session at a time.
- Typed facade (`src/index.ts`, `TajweedEngine.types.ts`):
  `prepareModel`, `getStatus`, `diagnose`, `startListening`, `stopListening`,
  `cancelListening`, `removeModels`; events `onEngineState`,
  `onRecognitionChunk`, `onTakeCompleted`, `onEngineError`.
- Capture path: `model.listen(...)` inside the SDK (sample clip or microphone).
  Raw PCM and raw `FloatArray` head tensors never cross the React Native bridge;
  only settled tokens, tentative tokens, decoded text and status/error payloads
  are emitted.
- `plugins/withTajweedFormer.js`: `android.minSdkVersion=26`, `libqlcore.so` in
  `keepDebugSymbols`, and `QURANLAB_KEY` read from the git-ignored
  `android/local.properties` into `BuildConfig.QURANLAB_KEY`.
- `src/features/dev/TajweedSmokeHarness.tsx`, mounted as
  `{__DEV__ && homeReady ? <TajweedSmokeHarness /> : null}` in
  `src/app/AppRoot.tsx`. Nothing downloads, prepares or listens at startup; every
  action is an explicit tap.

### Static and native-build checks

| Check | Command | Result |
|---|---|---|
| Expo autolinking | `npx --no-install expo-modules-autolinking resolve -p android` | `TajweedEngine` module resolved |
| Fast gate | `npm run verify` (`tsc --noEmit` + `eslint .`) | exit 0, 0 errors/warnings |
| Whitespace / diff integrity | `git diff --check` | exit 0 |
| Android debug build | `npm run apk:debug` | `BUILD SUCCESSFUL in 53s` |
| Merged APK inspection | `app-debug.apk` contents | `arm64-v8a/libqlcore.so`, `libtajweedformer_jni.so`, `libtajweedformer_opus.so`, `minSdkVersion="26"`, `RECORD_AUDIO` present |

`package.json` `apk:release` now passes
`-PreactNativeArchitectures=arm64-v8a,armeabi-v7a`, so the release script no
longer produces x86/x86_64 artefacts.

### Device checks — CPH2179 [Reported by the build agent; not re-observed during this documentation audit]

- Device: physical Oppo A15s (`CPH2179`), Android 10 / API 29, ABI
  `arm64-v8a`. Development (`__DEV__`) build, because the harness only renders
  there. [Inferred from the harness `__DEV__` guard]
- Key/attestation: development key accepted (`key.accepted: true`,
  `config: "fresh"`), TEE Keystore, hardware attestation
  (`attestation.state: "attested"`), `lease: "valid"`,
  `core: "4.1.0-c4 android-arm64-v8a"`.
- Model: `v4.0`, version `4.0.0`, build
  `5deaf748fe5f02f150d7c7b074356097583c7e5b`; CPU backend; context `c16_l64`;
  `chunkMs: 320`. Download `55,527,216` bytes (~55.53 MB); `75,836,872` bytes
  (~75.84 MB) on disk.

| `prepareModel()` timing | Elapsed |
|---|---|
| First cold call (includes download) | 54,373 ms |
| Subsequent in-process call | 287 ms |
| Cached call after `force-stop` + relaunch | 3,944 ms |

No model download or engine initialisation occurs at app startup.

### Stage 2 sample-clip run

The model exposed 5 built-in sample clips: `Abdul_001001`, `Husary_001001`,
`Saood_001001`, `Husary_112001`, `Husary_112001_vsub2`. Only `Abdul_001001` was
exercised.

| Observation | Result |
|---|---|
| `onRecognitionChunk` events | 13 |
| Settled tokens accumulated | 21 |
| `onTakeCompleted` events | 1 — `reason: "SOURCE_END"`, `durationMs: 5120` |
| Errors (`onEngineError`) | 0 |
| Dropped chunks | 0 |
| `RECORD_AUDIO` runtime grant | `granted=false`; microphone `notAsked` |

Raw decoded model output for `Abdul_001001` (verbatim; **not** a Tajweed or
recitation-accuracy check):

```text
ب i س م i ل aa ه i ر a ح م aa ن i ر a ح ii م
```

### Not verified in this Stage 2 record

- Live microphone listening, stop/cancel and background/foreground behaviour
  during an active session — not exercised in the Stage 2 run; later covered by
  the Stage 3 session in §17.
- Quran reference alignment, calibrated Tajweed feedback and any user-facing
  recitation UI — not implemented.
- Any recitation-accuracy benchmark; the decoded string above is raw model
  output.
- Errors, stalls or memory behaviour beyond the single sample-clip run.
- Production SDK key, Play signing-certificate registration, release-mode
  behaviour, and iOS (the module is Android-only).
- No committed automated test covers this module (`K-08`).

---

## 17. Stage 3 — live microphone lifecycle testing (9 December 2026)

Branch `feature/quran-audio-ai-transcription`, HEAD `e828f79` plus an uncommitted
harness edit. **Partially implemented:** the Stage 3 work is a `__DEV__`
harness extension only; no SDK or app UI code changed. **Device
verified** (reported and owner-confirmed on device) for the checks below, subject
to the outstanding issues listed at the end. **Owner accepted:** not yet — Stage 3
is awaiting review and follow-up fixes. Stage 1–2 remain owner-accepted (`e828f79`,
§16). These results predate the uncommitted cancellation-classification fix in
`TajweedEngineModule.kt`; that fix and its separate Waydroid regression run are
recorded in §18.

The unrelated uncommitted `src/features/home/HomeScreen.tsx` change is a separate
UI experiment, is not part of this stage, and was excluded from this record.

### Scope under test

- `src/features/dev/TajweedSmokeHarness.tsx` (uncommitted): a new **Live
  Microphone (model.listen)** card with Start Mic, Mic (2s Silence), Stop and
  Cancel actions, a microphone diagnosis readout, first-chunk latency and
  inter-chunk gap tracking, and separate accumulated-settled vs latest-tentative
  token display. Still gated by `if (!__DEV__) return null`; every action is an
  explicit tap.
- Unchanged by the harness work in this stage: `modules/tajweed-engine/` Kotlin
  module, the SDK version, `plugins/withTajweedFormer.js`, and all production
  screens. (The separate uncommitted Kotlin cancellation fix is §18.)

### Device and build

Physical Oppo A15s (`CPH2179`), Android 10 / API 29, ABI `arm64-v8a`, `DEBUGGABLE`
development build with the `__DEV__` harness visible. All performance numbers
below come from that debuggable dev build and are **not** release benchmarks.

### Live microphone results

| Claim | Evidence | Status |
|---|---|---|
| Live capture through `model.listen()` works | Android `AudioService` recorded `VOICE_RECOGNITION` sessions `riid:1159`–`1247` | [Verified] |
| Streaming events reach TypeScript | `onRecognitionChunk` events on the 320 ms chunk window; unchanged silent chunks suppressed in `TajweedEngineModule.kt` | [Verified] |
| Settled/tentative token transitions | Tentative tokens resolve into `newlySettledTokens` across consecutive chunks; both streams render in the harness | [Verified] |
| `stopListening()` releases `AudioRecord` | `AudioRecord: stop(118)` → `~AudioRecord(118)` in ~77 ms, `AudioService` rec stop, exactly one `onTakeCompleted` with `reason=FINISHED` | [Verified] |
| `cancelListening()` works | Harness cancel run completed | [Owner-verified] |
| Cancellation preserves partial results | Owner observed | [Owner-verified] |
| Backgrounding ends recognition without auto-restart | Owner observed; `OnActivityEntersBackground` cleanup path with `reason=BACKGROUND` | [Owner-verified] |
| Microphone permission denial is handled | Owner observed | [Owner-verified] |
| Re-granting permission restores capture | `MicrophonePermissionActivity` → `GrantPermissionsActivity`, then live capture `riid:1247` | [Owner-verified] |
| No recording client left behind | `AudioService` rec start/stop pairs matched; `AudioFlinger` `Standby: yes`, `AUDIO_DEVICE_NONE` | [Verified] |
| No native or Java crash | `adb logcat -b crash -d` empty | [Verified] |

Completion reasons observed: normal stop → `FINISHED` (single completion event),
explicit cancel → `CANCELLED`, app backgrounding → `BACKGROUND`.

**Log retention caveat:** for some short cancel/background/permission-denial runs
the detailed JS `[TajweedSmoke]` lines rotated out of Android's 256 KiB main
logcat ring buffer. Do not claim every individual JS event timestamp was
independently captured; the reasons above were read from the completions that
survived.

### First long microphone session — DEBUGGABLE dev-build measurements

Recorded once to characterise behaviour, not to benchmark. Session was a
continuous live-mic run, not a Quran-accuracy test.

| Measurement | Value |
|---|---|
| Session duration | 108,400 ms |
| Settled tokens | 344 |
| CPU (8 cores) | ~133% during capture, ~57.1% after stop |
| Native heap | ~195.89 MB |
| Dalvik heap | ~29.63 MB |
| Total PSS | ~444.56 MB |
| Battery temperature | 35 °C → 36 °C |
| Completion GC | 19 MB young GC at session end |
| Choreographer | 39 and 26 skipped frames |
| OpenGLRenderer | 1,435 ms frame stall (`Davey!`) |

Representative raw model output (verbatim, **not** accuracy evidence): the live
stream progressed across Al-Fatihah into Al-Mu'minun phonetic tokens, e.g.
`ق u ل ف a ء ن aa ت u س ح a ر uu ن`. A follow-up sample-clip run of
`Husary_112001_vsub2` produced 16 settled tokens at `durationMs=6720`,
`reason=SOURCE_END`, decoded as `ق u ل ب i ر a ل aa ه u ء a ح a د`. These strings
show the pipeline streams recognised tokens; they do not verify Quran
transcription accuracy.

### Outstanding engineering issues (open, not fixed)

1. **Cancellation error classification.** `RecognizerException$Cancelled` (a
   `TajweedError` subclass with `code="cancelled"`) originally reached
   `onEngineError` through the `TajweedEngineModule.kt` `chunksJob`/`eventsJob`
   `.catch` handlers, the `Ended.Reason.ERROR` handler, and the
   `stopListeningInternal` race. **Fixed in the working tree (uncommitted) on
   9 December 2026:** lifecycle-initiated `CANCELLED` and `BACKGROUND`
   completions are now recorded as expected cancellations and emit a single
   `onTakeCompleted` instead of an engine error, genuine `TajweedError`s such as
   `microphone_denied` still reach `onEngineError`, and the `stopListening()` +
   cancel race resolves through the expected-cancellation path.
   `npm run verify`, `git diff --check` and
   `./gradlew :tajweed-engine:compileDebugKotlin --offline` pass (0 warnings),
   so it is **Verified**; the Waydroid runtime regression is in §18.
   **Owner accepted:** not yet — the fix is uncommitted with the Stage 3 harness
   change.
2. **Performance investigation.** The 1,435 ms frame stall, 19 MB young GC,
   skipped frames and CPU/RAM figures above need follow-up. Candidate areas to
   examine: repeated cumulative decoded-text payloads, unbounded settled-token
   arrays held in React state, per-chunk object allocation, development logging
   overhead, and release-build behaviour. **Root cause is not established.**
3. **Accuracy and product features.** Word alignment accuracy, mistake
   localisation, Tajweed-violation accuracy, false-positive/negative rates,
   multi-reciter accuracy, a Quran reference matcher, a calibrated
   recitation-decision engine and a production Mushaf feedback UI are **not
   implemented and not verified**.

### Not verified

- Any measure of Quran transcription accuracy, alignment or Tajweed scoring.
- Release-build (non-debuggable) performance; the stall and memory figures are
  development-build observations only.
- Behaviour on any device other than `CPH2179` in this Stage 3 record; the
  Waydroid x86_64 regression run is recorded separately in §18. No Android
  emulator run was performed for this stage.
- Any committed automated test for the module or harness (`K-08`).
- Production SDK key, Play signing-certificate registration, and iOS.

### Commands run

| Check | Command | Result |
|---|---|---|
| Fast gate | `npm run verify` (`tsc --noEmit` + `eslint .`) | exit 0, 0 errors/warnings |
| Whitespace / diff integrity | `git diff --check` | exit 0 |

No Android release benchmark and no automated unit tests were run for
`TajweedEngine`.

---

## 18. Waydroid (LineageOS 20 / Android 13 / x86_64) cancellation-classification regression (9 December 2026)

Branch `feature/quran-audio-ai-transcription`, HEAD `e828f79` plus uncommitted
working-tree changes (the Stage 3 harness extension and the
`TajweedEngineModule.kt` cancellation fix). **Implemented** (uncommitted Kotlin
fix), **Verified** statically and by native compile, and **Device verified** on
the Waydroid container for the checks below. **Owner accepted:** not yet — both
the Kotlin fix and the harness change are uncommitted and awaiting review. Stage
1–2 remain owner-accepted (`e828f79`, §16).

The results below were reported by the build agent for this documentation sync
and were not re-observed during the audit. The unrelated uncommitted
`src/features/home/HomeScreen.tsx` change was not part of this run.

### What the fix changes

- User- and lifecycle-initiated cancellations (`cancelListening()`,
  `OnActivityEntersBackground`, `OnDestroy`, and the `stopListening()` + cancel
  race) now emit exactly one `onTakeCompleted` with `CANCELLED`/`BACKGROUND` and
  **no** `onEngineError(code="cancelled")`.
- Genuine engine failures are preserved: a `TajweedError` that is not a
  cancellation (for example `microphone_denied`) still reaches `onEngineError`
  and is recorded in `lastError`.
- A `stopListening()` that races a cancellation resolves through the
  expected-cancellation path instead of surfacing a spurious error (code paths in
  `ExpectedCancellation`, `markExpectedCancellation`, `handleSessionFlowFailure`,
  `isCancellationError`).

### Environment under test

| Item | Value |
|---|---|
| Runtime | Waydroid container `192.168.240.112:5555`, model `WayDroid_x86_64_Device` |
| Distribution | LineageOS `20.0-20260927-VANILLA-waydroid_x86_64`; `ro.build.display.id` = `lineage_waydroid_x86_64-userdebug 13 TQ3A.230901.001 eng.aleast.20260927.215901 test-keys` |
| Android platform | Android 13 / API 33 |
| ABI | `x86_64` (`abilist`: `x86_64,x86,arm64-v8a,armeabi-v7a,armeabi`) |
| SDK / native core | `4.1.0` / `4.1.0-c4 android-x86_64` |
| Model | `v4.0`, version `4.0.0`, CPU backend, `context=c16_l64`, `chunkMs=320` |
| Debug APK native libs (`x86_64`) | `libqlcore.so`, `libtajweedformer_jni.so`, `libtajweedformer_opus.so` |
| Key/attestation | Software KeyStore; `attestation.state="unattested"`, `why="unsupported"` — **not** comparable to the Oppo A15s TEE hardware attestation in §16/§17 |

This is an x86_64 emulated Android runtime, not a physical ARM device; nothing
below establishes physical-device RAM, thermal or release-mode behaviour.

### Regression results

Test A and Test D were verified earlier in the same session on this Waydroid
image; Tests E, B and C were run afterwards as separate isolated captures on the
rebuilt debug APK containing the uncommitted cancellation fix. Every test that
recorded audio used its own session (distinct `AudioService` recording `riid`), so
no two captures shared a recording client.

| Test | Scenario | Key evidence | Status |
|---|---|---|---|
| A | Normal stop | Laptop mic `riid:6327`; duration `133,160 ms`; `343` settled tokens; exactly one `onTakeCompleted(reason=FINISHED)`; `0` errors; final state `ready`; `listening=false`; `rec stop riid:6327` | [Device verified] |
| D | `RECORD_AUDIO` denial | User tapped "Don't allow" → `[TajweedSmoke] onEngineError: code=microphone_denied`; `startListening` rejected; state stayed `ready`; `listening=false`; zero `AudioService` recording session; no crash | [Device verified] |
| E | Permission recovery | `RECORD_AUDIO` granted (`USER_SET\|USER_FIXED`); live laptop-mic capture `riid:9943`; duration `16,400 ms`; `37` settled tokens; one `onTakeCompleted(reason=FINISHED)`; `0` errors; `lastError=null`; `state=ready`; `modelReady=true`; `listening=false`; `rec stop riid:9943`; `AudioFlinger Standby: yes`; 0 crashes | [Device verified] |
| B | Explicit cancellation | Duration `9,280 ms`; `34` settled tokens preserved; one `onTakeCompleted(reason=CANCELLED)`; `0` errors — **no** `onEngineError: cancelled`; `lastError=null`; `state=ready`; `modelReady=true`; `listening=false`; `rec stop riid:9951`; `AudioFlinger Standby: yes`; 0 crashes | [Device verified] |
| C | Background lifecycle | Duration `9,600 ms`; `40` settled tokens preserved; one `onTakeCompleted(reason=BACKGROUND)`; `0` errors; `lastError=null`; returning to the foreground did **not** restart the microphone; `state=ready`; `modelReady=true`; `listening=false`; `rec stop riid:9959`; `AudioFlinger Standby: yes`; 0 crashes | [Device verified] |

Settled-token counts above are raw model output, **not** Quran transcription
accuracy evidence.

Android 13 / LineageOS permission caveat: after the denial in Test D, Android set
`USER_FIXED`, so a second "Start Mic" tap failed immediately (`96 ms`) without a
re-prompt. That is Android 13 runtime-permission behaviour in this environment
and must not be presented as identical to ColorOS on Android 10.

### Audio input and output

- Input: the physical laptop microphone on the CachyOS host was routed into
  Waydroid as `Built-In Mic` and streamed real chunks at roughly the 320 ms
  cadence.
- Output: system-level speaker playback activity was observed (`AudioOut_D`,
  `DeviceId:2`, MediaPlayer `piid:9935`), but **in-app AlQuran.cloud Ayah
  playback on Waydroid is not verified** — an earlier tap missed the Play button
  bounds. Do not claim in-app Ayah playback works on Waydroid.

### Physical device (CPH2179) status

On the rebuilt APK, the physical Oppo A15s (`CPH2179`, Android 10 / API 29)
previously passed Normal Stop, Cancel, Background and Permission Recovery. The
in-app permission-denial (`microphone_denied`) check has **not** been repeated on
that rebuilt APK, and the Waydroid API 33 denial does not prove ColorOS Android 10
behaviour.

### Commands run

| Check | Command | Result |
|---|---|---|
| Fast gate | `npm run verify` (`tsc --noEmit` + `eslint .`) | exit 0, 0 errors/warnings |
| Whitespace / diff integrity | `git diff --check` | exit 0 |
| Native compile | `./gradlew :tajweed-engine:compileDebugKotlin --offline` | success, 0 warnings |
| Debug APK rebuild | debug build reinstalled on Waydroid | launched, harness visible |

### Not verified in this record

- In-app AlQuran.cloud Ayah playback on Waydroid.
- Physical-device (`CPH2179`) in-app permission denial on the rebuilt APK.
- The concurrent `stopListening()` + `cancelListening()` / `BACKGROUND` race on a
  device; only the code path was reviewed and compiled.
- Release-build (`assembleRelease`) performance and memory/GC behaviour. The
  `1,435 ms` CPH2179 dev-build frame stall and ~444 MB PSS remain open, and the
  Waydroid x86_64 run does not establish physical-device RAM, thermal or release
  performance.
- Quran reference matcher, calibrated recitation-decision engine, production
  Mushaf feedback UI and any accuracy benchmark — not implemented and not
  performed.
- Production SDK key, Play signing-certificate registration, and iOS.
- Any committed automated test for the module or harness (`K-08`).

---

## 19. M0 — TajweedFormer SDK 4.1.1 diagnostics and take snapshots (physical Oppo A15s, 10 December 2026)

Branch `feature/quran-audio-ai-transcription`. **Implemented**, **Verified**
statically and by native build, and **Device verified** on the physical Oppo A15s
(`CPH2179`) for the checks below. The tested working tree was uncommitted at
HEAD `a3e773b` when the device run was made; the tested code is now committed as
`86ac2a6` (`feat(tajweed): add SDK 4.1.1 take snapshots and diagnostics`).
Branch HEAD at this documentation sync is `ca382de` (`chore: improve ESLint
global ignores`), which does not change the module. **Owner accepted:** not
recorded. M1 (single-Ayah reference matching) and M2 (calibrated decision engine)
are **not started**; nothing here aligns, scores or judges a recitation.

The results below were reported by the build agent for this documentation sync.
They were not re-observed during the audit; the source files, dependency version
and harness actions cited were re-read and match.

### Scope under test

- `ai.quranlab:tajweedformer` bumped from `4.1.0` to `4.1.1`
  (`modules/tajweed-engine/android/build.gradle`).
- New `TakeSnapshot.kt` in `modules/tajweed-engine/android/src/main/java/com/tamilquran/tajweedengine/`:
  a bounded, process-local copy of the whole-take heads retained for later native
  CTC alignment. It copies the five heads `log_probs`, `inter1_log_probs`,
  `timing_log_probs`, `gem` and `attr_qalqalah`; `conf` is deliberately skipped
  because the decoded layer already carries its effect through
  `TajweedToken.confidence`. The single-slot store holds at most one snapshot and
  enforces a 64 MiB (`MAX_RETAINED_BYTES`) hard guard; a take over the guard is
  measured and dropped, never retained. Installing a new snapshot frees the
  previous one; `releaseTakeSnapshotAsync`, `removeModelsAsync` and `OnDestroy`
  free it explicitly.
- Additive `TajweedEngineModule.kt` bridge: `getReferenceInfoAsync`,
  `inspectReferenceAyahAsync`, `getTakeSnapshotInfoAsync`,
  `releaseTakeSnapshotAsync`, the existing session token exposed as the take id,
  metadata in the status payload, and snapshot capture inside the existing
  `stopListening` → `session.finish()` path. The streaming/`listen`/`cancel`
  lifecycle is not changed; a cancel, backgrounding or self-ended take
  intentionally produces no snapshot. A release naming a different `takeId` is a
  no-op, so a late release cannot discard a newer take.
- Typed facade and wire contracts (`modules/tajweed-engine/src/index.ts`,
  `TajweedEngine.types.ts`) plus a `__DEV__`-only
  "M0 Metadata & Take Snapshot (diagnostics only)" card in
  `src/features/dev/TajweedSmokeHarness.tsx` (actions Ref Info, Ref 1:1 / 112:1,
  Snapshot, Release Snapshot). The card reports counts and byte sizes only;
  matrices never cross the bridge. Calibration thresholds are surfaced in the
  status payload because they prove the file parsed; they are data for native code
  and are never applied from TypeScript.

### Environment under test

| Item | Value |
|---|---|
| Device | Oppo A15s `CPH2179`, Android 10 / API 29, physical ARM device |
| ADB target | `192.168.43.1:5555`, serial `6PO7VOZ9BAV4LJ7S` |
| Installed APK | Debug build rebuilt by `expo run:android` at 09:55, installed with `-r` (app data preserved) |
| APK ABI | `arm64-v8a` only (the host rebuild superseded the earlier dual-ABI 09:47 artifact) |
| SDK dependency / runtime | `4.1.1` / `sdk.version=4.1.1` |
| Native core label | `4.1.0-c4 android-arm64-v8a` — the `.so` is byte-identical to the 4.1.0 build; the 4.1.1 changes are Kotlin/dex only |
| Model | version `4.0.0`, id `5deaf748…`, CPU backend, `context=c16_l64`, `chunkMs` as configured by the session |
| Prepare model | `33,968 ms` (model absent on device and re-downloaded) |
| Android floor | `minSdkVersion 26` (`modules/tajweed-engine/android/build.gradle` clamps to at least 26) |
| Model cache | `55,527,216` B downloaded, `74,673,564` B stored, `74,520` KB under `no_backup/quranlab`; retained, not deleted |

This is a physical ARM device running a debug build; it does not establish
release-build performance, thermal behaviour or a production SDK key.

### Lifecycle results

| Test | Scenario | Key evidence | Status |
|---|---|---|---|
| 1 | Normal stop | `FINISHED`, `takeId=1`; snapshot retained | [Device verified] |
| 2 | Second normal stop | `FINISHED`, `takeId=2`; new snapshot replaced the previous one | [Device verified] |
| 3 | Explicit cancel | `CANCELLED`, `takeId=3`; **no** engine error emitted; previous snapshot preserved | [Device verified] |
| 4 | Background lifecycle | `BACKGROUND`, `takeId=4`; microphone not restarted on foreground return; previous snapshot preserved | [Device verified] |

After the run the microphone was released: AudioFlinger reported no active record
clients (`"No active record clients"`). No native/Java crash and no ANR were
observed over the session; the process id remained stable at `3335`.

### Snapshot dimensions and memory

| Measurement | Take 1 | Take 2 |
|---|---|---|
| Retained frames (40 ms CTC grid) | `2,488` | `368` |
| Retained bytes | `1,612,224` | `238,464` |
| Copy duration | `5 ms` | `1 ms` |
| Retained heads | 5 (0 missing) | 5 (0 missing) |

- `releaseTakeSnapshotAsync` reduced the reported retained bytes to `0`.
- Releasing and then finishing another take installed a new snapshot and freed
  the prior copy; cancel and background left the previous snapshot in place.
- Snapshot size per 40 ms frame is ~648 B for this model, consistent with the
  host JVM measurement used to size the 64 MiB guard.
- PSS measurements (whole process, noisy, not attributable to the snapshot
  alone): baseline `390,124` KB; after take 1 `424,252` KB; after release
  `416,256` KB; during take 2 `434,385` KB; final `405,168` KB with swap PSS
  `45,608` KB. They must not be read as the snapshot's own cost.

### Audio buffering

- `droppedChunks: 0` for the run.
- Chunk-arrival stalls of up to ~`21.5 s` were observed while the model caught up;
  chunks continued to arrive during `finish()`.
- Take 1 retained `2,488` frames = `99.52 s` of 40 ms frames against `99.70 s`
  wall time (`+0.18 s`), so the retained take covered essentially the whole
  capture despite the stalls.
- `durationMs` on completion is the last settled token's `lastMs` (pre-existing
  behaviour at the `session.finish()` call site), not the take length. Take 1
  reported `74,240` ms against `99.52 s` of retained frames; this is an outstanding
  clarification, not a snapshot defect.

### Reference data

- The reference pack remains not approved and **not downloaded**:
  `isDownloaded=false`, `names=[]`. `names()` is read only when a pack is already
  stored, so these calls never fetch one.
- The `inspectReferenceAyahAsync` `reference_missing` path was **not** observed at
  runtime: the harness "Ref 1:1 / 112:1" action is disabled while
  `downloaded=false`, and Hermes CDP attach for the release/debug page was refused
  with close code `1006` (also for a synthetic page).
- Calibration identity, contexts, presets and thresholds are exposed in the
  status payload, but the harness does not render or log the full calibration
  SHA, `modelId`, `tokensSha256`, contexts, presets, thresholds or token names.

### Commands run

| Check | Command | Result |
|---|---|---|
| Fast gate | `npm run verify` (`tsc --noEmit` + `eslint .`) | exit 0, 0 errors/warnings |
| Whitespace / diff integrity | `git diff --check` | exit 0 |
| Module compile | `./gradlew :tajweed-engine:compileDebugKotlin` | BUILD SUCCESSFUL |
| Debug APK | `./gradlew :app:assembleDebug` | BUILD SUCCESSFUL |
| Device checks | `adb` over `192.168.43.1:5555` | lifecycle, snapshot, buffering and PSS captures above |

### Not verified in this record

- `inspectReferenceAyahAsync` `reference_missing` and the successful per-ayah
  reference counts (the pack is not on the device; the action is disabled).
- Stale-`takeId` release, double release, `OnDestroy` cleanup and
  `removeModelsAsync` cleanup at runtime. Testing these would destroy the model
  cache or require a force-stop, so they were reviewed in source only.
- Harness rendering/logging of `startListening.takeId`, per-chunk `takeId` values,
  full calibration identity, contexts, presets, thresholds and token names.
- Release-build (`assembleRelease`) performance, memory and thermal behaviour.
- Any additional 4.1.1 audio-buffer stress testing beyond the single run above.
- Quran reference matching, CTC alignment, calibrated decisions, Tajweed feedback
  and any accuracy benchmark — not implemented (M1/M2).
- The Waydroid results in §18 were captured on SDK `4.1.0` / x86_64 and do not
  establish 4.1.1 or ARM behaviour; they remain a separate record.

---

## 20. TajweedFormer removal verification (14 December 2026)

Branch `feature/open-quran-ai-stack-evaluation`, code baseline `0d70cf1`; the
removal itself was still a working-tree change when this section was written.
**Implemented** and **Verified** statically and by native build. **Not Device
verified** and **not release verified**.

### What was removed

- `modules/tajweed-engine/` (local Expo module, Kotlin bridge, TypeScript facade,
  `ai.quranlab:tajweedformer` dependency), `plugins/withTajweedFormer.js` and its
  `app.json` entry, `src/features/dev/TajweedSmokeHarness.tsx` plus its import and
  render in `src/app/AppRoot.tsx`, `.opencode/skills/tajweed-engine-native/`, and
  the `QURANLAB_KEY` entry in `android/local.properties` (its value was neither
  read nor recorded). Documentation corrections accompany the change.

### Checks run

| Check | Command / method | Result |
|---|---|---|
| Typecheck + lint | `npm run verify` | exit 0 |
| Whitespace / diff integrity | `git diff --check` | exit 0 |
| Native Kotlin compile | `./gradlew :app:compileDebugKotlin --offline` | succeeded |
| Expo autolinking | `npx --no-install expo-modules-autolinking resolve -p android` | no TajweedEngine module |
| APK native libraries | `unzip -l app-debug.apk` | no `libqlcore.so`, `libtajweedformer_jni.so` or `libtajweedformer_opus.so` |
| APK dex content | `strings` over all `classes*.dex` | 0 matches for `tajweedformer`, `quranlab`, `tajweedengine`, `libqlcore`; 0 for the key name |
| APK manifest | `aapt` / `aapt2 dump badging`, `aapt2 dump xmltree` | `minSdkVersion` 24, `targetSdkVersion` 36 |
| APK ABIs | `aapt dump badging` | `arm64-v8a`, `x86_64`; 20 `.so` per ABI |
| APK size | `stat` | 108,710,783 bytes (103.7 MiB) |
| Merged manifest | merger blame report + merged `AndroidManifest.xml` | no `RECORD_AUDIO`, `MicrophonePermissionActivity`, `RECEIVE_BOOT_COMPLETED`, `FOREGROUND_SERVICE` or WorkManager entries |

### Remaining Android permissions (verified through the manifest-merger blame report)

`INTERNET`, `MODIFY_AUDIO_SETTINGS` (written by the `expo-audio` config plugin),
`READ_EXTERNAL_STORAGE`/`WRITE_EXTERNAL_STORAGE` (maxSdk 32),
`SYSTEM_ALERT_WINDOW` and `VIBRATE` come from the app manifest;
`ACCESS_LOCAL_NETWORK` from `com.facebook.react:react-android:0.88.1` (debug only);
`ACCESS_NETWORK_STATE` and `WAKE_LOCK` from `androidx.media3:media3-exoplayer`
(streaming audio); and `com.tamilquran.app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`
from `androidx.core`. None are attributable to the removed SDK, and none were
changed.

### Not verified in this record

- No physical-device or emulator smoke test after removal: startup, reading,
  search, audio playback, settings restart and splash were not re-run.
- No release APK was built or inspected, so the release manifest permission set
  and release native libraries are unconfirmed.
- `minSdkVersion` is 24 again; no Android 7.0/7.1 (API 24–25) device run exists.
- No performance, memory or thermal measurement of the post-removal build.
- Quran reading/search/audio regression rests on `npm run verify` (types and
  lint), not on runtime evidence.

### Historical relationship

§16–§19 remain the only device evidence for the removed code and are otherwise
untouched. They describe the removed integration, not the current branch.
