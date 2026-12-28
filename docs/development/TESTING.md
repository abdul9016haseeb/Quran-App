# Testing and QA — Tamil Quran App

**Last updated:** 28 December 2026
**Applies to:** Phase 0 UI + Phase 1 offline Quran content + Android
recitation-verification R&D (M0–M1.3a, live Mushaf R&D experience, Jest test suite & CI through `7fb868c`)

Automated checks now include both the React Native Jest suite (`npm run verify`
runs `tsc --noEmit`, `eslint .`, and `jest`; `15/15` suites, `95/95` tests at
`7fb868c`), GitHub Actions CI, and the JVM unit tests under
`modules/tajweed-engine/`. See §24 for the 28 December 2026 verification record.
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
recorded. At M0 the M1 milestones (now M1.1a–M1.2a, §20–§22) were not started;
M1.2b and M2 remain not started, and nothing here aligns, scores or judges a
recitation.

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
- The pack was later acquired under M1.1b on SDK 4.1.2 (§21). The M0
  observations above stay as recorded for 4.1.1.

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
  and any accuracy benchmark — not implemented (M1/M2); M1.2a later added the
  offline aligner described in §22.
- The Waydroid results in §18 were captured on SDK `4.1.0` / x86_64 and do not
  establish 4.1.1 or ARM behaviour; they remain a separate record.

---

## 20. M1.1a — TajweedFormer SDK 4.1.2 integration (physical Oppo A15s, 15 December 2026)

Branch `feature/quran-audio-ai-transcription`, recorded at HEAD `0765abb`
(`feat(tajweed): add SDK 4.1.2 reference inspection and M1.2a Viterbi aligner`,
15 December 2026). M1.1a, M1.1b and M1.2a share that commit. **Implemented** and
**Device verified** on the physical Oppo A15s for the checks below; **Owner
accepted:** acceptance is not separately recorded, and nothing here is
user-facing.

### Scope under test

- `ai.quranlab:tajweedformer` moved from `4.1.1` to `4.1.2`
  (`modules/tajweed-engine/android/build.gradle`).
- The generated Android project was regenerated, `minSdkVersion` remained 26, and
  `keepDebugSymbols += ['**/libqlcore.so']` stayed applied in both
  `plugins/withTajweedFormer.js` and the module's `packagingOptions`.
- The development SDK key configuration was restored and verified from
  `android/local.properties` into `BuildConfig.QURANLAB_KEY`; the key is not
  printed or committed. The existing debug signing identity was preserved.

### Device results — CPH2179 [Reported]

| Check | Result |
|---|---|
| Debug APK build | Built successfully |
| Install | Installed as an update (`-r`), same debug signing identity |
| SDK initialisation | Initialised successfully |
| Development key | Accepted; TEE/attested state observed |
| Model | `4.0.0` downloaded once and cached; a later model preparation reused the cache |
| Sample-clip recognition | Passed |
| Live Arabic microphone recognition | Passed |
| Stop / cancellation / background interruption | Passed |
| Audio resource | `AudioRecord` released after termination |
| Stability | No crash and no ANR observed |

This is a physical ARM device running a debug build. It does not establish
release-build, thermal or production-key behaviour.

### Performance observation — not a proven improvement

- The historical ~`21.5 s` chunk-arrival stall recorded in §19 did **not**
  reproduce during this bounded 4.1.2 testing.
- A directly comparable stress benchmark against 4.1.1 was **not** completed, so
  the observation is **not** evidence that 4.1.2 fixed the stall. It is recorded
  as [Not verified] and the performance investigation stays open.

### Not verified in this record

- Any matched 4.1.1-vs-4.1.2 stress benchmark, chunk-stall root cause or
  release-build timing.
- `assembleRelease`, App Bundle and Play signing; the production SDK key; iOS.
- The `durationMs` clarification carried over from §19.

---

## 21. M1.1b — Quran reference pack fetching and inspection (15 December 2026)

Branch `feature/quran-audio-ai-transcription`, HEAD `0765abb`. **Implemented**;
**Device verified** on the physical Oppo A15s for the fetch/inspection results
below; **Accepted for private R&D** by owner direction in this documentation
sync. The results were reported for the M1.1b run and are not re-observed during
this audit; the Kotlin/TypeScript paths cited were re-read and match. This is
private R&D plumbing for Arabic recitation analysis only — no user-facing screen.

### Scope under test

- **Explicit fetching.** `TajweedEngineModule.kt` adds `fetchReferencePackAsync`,
  which calls `model.reference.fetch()` only on an explicit caller action. It is
  never invoked by prepare, startup or harness mounting. The SDK verifies the
  pack's SHA-256 against its signed configuration and caches it on device; no
  learner audio is used or transmitted.
- **State detection and cache reuse.** The bridge reads `reference.isDownloaded`
  and reports `downloaded` vs `already_downloaded`, plus the SDK duration and
  reference variant names. A pack already on device is reported without a second
  download; a fetch that finishes without a readable cached pack fails with
  `reference_fetch_incomplete`.
- **Native inspection.** `inspectReferenceAyahAsync` now accepts opt-in
  `includeUnits`; counts stay the default and unit ids/word units are added only
  for development verification. Out-of-range ayahs are rejected by the SDK's own
  ayah table (`Quran.check`), not by a guessed count.
- **TypeScript and harness.** `fetchReferencePack` and the extended
  `inspectReferenceAyah` are exported through `modules/tajweed-engine/src/`, and
  the `__DEV__` harness adds a "Quran Reference Pack (explicit download)" card
  with Surah/Ayah inputs, a mapping check and presets 1:1, 1:2, 112:1, 2:255 and
  2:282.
- **Mutual exclusion.** A process-scoped `referenceFetchInProgress` flag is
  surfaced in the status payload. A fetch is refused with `session_open` while a
  microphone session is active, and `startListening` is refused with
  `reference_fetch_in_progress` while a fetch runs. The harness also disables
  Start Mic, Mic (2s Silence), Run Sample Clip and the download button itself
  during a fetch.
- **Scope.** Arabic Quran recitation only. No Tamil voice recognition, Tamil
  transcription or Tamil audio alignment is added.

### Verified Hafs ʿan ʿĀṣim ayah results

| Surah:Ayah | Flattened units | Words | Separators |
|---|---:|---:|---:|
| 1:1 | 24 | 4 | 3 |
| 1:2 | 29 | 4 | 3 |
| 112:1 | 19 | 4 | 3 |
| 2:255 | 319 | 50 | 49 |
| 2:282 | 929 | 128 | 127 |

The word-unit mapping and offsets were verified against the flattened reference:
word offsets are sequential from `0`, each word's `units` slice equals the
flattened record at that offset, and the `words - 1` separator units between words
are the word-bar token `1`, which is not part of any word. The harness reports
`mapping=OK` for these ayahs.

### Invalid input handling

`115:1`, `1:8`, `0:1` and `1:0` were each rejected without an application crash.
`115:1` and `0:1` hit the Kotlin `surah in 1..114` guard, `1:0` hits the
`ayah >= 1` guard, and `1:8` (Surah 1 has 7 ayahs) is rejected by the SDK's own
bounds check as a `TajweedError`. All four surface as typed rejections in the
harness, not as crashes.

### First-download caveat

A genuine first-download result was observed on an earlier M1.1b draft. The final
APK's repeated fetch exercised the **cached** path (the pack was already on the
device). The final APK's network-download path was therefore **not** freshly
tested and is [Not verified] for that build. The cached path, state reporting and
inspection results above are unaffected.

### Not verified in this record

- A fresh network download on the final APK (see the caveat above).
- A real in-flight fetch racing a live microphone session. Mutual exclusion is
  enforced in the bridge and the harness disables the controls, but the two were
  not exercised concurrently on hardware.
- The SDK's own recording-sharing consent flow and any contribution upload. The
  app neither invokes nor exercises it; vendor documentation states the learner
  decides and app code cannot switch it on or off for one app.
- Download failure, integrity-mismatch, storage-exhaustion and interrupted-fetch
  paths at runtime.
- Any non-Hafs reference variant, and any ayah outside the five listed.
- Any alignment or scoring of these reference units against captured audio.

---

## 22. M1.2a — Pure Kotlin CTC/Viterbi aligner and JVM tests (15 December 2026)

Branch `feature/quran-audio-ai-transcription`, HEAD `0765abb`. **Implemented**,
**Verified** by JVM tests and static checks. **Not** connected to SDK data and
**not** Device verified.

### Scope under test

- `modules/tajweed-engine/android/src/main/java/com/tamilquran/tajweedengine/AyahTimingAligner.kt`
  — standalone Kotlin object plus data types and a typed
  `AlignmentOutcome`/`AlignmentErrorCode` result. It imports no Android
  `Context`, React Native, Expo or SDK runtime type; it has no engine lifecycle,
  no audio and no bridge surface.
- `modules/tajweed-engine/android/src/test/java/com/tamilquran/tajweedengine/AyahTimingAlignerTest.kt`
  — 15 JUnit 4 JVM tests (`testImplementation 'junit:junit:4.13.2'`).
- **State construction.** Implements the Quran Lab Engine Step 10 graph
  `[blank, word_0 units…, blank, word_1 units…, blank, …, word_n units…, blank]`,
  starting at frame 0 in either the leading blank or the first acoustic unit.
- **CTC handling.** Token `0` is the CTC blank and token `1` is the word-bar
  separator; word-bar emissions are omitted from the state graph. Acoustic units
  use tokens `2..37`.
- **Dynamic programming.** Log-space `Double` scores, rolling `prev`/`curr` score
  arrays rather than a full score matrix, and compact `ByteArray` backpointers
  (one byte per DP cell).
- **Determinism.** Transition priority is stay > move > jump; a jump is allowed
  only over an intermediate blank. At the final frame the trailing blank wins a
  tie (`lastBlank >= lastUnit`).
- **Output.** Backtracked state path, exclusive unit frame spans
  (`startFrame`, `endFrameExclusive`), token ids, millisecond conversion, and
  per-word aggregation (earliest unit start to latest unit end) with durations
  and unit counts.
- **Validation and guards.** Empty reference/words, non-sequential word indices,
  non-sequential or overlapping offsets, missing word-bar separators, mismatched
  flattened/word units, invalid token ids, malformed matrix dimensions, non-finite
  log-probs, non-positive frame count/duration/cell limit, insufficient frames
  (`frameCount < acousticUnitCount`) and a DP memory guard (default `64,000,000`
  cells and `Int.MAX_VALUE`) all return typed failures.

### Test result

| Check | Result |
|---|---|
| JVM tests (`./gradlew :tajweed-engine:testDebugUnitTest`) | **15 passed** |
| Skipped | 0 |
| Failures | 0 |
| Errors | 0 |
| Kotlin compilation | Passed |
| `npm run verify` | Passed |
| `git diff --check` | Passed |

The 15 tests cover single-word alignment, multi-word alignment with inter-word
blanks, jump-skipping, leading/trailing blank variants, stay and move
transitions, jump legality, deterministic tie-breaking, repeated tokens inside
and across words, insufficient frames, invalid tensor dimensions, invalid
reference mappings, non-finite log-prob semantics, and the large-2:282 case. A
documentation re-run on 15 December 2026 confirmed `tests="15" skipped="0"
failures="0" errors="0"`.

### Large Ayah 2:282 synthetic benchmark

| Measurement | Result |
|---|---:|
| Words | 128 |
| Acoustic units | 802 |
| Flattened units | 929 |
| States | 931 |
| Frames | 2,000 |
| DP cells | 1,862,000 |
| Backpointer memory | 1,862,000 bytes |
| JVM runtime | 66.98 ms |

This is a **desktop JVM synthetic benchmark**, not an Oppo A15s benchmark. The
input is a synthetic 2,000-frame matrix; the reference shape matches Ayah 2:282
but the audio is not real. The implementation-time run reported `66.98 ms`; the
documentation re-run on the same host measured `82.59 ms` (OpenJDK 17, 16 cores),
so single-run wall clock varies and is indicative only. On-device memory,
execution time and thermal behaviour remain unmeasured.

### Boundaries

- A Viterbi path score is internal diagnostic data, not Tajweed correctness.
- Forced alignment against an expected Arabic reference does not prove a learner
  recited the ayah correctly.
- The aligner has not been connected to `TakeSnapshot`'s retained
  `timing_log_probs`, and has not been validated against real recitation timing.
  That integration is M1.2b and is not started.
- Reading (Arabic text and Tamil translation) is unchanged; recognition
  validation and Tajweed feedback remain later tasks.

### Not verified in this record

- On-device execution time, memory and stability on CPH2179.
- Alignment against real captured `timing_log_probs` or any real recitation.
- Accuracy of word boundaries against human-annotated timings.

---

## 23. M1.2b — Real audio snapshot integration, lifecycle hardening and Oppo validation (15 December 2026)

- **Code baseline:** `aa4a0a9` (`feat(android): complete M1.2b audio snapshot alignment`) on `feature/quran-audio-ai-transcription`.
- **Owner status:** Owner accepted for Android-only private R&D (`workflow` §9.2); **M1.3** is next planned milestone and not started.

### Automated checks run at `aa4a0a9` code state

| Check | Result |
|---|---|
| `npm run verify && git diff --check` | Passed (exit `0`; `tsc --noEmit` + `eslint .`) |
| `:tajweed-engine:compileDebugKotlin :tajweed-engine:testDebugUnitTest --rerun-tasks :app:assembleDebug` | Passed (`BUILD SUCCESSFUL`, `256` tasks) |
| JVM unit suite (`modules/tajweed-engine/`) | `25/25` passed (`0` skipped/failed): `AyahTimingAlignerTest` `15/15` (`0.381s`), `TakeLifecycleCoordinatorTest` `4/4` (`0.47s`, incl. 300-iter concurrent stop/`SOURCE_END` race and store invalidation), `TakeSnapshotAlignerTest` `6/6` (`0.025s`) |

### Oppo A15s (`CPH2179`, Android 10 / API 29, `arm64-v8a`) validation (Tests A–E)

| Check | Result | Observed metrics / notes |
|---|---|---|
| **Test A** — Sample clips (`1:1`) | Pass | `Husary_001001` (`SOURCE_END`): `audio=5120ms`, `model=5760ms`, `lastTokEnd=4600ms`, `lastWordEnd=4680ms`, `inAudio=true`, word unit counts `[5,4,7,5]`, `score=-18.70`. `Saood_001001` (`SOURCE_END`): `audio=2721ms`, `model=3520ms`, `lastTokEnd=2640ms`, `lastWordEnd=2720ms`, `inAudio=true`, `[5,4,7,5]`, `score=-28.51`. |
| **Test B** — Live mic manual `Stop` (`takeId=3`, `1:1`) | Pass | `reason=FINISHED`, `settled=21`, retained snapshot `496x38@20ms`; `AudioFlinger` recorded `9,220 ms` (`442,560 frames @ 48 kHz`), `model=9920ms`, `audio=unknown(mic)`, `w0..w3` `1700..9760 ms` (`+540 ms` past `9,220 ms` from `c16_l64` lookahead/padding flush); `AudioRecord` released (`No active record clients`). |
| **Test C** — Invalid ayah (`1:8`) & recovery | Pass | Rejected cleanly (`invalid_argument`), `0` `onEngineError`; valid `1:1` realignment (`takeId=2`) succeeded afterward. |
| **Test D** — Stop vs `SOURCE_END` race (`Saood_001001`) | Pass | `takeId=6` finalized once (`reason=SOURCE_END`, `Take Completed Events: 1`, `Errors: 0`); competing `stopListening()` returned `NO_ACTIVE_SESSION`; snapshot retained and aligned `1:1` (`native=0.66ms`). |
| **Test E1 / E2** — `CANCELLED` & `BACKGROUND` (`takeId=7`, `takeId=8`) | Pass | Each emitted `1` `onTakeCompleted` and `0` `onEngineError`, discarded snapshot (`Snapshot: none`), released `AudioRecord` and did not auto-restart on foreground return. |

### Timing semantics & limitations recorded at acceptance

- **`audioDurationMs` vs `modelDurationMs`:** sample clips report exact `TajweedClip.durationMs` (`audioDurationMs`), whereas live-mic takes report `audioDurationMs: null` (`audio=unknown(mic)`) because SDK 4.1.2 does not publicly expose the captured sample count. `modelDurationMs` is `timing_log_probs` frame count × `20 ms`. `lastTokenMs` is a separate diagnostic metric from `durationMs`, and timestamps are never clamped.
- **`c16_l64` lookahead flush:** `session.finish()` flushes chunk-boundary padding plus ~`640 ms` lookahead context, causing `modelDurationMs` and trailing live-mic Viterbi word bounds (e.g., `9760 ms` vs `9220 ms` `AudioFlinger` capture) to exceed actual recorded speech; diagnostic word timings must not be treated as confirmed actual speech bounds when audio duration is unknown.
- **Scope note:** alignment scores and spans are diagnostic only — not Tajweed correctness scores, automatic Surah/Ayah detection or human-annotated timing ground truth.

---

## 24. Live Recitation Matching, Lifecycle Hardening & Oppo A15s Validation (28 December 2026)

- **Code baseline:** `7fb868c` on `feature/quran-audio-ai-transcription` (commits `8aae007`, `e727e7f`, `7fb868c` on top of `e3387cc`).
- **Status:** Implemented, Verified (local + owner-reported CI), and **Device verified** through `7fb868c` (Release APK) on Oppo A15s `CPH2179`.

### Automated checks at `7fb868c`

| Check | Result |
|---|---|
| `npm run verify && git diff --check` | Passed (exit `0`; `tsc --noEmit` 0 errors, `eslint .` 0 warnings/errors, Jest `15/15` suites, `95/95` tests in `2.628 s`) |
| GitHub Actions CI (`7fb868c`) | Owner-reported passing |
| Release APK build (`arm64-v8a`, `armeabi-v7a`, `--offline`) | `BUILD SUCCESSFUL in 14s`; `58M`, `2026-12-28 10:11:43 +0530`, SHA-256 `5c54a21fd57454aa71fc2f11148fbc81a5f7f1127d0a3134703fbf59f5dcd784` |
| Non-destructive install (`npm run device:install:release`) | `Success` (`install -r`) on Oppo `CPH2179` (`192.168.43.1:5555`) |

*Kotlin unit tests were not re-run for `7fb868c` because commits `8aae007`, `e727e7f` and `7fb868c` changed JS/TS files only.*

### Oppo A15s (`CPH2179`, Android 10 / API 29) live evidence

1. **Debug APK live telemetry (`8aae007`, `oppo_live_tracker_8aae007.log`, 961 lines):**
   - **Imam speaker playback (`77:44 → 77:50`, `takeId=8/9/10`, `54.1–57.3 s`)** showed inconsistent drops across identical repeats: `77:48` dropped consonants/vowels on 2/3 takes, `77:50` dropped 4–6 units on 2/3 takes, and `77:46` dropped units on 2/3 takes.
   - **User direct voice (`77:44 → 77:50`, 3 full runs `36.2–38.1 s` plus partial `77:48→50` and a false start):** `77:44`, `77:47`, `77:49`, and `77:50` were exact on all 3 full runs; `77:48` was exact on 2/3 full runs (plus partial `seg 0`) and missed only one short vowel `u` in `لَهُمُ` on the third. Post-*waqf* openings of `77:45` and `77:46` still dropped 1–9 units on all 3 runs, confirming a real `TajweedFormer 4.1.2` post-*waqf* onset limitation (amplified by speaker-to-mic playback).
   - **Lifecycle defect caught (`session_open` zombie session):** after `takeId=10` emitted `CANCELLED` (`09:19:28`), a new native session stayed active for `206.1 s` (`648` tokens) while `10` consecutive taps threw `code=session_open: "A recognition session is already active."`. `useRecitationSession.ts` had forced `isListening=false` on rejection and latched chunks without syncing `isListening=true`. Fixed in `e727e7f` (`startingRef` guard, `session_open → refreshStatus()`, `lastClosedTakeIdRef`, `activeTakeId` sync).
   - Minor RN dev warning observed once: `VirtualizedList: slow to update` (`dt: 48240` at `09:12:30`).

2. **Release APK shared-opening defect & re-test (`oppo_bug_prev_red.png`, `e727e7f` `oppo_e727e7f_screen.png`, `oppo_e727e7f_latest.jsonl`):**
   - Pre-`e727e7f` Release APK painted `77:29` solid red right when advancing to `77:30` (both start with `ٱنطَلِقُوٓا۟ إِلَىٰ`). Fixed in `e727e7f` by guarding `replayPos` against `offset + 1`, rejecting shared-opening n-grams in Pass A before `max(currentDecodedConsumed, 75%)`, and preserving matched green words when advancing.
   - `e727e7f` Release APK run (`10:01`): Row 99 (`77:28`, `takeId=2`, `ref=26, dec=117`) and Row 100 (`77:47`, `takeId=3`, `ref=26, dec=113`) both recorded **`S=0, O=0`** (trailing insertions are subsequent ayahs); `77:47 → 77:50` showed `30/30 அலகுகள்` and `4/4` completed. Across Rows 91–100, **10/10** had `S=0, O=0`.
   - Residual UI defect spotted on `oppo_e727e7f_screen.png`: `handleAnalyze` still called `decoderHypothesisToMistakeCards` on multi-ayah takes, turning `changedWords: [(2, 0, 0, 30)]` into a bogus `1 பிழை` badge and red `47` medallion. Fixed in `7fb868c` by sharing `isMultiAyahDecoderHypothesis(...)` with the analysis card.

3. **Release APK verification pass (`7fb868c`, `oppo_7fb868c_screen.png`, `oppo_7fb868c_latest.jsonl`, 102 rows):**
   - Row 101 (`77:28`, `takeId=5`, `2080` frames): **`S=0, O=0`**, `I=165` (`ref=26, dec=191`), `changedWords: []`.
   - Row 102 (`77:47`, `takeId=6`, `926` frames): **`S=0, O=0`**, `I=87` (`ref=26, dec=113`), `changedWords: [(2, 0, 0, 30)]`.
   - Visual screen check (`oppo_7fb868c_screen.png`): `77:47 → 77:50` **`4/4` completed** (`30/30 அலகுகள்`), **`47` medallion gold/clean (no red border)**, **zero `பிழை` badge**, multi-ayah notice shown, and `refresh` button active.

### Release logcat note & remaining unverified items

- Release APKs suppress `[TajweedSmoke]` because `TajweedSmokeHarness` is `__DEV__`-only (`AppRoot.tsx`) and `modules/tajweed-engine/android/src/main/` has no `Log.*` calls; `adb logcat` captures crashes/native errors only.
- **Not verified:** visual screenshot capture mid-run on `77:29 → 77:30` (Row 101 recorded `S=0, O=0` across `77:28+`), release-build frame-time benchmark, windowed forced-alignment comparison over `timing_log_probs`, and iOS.
