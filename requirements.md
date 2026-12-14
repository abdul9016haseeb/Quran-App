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
unimplemented and visibly labelled. The Android-only on-device
recitation-verification experiment scoped in §2.3 was removed from
`feature/open-quran-ai-stack-evaluation`, so no recitation AI code ships on this
branch.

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
- Additional databases or persisted state beyond the bundled Quran database and
  the on-device settings store (`user_preferences.db`: theme, font sizes, reading
  mode, reciter)
- Audio downloads/offline caching, bundling of recitation files, background
  playback, and any audio recording or upload implemented by app code
- Location, compass sensors, notifications, and runtime permission requests
- Server/cloud AI, production speech recognition, user-facing Tajweed scoring,
  microphone capture and on-device recitation verification (retired; see §2.3)
- Store submission, signing, CI/CD, EAS configuration
- Localisation beyond Tamil-first copy

Adding any of these requires an owner decision recorded in `DECISIONS.md`.

### 2.3 Recitation verification — retired; replacement stack undecided

On-device, offline Quran recitation verification remains a possible **future**
direction, not an approved implementation. A first Android-only R&D step was
authorised by ADR-018, implemented and partly device-validated; it was then
**removed from `feature/open-quran-ai-stack-evaluation` (code baseline
`0d70cf1`) on 14 December 2026**. The app currently has no recitation AI
implementation and no recitation-verification UI. No microphone permission is
present in the current source configuration or the inspected debug merged
manifest; the release merged manifest has not been verified yet.

- **Removed:** the `ai.quranlab:tajweedformer` Maven SDK, the local Expo module
  (`modules/tajweed-engine/`), its config plugin, the `__DEV__` smoke harness and
  the vendor key in local configuration. Removal verification (autolinking, APK
  native libraries, dex, merged-manifest permissions, `minSdkVersion` 24) is
  recorded in `docs/development/TESTING.md` §20.
- **Historical only:** Stages 1–3 and M0 (SDK 4.1.1 diagnostics and take
  snapshots) were implemented, committed (`e828f79`, `0551ced`, `30670ad`,
  `86ac2a6`) and partly device-validated. Their evidence stays in `TESTING.md`
  §16–§19 and the ADR-018 record stays in `docs/architecture/DECISIONS.md`
  verbatim; the files and commands they cite no longer exist on this branch.
- **Undecided — needs an owner decision in `DECISIONS.md` before any code:**
  replacement ASR technology and vendor; licensing, redistribution and model
  hosting terms; whether `RECORD_AUDIO` is requested and through which flow;
  platform scope (Android-only vs wider); privacy posture, telemetry and any audio
  sharing; model download and on-device cache storage. The removed vendor's terms
  were **not** ruled legally incompatible — the integration was taken out of this
  evaluation branch while those questions remain open.
- **No candidate is chosen:** this section does not commit to Tilawi, MFA or any
  other ASR stack. Acceptance criteria will be written only when a design is
  approved.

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
  recitation (explicit play tap, never downloaded or cached). No recitation AI SDK
  is integrated on this branch, so nothing registers, downloads or caches a model;
  startup, text reading and search stay network-independent.
- **NFR-06 Privacy:** offline reading and search collect no analytics and no
  identifiers and make no network requests. The app requests no microphone
  permission: `RECORD_AUDIO` is absent from the current source configuration and
  from the inspected debug merged manifest, and the release merged manifest has
  not been verified yet. It captures no audio, because the §2.3 recitation SDK has
  been removed. The historical "Quran Lab Option A" posture (anonymous SDK
  telemetry plus SDK-managed opt-in audio sharing) applied only to that removed
  integration and is no longer active. Any replacement recitation work must
  define and get owner approval for its privacy posture, permissions and telemetry
  before implementation, and the app must never add its own audio-upload
  mechanism.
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
    AlQuran.cloud only after an explicit play tap. No recitation AI code is
    present on this branch (§2.3 is retired). The only storage is the approved
    Quran database and the on-device settings store (`user_preferences.db`: theme,
    font sizes, reading mode, reciter); bookmarks and reading position are not
    persisted.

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
8. On-device AI, server AI, or defer? An Android-only on-device experiment was
   implemented and then removed from `feature/open-quran-ai-stack-evaluation`
   (§2.3); replacement technology, licensing, platform scope and release criteria
   remain open (`P-10`).
9. Final app name and identifiers; the launcher/adaptive icon artwork is now the
   branded green/gold emblem (committed `03b7c80`, documented `7b2d018`; owner
   accepted).
10. Who reviews Quran/translation accuracy before release?
