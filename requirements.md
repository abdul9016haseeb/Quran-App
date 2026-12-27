# Requirements — Tamil Quran App

**Version:** 0.1 (UI foundation + offline Quran milestone)
**Last updated:** 14 December 2026
**Status of this document:** working specification derived from the owner's brief
and the supplied mockups. Where the owner has not decided something, it is listed
as an open question rather than assumed.

Related documents:
- `docs/architecture/DECISIONS.md` — what is approved
- `docs/architecture/TECHNOLOGY_EVALUATION.md` — evidence and alternatives
- `docs/development/SCREEN_SPEC.md` — screen-by-screen behaviour
- `PROJECT_STATE.md` — current implementation truth

---

## 1. Product intent

Build a Tamil-first Quran app that feels calm, premium and trustworthy: readable
Tamil, beautiful Arabic, correct prayer information, and (later) recitation and
recitation feedback. The current milestone delivers the interface **plus verified
offline Quran reading and search** from a bundled database (Tanzil Uthmani +
QuranEnc `tamil_omar`), and **online per-verse recitation** streamed from
AlQuran.cloud. Prayer times, Qibla and user-facing recitation feedback remain
unimplemented and visibly labelled; an Android-only on-device
recitation-verification experiment is in progress and is scoped in §2.3.

### 1.1 Audience

- Tamil-speaking Muslims reading Quran with Tamil meaning.
- Users who expect a familiar, reverent visual language similar to existing Tamil
  Quran apps (deep green, white, gold).
- Future users who want recitation playback and pronunciation feedback.

### 1.2 Design identity

- Primary: deep Islamic green `#0B5D3B` with white surfaces and gold accents.
- Clean, generous spacing, rounded cards, strong Tamil hierarchy.
- Light and dark foundations; system theme respected by default.
- Arabic set in Amiri, Tamil UI in Noto Sans Tamil, Tamil display in Noto Serif
  Tamil.
- Must not look like a generic Material template.

---

## 2. Scope of this milestone

### 2.1 In scope

| Area | Requirement |
|---|---|
| Framework | React Native + TypeScript, Expo SDK 58 |
| Screens | Home, Quran index, Reader, Search, Bookmarks, Prayer Times, Qibla, Reciter picker, Settings, Appearance, About |
| Navigation | Typed React Navigation stack + four bottom tabs |
| Theming | Token-based light/dark/system theme |
| Typography | Bundled Tamil + Arabic fonts; adjustable reader font sizes |
| Reading UI | Reading modes (both / Arabic / Tamil), per-ayah actions, streaming per-verse recitation dock |
| Offline data | Bundled SQLite database: 114 surahs, 6,236 ayahs, Arabic + Tamil, FTS5 search |
| Recitation | Ayah-level streaming from AlQuran.cloud for seven verified reciters; online only, nothing downloaded |
| Prayer UI | Today view, tomorrow preview, monthly table, location header, calculation note |
| Qibla UI | Static compass, sample bearing, explicit sensor caveat |
| State | Theme, font sizes, reading mode and reciter persisted on device; bookmarks in memory |
| Documentation | Architecture, decisions, workflow, prompts, state tracking |
| Quality | Typecheck, lint, doctor, Android bundle, emulator run |

### 2.2 Explicitly out of scope

- Backend, API, cloud, auth, sync
- Additional databases or persisted state beyond the bundled Quran database, the
  on-device settings store (`user_preferences.db`: theme, font sizes, reading
  mode, reciter) and the recitation model cache described in §2.3
- Audio downloads/offline caching, bundling of recitation files, background
  playback, and any audio recording or upload implemented by app code
- Location, compass sensors, notifications, and runtime permission requests
  outside the §2.3 `__DEV__` harness
- Server/cloud AI, production speech recognition, user-facing Tajweed scoring
  and microphone capture on iOS; only the narrow Android-only on-device R&D
  carve-out in §2.3 is approved
- Store submission, signing, CI/CD, EAS configuration
- Localisation beyond Tamil-first copy

Adding any of these requires an owner decision recorded in `DECISIONS.md`.

### 2.3 Approved Android-only recitation-verification R&D (partial)

The owner authorised a first Android-only step towards on-device recitation
verification and committed its infrastructure in `e828f79`. The carve-out is
deliberately narrow:

- **In place:** a local Expo Module (`modules/tajweed-engine/`) wrapping the
  third-party `ai.quranlab:tajweedformer:4.1.2` Maven SDK behind a typed
  TypeScript facade, an Expo config plugin (`plugins/withTajweedFormer.js`), and
  a `__DEV__`-only smoke harness that exercises both the SDK's built-in sample
  clips and live microphone listening through `model.listen()`. The committed M0
  step adds read-only reference, model and calibration diagnostics plus a
  bounded, single-slot copy of the whole-take heads retained after
  `stopListening()` (`TakeSnapshot.kt`). M1.1b adds explicit, user-triggered
  Quran reference-pack acquisition, cached-reference reuse and per-ayah unit
  inspection. M1.2a adds `AyahTimingAligner` (pure-Kotlin CTC/Viterbi
  aligner), and M1.2b (`aa4a0a9`) connects retained `timing_log_probs`
  snapshots from finished takes plus cached Quran reference units to the
  aligner inside `TajweedSmokeHarness` via `TakeLifecycleCoordinator` and
  `TakeSnapshotAligner` for explicit single-ayah diagnostic inspection. Nothing
  starts on launch; model download, reference-pack download, microphone capture
  and audio recording happen only after an explicit developer tap.
- **Not in place:** any production/user-facing recitation screen or microphone
  capture, automatic Surah/Ayah detection, a calibrated recitation-decision
  engine, Tajweed scoring or correctness feedback, any claim of recitation
  accuracy or confirmed live-mic speech boundaries (SDK 4.1.2 does not expose
  mic sample count and `c16_l64` `session.finish()` flushes chunk-boundary
  padding and lookahead frames past recorded speech), a production SDK key, Play
  signing-certificate registration, and iOS (the module is Android-only).
- **Constraints:** Android 8.0 (API 26) is the minimum supported Android version
  because of the SDK. The SDK registers with its service over the network on
  first use and downloads/caches its model on device; the reference pack is a
  separate explicit download. Those caches are the only new persisted storage.
  Voice analysis is limited to **Arabic Quran recitation**: there is no Tamil
  voice recognition, Tamil speech transcription or Tamil audio alignment. The
  SDK's manifest contributes a `RECORD_AUDIO` permission, which only the
  `__DEV__` harness exercises through the standard Android runtime prompt — no
  shipping screen requests a permission or captures audio. Offline reading and
  search must stay unaffected (NFR-05). Privacy posture is defined in NFR-06:
  the vendor's anonymous daily telemetry is accepted and cannot be switched off
  per app, and the SDK also carries a learner-consented recording-sharing
  capability that this app neither exposes nor invokes. The app itself performs
  no learner-audio upload, no cloud-based learner-audio processing and has no
  recording-contribution feature, and the reference-pack fetch transmits no
  learner audio.
- **Status:** not a completed requirement; acceptance criteria will be written
  when the feature is designed. Stage 1–2 are committed in `e828f79`; Stage 3 and
  its cancellation-classification fix are committed in `0551ced`/`30670ad`; M0
  (SDK 4.1.1 diagnostics and take snapshots) is committed in `86ac2a6` and
  device-validated on a physical Oppo A15s. M1.1a (SDK 4.1.2), M1.1b (reference
  fetching and inspection) and M1.2a (pure-Kotlin aligner with 15 JVM tests) are
  committed in `0765abb`; M1.2b (snapshot alignment integration, lifecycle
  hardening and Oppo CPH2179 Tests A–E validation) is committed in `aa4a0a9`
  and owner accepted for private R&D. M1.3a Stage 1 (generic pure-Kotlin CTC
  hypothesis scorer and family-threshold classifier, with no harness, SDK or
  Quran-reference integration) is committed in `568f809` and accepted on
  16 December 2026; it establishes no recitation detection accuracy and was not
  device verified. The M1.3a detection experiment and Stage 2 harness
  integration, and M2 (calibrated decision engine), are not started. Device
  evidence, the separate
  Waydroid (LineageOS 20 / Android 13 / x86_64, SDK 4.1.0) regression run and
  the milestone limitations are recorded in `docs/development/TESTING.md`
  §16–§23 and summarised in `PROJECT_STATE.md` §3–§4. The Waydroid run is an
  emulated Android 13 runtime check and is not
  evidence of physical-device, ARM, thermal or release-build readiness.

---

## 3. Functional requirements

Numbering is stable; use these IDs in tasks and reviews.

### 3.1 App shell

- **FR-01** The app launches into one continuous branded launch state — green
  `#0B5D3B` background, gold-ring emblem and spinner — that stays visible until
  Home has completed layout; a startup failure replaces it with a Tamil error and
  retry action.
- **FR-02** After fonts and the bundled database are ready, it opens the main tabs
  with Home selected.
- **FR-03** Four tabs exist: முகப்பு (Home), குர்ஆன் (Quran), தொழுகை (Prayer),
  அமைப்புகள் (Settings).
- **FR-04** Tab icons and labels reflect the active tab.
- **FR-05** Stack screens (Reader, Qibla, Bookmarks, Search, Appearance, Reciter
  Picker, About) push over the tabs and can be dismissed back.
- **FR-06** Android back behaviour follows the navigator; no custom interception.
- **FR-07** Android launcher, adaptive and monochrome icons and the web favicon
  use the branded green/gold emblem; Expo default artwork is not shipped.

### 3.2 Home

- **FR-10** Shows a green hero with greeting, app identity and a continue-reading
  card for a sample surah.
- **FR-11** Shows a next-prayer card with countdown-style information and a link
  to Prayer Times.
- **FR-12** Quick actions open Search, Qibla and Bookmarks.
- **FR-13** A surah shortcut list opens the Reader with the correct `surahId`.
- **FR-14** Secondary rows open Appearance, Reciter Picker, Prayer Times and
  About.
- **FR-15** Mock/sample status is disclosed where data could be mistaken for
  live content.

### 3.3 Quran index

- **FR-20** Lists all 114 surahs with number, Tamil name, Arabic name,
  transliteration, meaning, ayah count and revelation place.
- **FR-21** A search field filters the list locally by name/number.
- **FR-22** Tapping a surah opens the Reader.
- **FR-23** An inline note states that all 114 surahs are readable offline with
  their Arabic and Tamil sources.
- **FR-24** Juz/Page segmented views show an explanatory empty state rather than
  fabricated navigation until they are implemented.

### 3.4 Reader

- **FR-30** Header shows surah number, Tamil name, ayah count and revelation
  place.
- **FR-31** Each ayah displays Arabic and/or Tamil according to reading mode.
- **FR-32** If the database cannot be read, fallback ayahs render a visible
  sample badge and non-scriptural copy; the disclosure must not be dismissible
  into a misleading state.
- **FR-33** Per-ayah actions include bookmark toggle and a share/copy affordance
  whose behaviour matches what it actually does.
- **FR-34** A bottom audio dock plays the active verse from the selected
  reciter's verified AlQuran.cloud edition, shows real position/duration and
  previous/next controls, and reports stream failures instead of simulating
  playback.
- **FR-35** All ayahs of the selected surah render from the bundled database.
- **FR-36** Opening the reader with an unknown surah id fails gracefully.
- **FR-37** While a verse is playing, the reader aligns the beginning of that
  verse to the top of the reading area below the header when playback starts,
  resumes, or advances to another verse. Manual scrolling remains available
  between verse transitions; pausing playback leaves scrolling unrestricted.
- **FR-38** The audio dock provides a Repeat One switch for the active verse.
  While it is on, that verse repeats after each completion until the switch is
  turned off. Turning it off mid-verse lets that verse finish and then continues
  with the next verse; with Repeat One off, the last verse of a surah stops at
  the end rather than wrapping to the first.

### 3.5 Search

- **FR-40** Search accepts surah metadata (Tamil name, transliteration, Arabic
  name, meaning, number) and ayah text in Tamil and Arabic. Arabic ayah text
  matches whether the query is vocalised or unvocalised: matching ignores
  Quranic diacritics and Arabic formatting marks, and treats relevant Alef,
  Ya/Alef Maqsura and Teh Marbuta spellings as equivalent. Uthmani spellings
  using superscript Alef (U+0670) also match the equivalent Imla'i form typed
  with a plain Alef. Matching is search-only: displayed Arabic and Tamil text
  are never altered. Tamil ayah text matches the stored translation, which
  remains unmodified.
- **FR-41** Surah and ayah results are grouped or labelled clearly and open the
  Reader.
- **FR-42** Ayah search runs locally against the bundled FTS5 index; it must not
  imply network or cloud search.
- **FR-43** Empty and no-result states are distinct.

### 3.6 Bookmarks

- **FR-50** Lists bookmarks from the in-memory provider with surah name, ayah
  number, note and added label.
- **FR-51** Tapping a bookmark opens the Reader.
- **FR-52** Removing a bookmark updates the list immediately.
- **FR-53** Empty state explains that bookmarks are session-only.

### 3.7 Prayer Times (separate screen)

- **FR-60** Prayer Times is its own tab and is not merged with Qibla.
- **FR-61** Shows location, date, timezone and the five prayers for "today".
- **FR-62** Indicates the next prayer and a countdown/progress treatment.
- **FR-63** Provides a tomorrow preview and a monthly table.
- **FR-64** States that timings are illustrative and that calculation method and
  location integration are pending.
- **FR-65** Notification settings appear only as disabled/placeholder controls.

### 3.8 Qibla (separate screen)

- **FR-70** Dedicated screen reachable from Home and from stack navigation.
- **FR-71** Draws a compass with a needle at a sample bearing.
- **FR-72** Shows the numeric bearing and device-orientation caveat.
- **FR-73** Explains that live sensors and location permission are not connected.
- **FR-74** Does not request permissions.

### 3.9 Reciter picker

- **FR-80** Lists reciters with name and style.
- **FR-81** Selecting a reciter updates the preference, which is saved on the
  device and restored on the next launch, and the edition used by the reader's
  verse play buttons.
- **FR-82** Reciters without a verified ayah-level edition (currently Saad
  Al-Ghamdi) are visibly disabled and cannot be selected.

### 3.10 Settings

- **FR-90** Appearance row opens the Appearance screen.
- **FR-91** Reciter row opens the picker.
- **FR-92** Language, notifications, about and reset rows behave honestly:
  either navigate, change the stored preference, or explain that they are
  pending.
- **FR-93** Reset restores theme, font sizes, reading mode, reciter and initial
  bookmarks, and clears the saved settings so the next launch starts from the
  documented defaults.
- **FR-94** No row claims persistence or sync that does not exist: theme, font
  sizes, reading mode and reciter are saved on the device, while bookmarks and
  reading position remain session-only.

### 3.11 Appearance

- **FR-100** Theme selector: system / light / dark, applied immediately.
- **FR-101** Arabic font size slider within 22–46.
- **FR-102** Tamil font size slider within 13–26.
- **FR-103** Reading mode selector: both / Arabic only / Tamil only.
- **FR-104** A live preview reflects all four settings.
- **FR-105** Theme, font sizes and reading mode survive an app restart
  (documented in the UI).

### 3.12 About

- **FR-110** States the current milestone and what is not implemented.
- **FR-111** States the MIT licence and links the public repository URL.
- **FR-112** Distinguishes app code (MIT), fonts (SIL OFL), Quran text (Tanzil
  CC BY 3.0), translation (QuranEnc terms) and streamed recitation (AlQuran.cloud,
  not bundled).
- **FR-113** Provides no invented credits, publisher names or permissions.

---

## 4. Non-functional requirements

- **NFR-01 Accessibility:** readable contrast in both themes; accessible
  labels/roles on interactive elements; support dynamic type where practical;
  no text embedded in images.
- **NFR-02 Performance:** 60 fps scrolling on mid-range Android for the reader
  and lists. The static 114-surah index avoids a cold `FlatList` mount, playback
  progress ticks are isolated to the audio dock, and preferences or audio
  updates must not re-render the reader list unnecessarily.
- **NFR-03 Responsiveness:** works from 320 dp width to tablet widths; safe-area
  insets respected on all edges.
- **NFR-04 Typography:** Tamil glyphs must not clip; line heights accommodate
  ascenders/descenders; Arabic must render right-to-left correctly.
- **NFR-05 Offline reading/search:** reading and search make no network requests
  and work without connectivity. Network access is limited to per-verse
  recitation (explicit play tap, never downloaded or cached) and, inside the
  §2.3 R&D carve-out only, first-use SDK registration plus an explicit "Prepare
  Model" download and an explicit Quran reference-pack download that cache the
  SDK model and reference on device. None of this happens at launch, so startup
  and text reading stay network-independent; the recitation engine cannot be set
  up for the first time without connectivity, but inference itself runs locally
  on device once the model is prepared.
- **NFR-06 Privacy:** offline reading and search collect no analytics and no
  identifiers and make no network requests. The §2.3 recitation SDK adds a
  `RECORD_AUDIO` manifest permission, a first-use network registration and
  on-device model and reference caches. Under the owner-selected "Quran Lab
  Option A", the vendor's anonymous SDK telemetry is accepted: SDK 4.x sends
  daily anonymous usage sums and histograms (never audio, text, names or device
  identifiers), and vendor documentation states it is always on with no per-app
  off switch. The SDK also carries a learner-consented recording-sharing
  capability; per vendor documentation the learner decides, app code cannot turn
  it on or off for one app, and developers never receive the recordings. This app
  does not expose or invoke that capability: it ships no recording-contribution
  screen, never calls the SDK's `sharing.ask()`, `sharing.setOn()` or
  `sharing.feed()`, performs no learner-audio upload of its own, sends no learner
  audio with the reference-pack fetch, and does no cloud-based learner-audio
  processing. App
  code must never force sharing on, pre-select a consent answer, or add its own
  audio-upload mechanism. Only the `__DEV__` harness (§2.3 / SCREEN_SPEC §14)
  requests the `RECORD_AUDIO` runtime permission and captures audio, and only
  after explicit taps; no production/shipping UI does either.
- **NFR-07 Maintainability:** feature-first structure, typed routes, tokens, no
  dead code, no `any`.
- **NFR-08 Honesty:** every unimplemented capability is labelled in the UI, not
  only in documentation.
- **NFR-09 Reversibility:** no choice in this milestone may make content,
  backend or AI integration expensive to add later.
- **NFR-10 Build health:** `npm run typecheck`, `npm run lint`, `npx expo-doctor`
  and `npx expo export --platform android` pass.

---

## 5. Content and legal constraints

- **CR-01** Never generate or paraphrase Quranic verses or translations.
- **CR-02** Fallback Arabic/Tamil (used only when the database cannot be read)
  must be clearly non-scriptural and marked.
- **CR-03** Surah metadata is complete for 114 surahs and must stay sourced;
  corrections require a cited reference and a database validation pass.
- **CR-04** TNTJ Tamil translation is all rights reserved until written
  permission is on file.
- **CR-05** Recitation audio is streamed per verse from AlQuran.cloud and is
  never bundled, downloaded or cached. Its personal/educational terms are
  documented in ADR-017; commercial distribution stays blocked until rights are
  confirmed (`P-03`/`P-12`).
- **CR-06** Prayer times must not be presented as authoritative until a method
  and location strategy are approved.
- **CR-07** The app code is MIT-licensed by owner decision (19 Nov 2026). Do not
  change the licence, copyright line, or third-party terms without instruction.
- **CR-08** Attribution requirements of any future source must be visible in
  About and in the content manifest.

---

## 6. Acceptance criteria for this milestone

The milestone is complete when all of the following are true:

1. All screens in §2.1 exist, are reachable, and match the green/white direction.
2. Light, dark and system themes all render correctly.
3. Tamil and Arabic text render with bundled fonts at small and large sizes.
4. Mock content (prayer, Qibla) is visibly labelled, streamed recitation names
   its provider, and any DB fallback is plainly marked as non-Quranic.
5. Prayer Times and Qibla are separate screens.
6. Typecheck and lint pass with zero warnings.
7. `npx expo-doctor` passes.
8. An Android build launches and every screen can be visited without a crash.
9. `PROJECT_STATE.md`, `CHANGELOG.md` and this document reflect reality.
10. No backend, sensor or server-AI code has been added, and no audio is
    downloaded, cached or bundled; recitation streams per verse from
    AlQuran.cloud only after an explicit play tap. The only AI code is the
    approved Android-only on-device R&D carve-out in §2.3, which ships no
    user-facing feature. The only storage is the approved Quran database, the
    on-device settings store (`user_preferences.db`: theme, font sizes, reading
    mode, reciter) and the §2.3 model cache; bookmarks and reading position are
    not persisted.

---

## 7. Open questions for the owner

These mirror `DECISIONS.md` pending items and must be answered before the next
milestone:

1. ~~Which Arabic text edition/source?~~ Resolved: Tanzil Uthmani, CC BY 3.0
   (ADR-012). Confirm the exact attribution line for store release.
2. ~~Which Tamil translation?~~ Resolved: QuranEnc `tamil_omar` (ADR-013).
   Confirm QuranEnc's redistribution terms for a store build.
3. Is the app commercial or non-commercial?
4. Android only, or Android + iOS?
5. Is cross-device sync wanted, and are accounts acceptable?
6. Which prayer calculation method and Asr madhab?
7. Is offline audio required, streamed audio acceptable, or neither yet?
8. On-device AI, server AI, or defer? Android on-device infrastructure has begun
   under §2.3 as an authorised experiment; the production model, feedback scope
   and release criteria are still open (`P-10`).
9. Final app name and identifiers; the launcher/adaptive icon artwork is now the
   branded green/gold emblem (uncommitted, owner accepted).
10. Who reviews Quran/translation accuracy before release?
