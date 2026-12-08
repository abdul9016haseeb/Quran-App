# Testing and QA — Tamil Quran App

**Last updated:** 8 December 2026
**Applies to:** Phase 0 UI + Phase 1 offline Quran content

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
