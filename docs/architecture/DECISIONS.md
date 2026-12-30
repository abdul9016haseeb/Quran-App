# Architecture Decision Record — Tamil Quran App

**Last updated:** 14 December 2026
**Format:** lightweight ADR. Each decision records status, whether the owner has
approved it, the context, the choice, and what would reverse it.

> **Approval legend**
> - **user-approved: yes** — the owner explicitly asked for this.
> - **user-approved: partial** — the owner asked for the area; the specific
>   implementation was chosen by the agent and is reversible.
> - **user-approved: no** — agent recommendation only. Not binding. Must be
>   confirmed before it becomes expensive to reverse.
>
> Nothing in this file is a licence grant, a content permission, or a statement
> of legal rights.

---

## ADR-001 — Use Expo (SDK 58) with development builds kept open

- **Status:** Accepted for the UI phase
- **user-approved:** partial (React Native + TypeScript requested; Expo was
  evaluated as instructed)
- **Date:** 18 Nov 2026

**Context.** The brief requires React Native + TypeScript and asks for Expo to be
evaluated before committing. Future phases may need audio, sensors, background
playback, notifications and on-device AI, none of which are safe assumptions for
Expo Go.

**Decision.** Build on Expo SDK 58.0.26 / React Native 0.88.1 / React 19.3.0
using continuous native generation. Do not rely on Expo Go beyond the UI phase;
use `npx expo run:android` / EAS development builds when native modules arrive.

**Consequences.** Fastest safe UI iteration; SDK upgrades are coordinated by
Expo; `android/`/`ios/` remain generated and git-ignored. Exit path to bare React
Native stays open because prebuild is unpinned.

**Revisit if** a required audio/AI module cannot be packaged in a development
build. See `TECHNOLOGY_EVALUATION.md` §4.

---

## ADR-002 — React Navigation v7 instead of Expo Router

- **Status:** Accepted
- **user-approved:** no (agent decision, fully reversible while the app is small)
- **Date:** 18 Nov 2026

**Context.** Expo's template recommends Expo Router (file-based). The app has a
small, explicit screen graph: four tabs plus modal-style stack screens. The brief
asks for a clear, agent-friendly architecture and warns against unnecessary
complexity.

**Decision.** Use `@react-navigation/native` + `native-stack` + `bottom-tabs`,
with route params typed in `src/navigation/types.ts`.

**Consequences.** Navigation is explicit and greppable; no file-routing
conventions to learn; deep linking requires manual configuration later. `src/app/`
is an application folder, **not** a routes folder — do not add Expo Router files.

**Revisit if** deep linking, web URLs, or typed search params become a priority.
Migration is mechanical but touches every screen.

---

## ADR-003 — Strict TypeScript with no escape hatches

- **Status:** Accepted
- **user-approved:** partial (TypeScript requested)
- **Date:** 18 Nov 2026

**Decision.** `strict` via Expo's base tsconfig. No `any`, no suppression
comments for convenience, no non-null assertions to silence errors. Domain types
live in `src/types/content.ts` and are designed to survive the move from mock
data to a real repository.

**Consequences.** Slightly more boilerplate at boundaries; safer refactors and
better agent reliability.

---

## ADR-004 — Token-driven theme with light/dark support

- **Status:** Accepted
- **user-approved:** partial (green/white identity and dark foundation requested)
- **Date:** 18 Nov 2026

**Context.** The mockups use a strong deep-green header, white cards and warm
gold accents. Screens must stay consistent and support dark mode.

**Decision.** All visual constants live in `src/theme/tokens.ts`
(`lightColors`/`darkColors`, spacing, radii, type scale, shadows). Screens read
them through `useAppTheme()`. Theme preference is `system | light | dark`, held
by `PreferencesProvider`.

**Consequences.** No raw hex values in feature code. Adding a colour means adding
it to both palettes. Dark mode is a foundation, not a finished design; it still
needs visual QA.

---

## ADR-005 — Typography: Noto Sans Tamil, Noto Serif Tamil, Amiri

- **Status:** Accepted
- **user-approved:** partial (excellent Tamil/Arabic typography requested)
- **Date:** 18 Nov 2026

**Decision.** Bundle Google Fonts through `@expo-google-fonts/*` and `expo-font`:
Noto Sans Tamil for UI, Noto Serif Tamil for display/headings, Amiri for Arabic.
Fonts are loaded in `AppRoot` before the navigator mounts.

**Consequences.** Consistent rendering across Android/iOS, no system-font
fallback for Tamil. Adds app size; font subsetting is a future optimisation.

**Note.** Font licences (SIL Open Font License) belong to the font projects; this
does not license the app itself or its content.

---

## ADR-006 — Mock content only, explicitly and visibly labelled

- **Status:** Superseded by ADR-012, ADR-013 and ADR-014 (19 Nov 2026); kept for
  history. Placeholder copy now exists only as a database-read fallback.
- **user-approved:** yes (brief: never fabricate Quranic verses/translations)
- **Date:** 18 Nov 2026

**Context.** The UI needs realistic text to design reading rhythm, but presenting
invented Arabic/Tamil as scripture would be unacceptable.

**Decision.** `src/data/mock/sampleAyahs.ts` contains deliberately **non-Quranic**
sample Arabic and Tamil copy. Every ayah has `isPlaceholder: true` and every
reader screen shows the `SampleBadge` and the `SAMPLE_DATA_LONG` disclosure.
Surah metadata is factual and limited to the first 12 surahs, with a visible note
that the verified 114-surah dataset is pending.

**Consequences.** Screens look complete but honestly read as prototypes. The
placeholder badge must not be removed to make a screenshot look better.

**Revisit only** when a verified Arabic edition and a licensed Tamil translation
are recorded as approved decisions. See pending decisions P-01 and P-02.

---

## ADR-007 — Preferences and bookmarks live in memory only

- **Status:** Superseded in part by ADR-015 (theme preference only)
- **user-approved:** partial (UI-first, no database)
- **Date:** 18 Nov 2026

**Decision.** `PreferencesProvider` holds theme, font sizes, reading mode,
reciter selection and bookmarks in React state. Nothing is persisted. Restarting
the app resets everything.

**Consequences.** Zero storage dependencies and no migration burden. The provider
API is intentionally shaped so a storage adapter can be added behind it later
without changing screens.

**Revisit when** the owner approves a persistence scope (P-08).

---

## ADR-008 — No backend, database, auth, audio engine, sensors or AI in this phase

- **Status:** Superseded in part by ADR-014 (bundled read-only database). No
  backend, auth, audio, sensors or AI were added.
- **user-approved:** yes (brief: UI-first; no backend/database/auth/audio/AI)
- **Date:** 18 Nov 2026

**Decision.** The app makes no network calls and requests no permissions. Mock
data supplies every screen. The Qibla compass is a static drawing with a sample
bearing; prayer times are illustrative strings; the audio dock is non-functional
by design.

**Consequences.** The prototype is fully offline and private. Every one of these
areas is an explicit pending decision below.

**Partially superseded.** The "no audio engine / non-functional audio dock"
clause is superseded by ADR-017 (2 Dec 2026), which adds online per-verse
recitation. The "no on-device AI" clause is limited — for the Android-only
recitation-verification R&D carve-out only — by ADR-018 (14 Dec 2026). No
backend, auth, sensor, notification or user-facing AI scope is reopened by
either change.

---

## ADR-009 — Preserve mockups; original TNTJ-style design is primary

- **Status:** Accepted
- **user-approved:** yes (preserve reference folders; original mockups primary)
- **Date:** 18 Nov 2026

**Decision.** Source mockups were copied — not moved or edited — into
`mockup/original/`, `mockup/stitch_redesign/` and `mockup/legacy_reference/`.
Source documents were copied into `docs/architecture/sources/`.

The green/white `mockup/original/` screens drive layout and information
architecture. The cream/gold Stitch direction informs secondary details only.

**Consequences.** Design provenance is auditable. Do not "clean up" these
folders. If a mockup is annotated, write a new file beside it.

---

## ADR-010 — Feature-first source layout

- **Status:** Accepted
- **user-approved:** no (agent decision)
- **Date:** 18 Nov 2026

**Decision.**

```text
src/app/            root composition + providers
src/components/ui/  shared primitives
src/features/<f>/   screens + feature components
src/data/mock/      labelled mock repositories
src/navigation/     typed route contracts
src/theme/          tokens
src/types/          shared domain types
```

**Consequences.** Clear ownership per screen area; imports stay shallow; a future
data layer can replace `src/data/mock` without touching feature folders.

---

## ADR-011 — Placeholder app identifiers, no repository or licence claim

- **Status:** Superseded by ADR-016 (MIT licence and public repository)
- **user-approved:** no
- **Date:** 18 Nov 2026

**Decision.** `app.json` uses `com.tamilquran.app` for Android and iOS, slug
`tamil-quran`, scheme `tamilquran`. `src/constants/app.ts` sets
`REPOSITORY_URL = null` and states the licence is undecided.

**Consequences.** Identifiers are easy to change now and expensive after store
submission. No `LICENSE` file exists. Do not publish or claim open source.

---

## ADR-012 — Offline Arabic Quran text: Tanzil Project (Uthmani)

- **Status:** Accepted
- **user-approved:** yes (owner confirmed Tanzil Uthmani text)
- **Date:** 18 Nov 2026

**Decision.** Use Tanzil Project Uthmani Quran text (Version 1.1) covering all 114
Surahs and 6,236 Ayahs. Retain exact Uthmani diacritics and Harakat. License:
Creative Commons Attribution 3.0. Attribution documented in constants and UI.

---

## ADR-013 — Offline Tamil translation: Shaykh Omar Sharif ibn Abdussalam (QuranEnc)

- **Status:** Accepted
- **user-approved:** yes (owner confirmed QuranEnc `tamil_omar`)
- **Date:** 18 Nov 2026

**Decision.** Use the complete 114-Surah (6,236 Ayah) Tamil translation by
Shaykh Omar Sharif ibn Abdussalam sourced from QuranEnc.com. TNTJ / PJ translation
is explicitly excluded. Attribution documented in constants and UI.

---

## ADR-014 — Bundled SQLite database with FTS5 search via expo-sqlite

- **Status:** Accepted
- **user-approved:** partial (owner requested complete offline reading)
- **Date:** 18 Nov 2026

**Decision.** Bundle a 13.5 MB SQLite database at `assets/quran.db` loaded via
`expo-sqlite` and `metro.config.js`. Contains `surahs`, `ayahs`, and `ayahs_search`
(FTS5) for instant offline reading and full-text search with zero network calls.

---

## ADR-015 — Persist only the theme preference, in SQLite

- **Status:** Accepted
- **user-approved:** partial (theme persistence was requested; the storage choice
  is reversible)
- **Date:** 19 Nov 2026

**Decision.** `user_preferences.db` stores a single `theme_preference` row
through `src/services/storage/preferencesStorage.ts`. Font sizes, reading mode,
reciter selection, bookmarks and reading position remain React state.

**Consequences.** The theme survives a restart with no flash. Everything else
resets, and the UI says so. Do not add further keys without resolving P-08.

---

## ADR-016 — MIT licence and public repository

- **Status:** Accepted
- **user-approved:** yes (owner confirmed MIT as authoritative, 19 Nov 2026)
- **Date:** 19 Nov 2026

**Decision.** App source code is licensed **MIT**, copyright (c) 2026 Abdul
Haseeb, at `https://github.com/abdul9016haseeb/Quran-App`. The `LICENSE` file
lives on `develop`/`main`.

**Consequences.** Supersedes ADR-011. Documentation, README and About must state
MIT and may link the repository. The licence covers code only: Tanzil Arabic
(CC BY 3.0), the QuranEnc `tamil_omar` translation, fonts (SIL OFL) and any
future audio keep their own terms.

---

## ADR-017 — Per-ayah recitation streamed from AlQuran.cloud

- **Status:** Accepted (personal use); commercial release still gated by P-12
- **user-approved:** yes (owner asked for "every verse to have audio of the imam", 2 Dec 2026)
- **Date:** 2 Dec 2026

**Decision.** Every verse plays **ayah-level** recitation streamed directly from
the AlQuran.cloud CDN (`https://cdn.islamic.network/quran/audio/{bitrate}/{edition}/{globalAyah}.mp3`)
through `expo-audio`. Nothing is bundled, downloaded or cached to disk, so the
6,236-file, 1.9–3.1 GiB size problem does not arise. The global ayah index
(1–6236) is derived at runtime from `src/data/canonicalSurahs.ts`, the same
canonical table the reader uses, so there is no second ayah-count list to drift.

Reciter → edition map (bitrates verified with ranged `206` responses):

| Reciter | Edition | Bitrate |
|---|---|---|
| Mishary Rashid Alafasy (default) | `ar.alafasy` | 128 |
| Abdul Basit Abdus Samad | `ar.abdulbasitmurattal` | 192 |
| Abdul Rahman Al-Sudais | `ar.abdurrahmaansudais` | 192 |
| Maher Al-Muaiqly | `ar.mahermuaiqly` | 128 |
| Saud Al-Shuraim | `ar.saoodshuraym` | 64 |
| Mahmoud Khalil Al-Husary | `ar.husary` | 128 |
| Muhammad Siddiq Al-Minshawi | `ar.minshawi` | 128 |

**Consequences.**

- `audioSource.ts` is the single allow-list. Reciters absent from it (currently
  Saad Al-Ghamdi, no verified ayah-level edition) are disabled in the picker and
  their play controls are inert — never silently substituted with another
  reciter's voice.
- Playback is **foreground only**: the `expo-audio` config plugin is
  configured with `recordAudioAndroid: false`, `microphonePermission: false`
  and `enableBackgroundPlayback: false`, so the build requests no microphone
  permission and registers no media foreground service.
- Requires network at play time; no offline recitation. Offline text and search
  remain unaffected.
- Adding `expo-audio` is a native dependency: an `expo run:android` rebuild is
  required before playback works.
- Licence position: AlQuran.cloud/islamic.network permits streaming for personal
  and educational use; redistribution and commercial terms are not settled.
  `P-03` stays open for commercial distribution and is tracked with `P-12`.

---

## ADR-018 — Android-only TajweedFormer 4.1.1 recitation-verification R&D

- **Status:** Accepted for R&D only; no user-facing recitation feature. Production
  remains gated by P-10 (AI execution model), P-11 (platform scope) and P-12
  (commercial intent)
- **user-approved:** yes (owner authorised the Android-only recitation-verification
  R&D and its infrastructure, `requirements.md` §2.3; infrastructure committed
  `e828f79`)
- **Date:** 14 December 2026

**Context.** ADR-008 recorded "no backend, database, auth, audio engine, sensors
or AI in this phase"; ADR-017 later allowed streamed recitation. The owner then
approved a narrow Android-only step towards on-device recitation verification,
but no ADR records that decision, so the decision log still reads as if on-device
AI were forbidden. This ADR closes that gap without reopening the excluded scope.

**Decision.** The app wraps the third-party Maven SDK
`ai.quranlab:tajweedformer:4.1.1` in a local Expo module
(`modules/tajweed-engine/`, Kotlin `TajweedEngineModule.kt` + `TakeSnapshot.kt`,
typed TypeScript facade in `modules/tajweed-engine/src/`) and configures it with
`plugins/withTajweedFormer.js`.

- **Minimum Android version:** API 26 (Android 8.0). The plugin raises
  `android.minSdkVersion` to 26 and the module clamps its own `minSdkVersion` to
  `max(rootProject minSdk, 26)`; the SDK cannot run below API 26.
- **API key:** supplied at build time only, from `QURANLAB_KEY` in
  `android/local.properties` (or a `-P` Gradle property) into
  `BuildConfig.QURANLAB_KEY`. The key is never committed, never bundled in JS and
  never logged. A development key is in use; a production key, Play
  signing-certificate registration and iOS are unresolved.
- **Native packaging:** `keepDebugSymbols += ['**/libqlcore.so']` is required so
  the SDK's own integrity check passes; the plugin and the module both apply it.
- **Manifest and privacy:** the SDK's manifest contributes `RECORD_AUDIO` to the
  merged app manifest. Only the `__DEV__` harness exercises it, through the
  standard Android runtime prompt; no shipping screen requests a permission or
  captures audio. The approved privacy posture is NFR-06 and `requirements.md`
  §2.3: offline reading and search stay analytics-free, and the owner accepted
  the vendor's anonymous SDK telemetry and SDK-managed opt-in audio sharing.
  Neither the permission nor that telemetry grants any audio, content or model
  licence.
- **Approved scope:** the bridge, a `__DEV__`-only sample-clip/live-microphone
  harness, M0 diagnostics, bounded single-slot take snapshots, and the model
  cache the SDK creates on device. Model download and SDK service registration
  require network on first use; offline reading and search (NFR-05) are
  unaffected; inference runs on device (NFR-06).
- **Out of scope:** any production/user-facing recitation screen, microphone
  capture outside the `__DEV__` harness, Quran reference alignment (M1),
  calibrated decisions (M2), Tajweed scoring or accuracy claims, production SDK
  key, iOS, and playback/download of recitation audio by this SDK.

**Relation to ADR-008.** This ADR supersedes ADR-008's "no … audio engine … or
AI" restriction **only** for the Android-only recitation-verification R&D
carve-out described above. Regional scope, backend, auth, sync, sensors,
notifications and store release remain excluded, and ADR-008 is not reversed
beyond this carve-out.

**Consequences.**

- `minSdkVersion` 26 permanently excludes Android 7.0/7.1 devices.
- Adding or changing the SDK, its key handling, `libqlcore` packaging or
  `minSdk` requires a native rebuild and owner approval; a JS-only change never
  does.
- The TakeSnapshot surface exposes head *shape and size* only. Matrices and
  token arrays stay in native memory; thresholds are applied natively and are
  never presented as Tajweed correctness.
- `requirements.md` §2.3 remains the scope statement; device evidence stays in
  `docs/development/TESTING.md` §16–§22. This ADR grants no content, audio or
  model licence.

**Addendum (15 December 2026) — SDK 4.1.2, reference pack, offline aligner.**
M1.1a, M1.1b and M1.2a are committed in `0765abb`. The decision above is
preserved as recorded; this addendum records the changes it now covers.

- The pinned SDK is `ai.quranlab:tajweedformer:4.1.2`. Minimum API 26, build-time
  key handling and the `libqlcore.so` `keepDebugSymbols` requirement are
  unchanged; the 4.1.2 runtime was device-validated on the physical Oppo A15s.
- M1.1b allows explicit, user-triggered acquisition of the SDK's Quran reference
  pack (`model.reference.fetch()`), cached-reference reuse and read-only ayah
  inspection with opt-in unit ids. Fetching is never automatic, is mutually
  exclusive with an active microphone session, transmits no learner audio, and
  covers Arabic recitation data only.
- M1.2a adds `AyahTimingAligner`, a pure-Kotlin CTC/Viterbi aligner with no SDK,
  Android, Expo or React Native runtime dependency, plus 15 JVM tests. It
  implements the Step-10 state graph for an expected Arabic reference and returns
  unit and word frame spans. It is not connected to `TakeSnapshot` data, and its
  path scores are diagnostics, not Tajweed correctness.
- Privacy boundary (NFR-06): the SDK's anonymous daily telemetry is accepted and
  cannot be disabled per app; the SDK carries a learner-consented
  recording-sharing capability that the app neither exposes nor invokes. The
  bridge and harness add no learner-audio upload, no cloud-based learner-audio
  processing and no contribution UI, and the reference-pack fetch sends no
  learner audio.
- Still out of scope: snapshot-driven alignment integration (M1.2b), calibrated
  decisions (M2), Tajweed scoring or feedback, any user-facing recitation screen,
  a production SDK key, and iOS.

---

## ADR-019 — Enable R&D-labelled live recitation screen in Android release APKs

- **Date:** 26 December 2026
- **Status:** Owner-approved (`user-approved: yes`)
- **Decision:** Allow the Tarteel-inspired `Recitation` screen (`src/features/recitation/`)
  to use the on-device `TajweedEngine` microphone session on Android `release`
  APKs as well as `__DEV__` builds (`isTajweedEngineAvailable`, removing the
  `__DEV__` gate in `useRecitationSession.ts`). The `TF4 DEV` smoke harness
  (`TajweedSmokeHarness`) remains strictly `__DEV__`-only.
- **Constraints retained:** All UI copy keeps honest R&D disclaimers
  (`தஜ்வீத் மதிப்பீடு அல்ல` — acoustic unit matching only, never a certified
  Tajweed grade or accuracy score). No raw audio upload, no new persisted
  databases/keys, no production SDK key decision, and no iOS expansion.
- **Context:** Owner requested testing the all-surah live recitation flow in a
  standalone `release` APK on the physical Oppo A15s without Metro.

---

## ADR-020 — Offline-first prayer time calculation (`adhan`) with per-prayer adjustments

- **Date:** 30 December 2026
- **Status:** Owner-approved (`user-approved: yes`; resolves `P-07`, extends `user_preferences.db` key/value rows)
- **Decision:** Replace mock prayer timings with local astronomical calculations
  using the **`adhan`** npm package (MIT, offline, zero network lag) as the
  primary engine, paired with optional one-shot coarse location detection via
  `expo-location` (`ACCESS_COARSE_LOCATION`) and an offline Tamil Nadu city
  preset list (`src/data/tamilNaduCities.ts`, defaulting to Colachel).
  - Default calculation: **University of Islamic Sciences, Karachi** (`18°/18°`)
    or **Muslim World League** (`18°/17°`) — verified against the supplied
    Colachel Nov 2026 mockup table — with **Shafi'i** Asr madhab.
  - Users can change city/GPS, calculation method, Asr madhab, and **per-prayer
    `+` / `−` minute offsets** (`-30` to `+30` min) saved in the existing
    `user_preferences.db` (no new database).
  - Real Qibla bearing is computed locally via `adhan.Qibla(coordinates)` while
    the live compass sensor (`expo-sensors`) stays out of scope and clearly
    labelled as static.
- **Deferred (Phase 2):** Prayer notifications, alarms, `expo-notifications`,
  `RECEIVE_BOOT_COMPLETED`, exact-alarm permissions and bundled Adhan audio.
  The notification card remains visibly disabled until Phase 2 is approved.

---

## ADR-021 — Live Qibla compass heading via `expo-location`

- **Date:** 30 December 2026
- **Status:** Owner-approved (`user-approved: yes`)
- **Decision:** Reuse the already-installed `expo-location` package
  (`watchHeadingAsync()`) to drive the live rotating Qibla compass on
  `QiblaScreen` without adding `expo-sensors` or any new permissions.
  - Combines the live fused heading (`trueHeading` when valid, otherwise
    `magHeading`) with the offline `adhan.Qibla` bearing from the selected
    city or GPS coordinates, smoothed with circular low-pass filtering.
  - Shows clear `±5°` aligned feedback, left/right turn guidance, and a
    figure-8 calibration hint when sensor accuracy is low.
  - On devices without a magnetometer (e.g. Waydroid) or before the native
    APK rebuild, falls back cleanly to the static computed bearing with an
    honest Tamil notice.
- **Note:** Requires regenerating `android/` (`npx expo prebuild --platform
  android` without `--clean`) and rebuilding the debug APK to link
  `expo-location` natively for both live GPS and live Qibla heading.

---

## Pending owner decisions

Rows marked **RESOLVED** are settled and link to their ADR. Every other row is
**not decided**, must not be treated as settled by any document or UI copy, and
carries `user-approved: no`.

| ID | Decision | Why it is blocked | What unblocks it |
|---|---|---|---|
| P-01 | Arabic Quran text edition and source | **RESOLVED (18 Nov 2026)** | Tanzil Uthmani (CC BY 3.0) adopted in ADR-012 |
| P-02 | Tamil translation edition | **RESOLVED (18 Nov 2026)** | QuranEnc Omar Sharif adopted in ADR-013 |
| P-03 | Recitation audio provider and rights | **PROVIDER RESOLVED (2 Dec 2026)** — AlQuran.cloud ayah-level streaming adopted (ADR-017). Commercial/redistribution terms remain unsettled | Written commercial terms, or a confirmed non-commercial release (P-12) |
| P-04 | Backend: none vs Supabase vs Supabase + Node | No sync/accounts requirement confirmed; Quran Foundation OAuth needs a confidential client | Owner product decision |
| P-05 | Accounts and cross-device sync | Not requested | Owner decision |
| P-06 | Offline reading scope | **RESOLVED (18 Nov 2026)** | 100% offline text & translation in bundled SQLite (ADR-014) |
| P-07 | Prayer calculation method and Asr madhab | **RESOLVED (30 Dec 2026)** — Offline `adhan` npm engine with configurable method, madhab and per-prayer `+`/`−` minute offsets (ADR-020) | Phase 2 notifications/alarms remain deferred |
| P-08 | Persistence for bookmarks/progress | Theme is stored (ADR-015); the rest is not | Owner approves storage scope |
| P-09 | App licence and public repository | **RESOLVED (19 Nov 2026)** | MIT licence, public GitHub repository (ADR-016) |
| P-10 | AI execution model (on-device/server/hybrid) | No measured POC | Benchmark on target hardware |
| P-11 | Platform scope (Android only vs Android + iOS) | Not stated | Owner decision |
| P-12 | Commercial vs non-commercial intent | Changes Tanzil and translation options | Owner decision |
| P-13 | Branding assets and final app name | Current name/icon are placeholders | Owner supplies or approves assets |

---

## Decision hygiene

- One decision per ADR; append rather than rewrite history.
- When a pending decision resolves, add a new ADR that supersedes the row and
  mark the row resolved with a date.
- Never record a licence or permission as approved without the actual document
  on file.
