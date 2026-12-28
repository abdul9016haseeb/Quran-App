# Screen Specification — Tamil Quran App

**Version:** 0.1 (UI foundation + offline Quran)
**Last updated:** 14 December 2026

This document describes what each screen does **today**, including honest
limitations. It is a build/QA reference, not a design wishlist. Where behaviour
is mocked, it is marked **[MOCK]**; where something is not implemented, it is
marked **[NOT IMPLEMENTED]**; developer-only tooling is marked **[DEV ONLY]**.

Navigation contract: `src/navigation/types.ts`.
Visual source: `mockup/original/` (primary), `mockup/stitch_redesign/` (secondary).

**Implementation status:** Current capabilities, active work, and owner
acceptance are tracked in `PROJECT_STATE.md`; this document specifies screen
behaviour only.

---

## 0. Global shell

### 0.1 App root

`App.tsx` → `src/app/AppRoot.tsx`

1. Loads Amiri (regular/bold), Noto Sans Tamil (400/500/600/700), Noto Serif
   Tamil (400/600/700) and the Ionicons font through `expo-font`, so icons are
   available with the first rendered frame.
2. Android shows one continuous branded launch state: `#0B5D3B` background, a
   centred gold-ring emblem (`القرآن`) and a 22 dp gold spinner below it. The
   native splash theme (`plugins/withBrandedSplash.js`) is followed by a matching
   `FrameLayout` overlay in `MainActivity`, which the `BrandSplash` native
   module dismisses with a 150 ms fade once Home has laid out. There is no
   separate React loading screen or logo, so the emblem never blinks or shifts
   between stages.
3. Before the screens mount, a bootstrap step
   (`src/services/storage/quranDatabaseBootstrap.ts`) checks that `quran.db`
   contains the FTS5 search columns. A missing or outdated database is replaced
   with the bundled asset; an already-compatible database is not copied again,
   and `user_preferences.db` is left intact.
4. Then mounts `SafeAreaProvider` → `PreferencesProvider` → `Suspense` →
   `SQLiteProvider` (bundled `quran.db`) → `RootNavigator`. The overlay is
   dismissed when `HomeScreen` reports its first non-zero layout; if font or
   database startup fails, it is cleared immediately to show a plain Tamil
   error/retry screen instead.
5. In `__DEV__` builds only, once Home has laid out, the root also mounts
   `TajweedSmokeHarness` (§14). It is a floating developer overlay, excluded from
   production behaviour by the `__DEV__` guard, and it changes nothing in Home,
   Settings or navigation.

**Rules:** no screen may render before fonts are ready. Do not add a second font
loading path. The startup overlay is Android-only; other platforms show the plain
`#0B5D3B` root until fonts and the database are ready.

### 0.2 Navigation

Root stack (headers hidden; every screen draws its own):

| Route | Params | Presentation |
|---|---|---|
| `MainTabs` | optional nested tab | root |
| `SurahReader` | `{ surahId: number }` | push, slide from right |
| `Qibla` | — | push |
| `Bookmarks` | — | push |
| `Search` | — | push |
| `Appearance` | — | push |
| `ReciterPicker` | — | push |
| `About` | — | push |

Bottom tabs: `Home`, `Quran`, `Prayer`, `Settings`.
Tab bar height is `62 + bottom inset`; labels use Noto Sans Tamil 10sp.

### 0.3 Theme behaviour

- `PreferencesProvider` resolves `system | light | dark` using `useColorScheme`.
- Every screen reads colours from `useAppTheme()`.
- Status bar style is set per screen; dark mode uses light content.
- Theme, Arabic font size, Tamil font size, reading mode and selected reciter
  are **persisted** in `user_preferences.db` and hydrated before the first screen
  render. Bookmarks are session-only; reading position is not tracked yet.

### 0.4 Reusable primitives

| Component | Purpose |
|---|---|
| `Screen` | background + safe-area edges |
| `ScreenHeader` | back button, title, subtitle, right actions |
| `AppText` | typography variants bound to fonts/tokens |
| `Card` | surface with radius/border/shadow |
| `IconButton` | Memoised 40/46dp icon action with hit slop clamped to a 44dp minimum touch target; variants plain/gold |
| `Pill` | compact metadata chip |
| `SampleBadge` | "மாதிரித் தரவு" disclosure |
| `SectionHeading` | section title + optional action |
| `SettingRow` | labelled navigation/setting row |
| `SegmentedControl` | typed 2–3 option switch |
| `SearchField` | rounded search input |
| `ProgressBar` | thin progress indicator |
| `EmptyState` | icon + title + explanation |
| `Divider` | 1px separator |
| `PrimaryButton` | filled/outline action |

---

## 1. Home (`Home` tab)

**File:** `src/features/home/HomeScreen.tsx`

### Layout

1. **Green hero** (rounded bottom corners, decorative circles):
   - Arabic app name in gold, Latin wordmark, Tamil app name, tagline.
   - Greeting line and date/location context.
   - Header actions: Qibla, theme toggle, Settings.
2. **Continue reading card** — overlaps the hero; labelled as a sample target
   (surah 2, ayah 255, juz 3); tapping opens `SurahReader`. Real reading
   position is not tracked yet.
3. **Next prayer card** — prayer name, sample time, location, minutes remaining,
   progress bar; tapping opens the Prayer tab.
4. **Quick actions** — Search, Qibla, Bookmarks.
5. **Surah shortcuts** — a few surah rows opening the Reader.
6. **Explore grid** — Appearance, Reciter picker, Prayer times, About.
7. **Sample disclosure** where mock timings/content appear.

### Behaviour

- Theme toggle cycles the preference (system → light → dark → system) and saves
  it to SQLite. Reader settings changed elsewhere are also persisted; only
  bookmarks remain session-only.
- Pull-to-refresh is not implemented; a local `refreshed` flag drives a small
  visual acknowledgement only. **[MOCK]**
- No network calls.

### QA notes

- Hero must stay legible in dark mode (it uses `header`, not `primary`).
- Overlapping card must not clip on 320 dp width.
- Prayer countdown text is static sample copy.

---

## 2. Quran index (`Quran` tab)

**File:** `src/features/quran/SurahIndexScreen.tsx`

### Layout

1. Green header with title, search affordance and metadata count.
2. Segmented control: **சூரா / ஜுஸ் / பக்கம்**.
3. Search field filtering the surah list locally.
4. Surah rows: number badge, Tamil name, transliteration, Arabic name, meaning,
   ayah count, revelation place.
5. Inline notice: all 114 surahs are readable offline from Tanzil Uthmani Arabic
   and the QuranEnc `tamil_omar` Tamil translation.

### Behaviour

- Surah mode: filter by Tamil name, transliteration, Arabic name or number.
- The surah list is a static `ScrollView` of 114 memoised rows (not a
  virtualised `FlatList`) with clipping removal enabled and a stable row
  callback, so tab switches and fast scrolling stay responsive.
- The Quran tab is mounted eagerly (`lazy: false`) so the list is ready on the
  first tab switch.
- Juz/Page modes: explanatory empty state, **no fabricated divisions**.
- Tapping a row → `SurahReader` with `surahId`.
- Empty search → "முடிவுகள் இல்லை" state.

### Constraints

- Surah metadata comes from `src/data/canonicalSurahs.ts` (all 114); do not edit
  it from memory.
- Juz/page columns exist in the DB, but their UI is not built yet.

---

## 3. Surah reader

**File:** `src/features/quran/SurahReaderScreen.tsx`
**Route:** `SurahReader { surahId }` — no target-ayah parameter yet

### Header

- Back, `"{id}. {Tamil name}"`, `"{ayahCount} வசனங்கள் · {Meccan|Medinan}"`.
- Right: bookmark toggle for the active ayah, appearance shortcut.

### Body

1. Reading-mode segmented control: both / Arabic / Tamil.
2. All ayahs of the selected surah, read from the bundled SQLite database. If
   the database cannot be read, three non-Quranic fallback ayahs render with the
   sample badge **[FALLBACK]**.
3. Verses render as a continuous reading column, with no per-verse card
   background, border, shadow or rounded container. Each verse block has:
   - ayah number medallion,
   - Arabic text (Amiri, user size, RTL),
   - Tamil text (Noto Sans Tamil, user size) directly below the Arabic,
   - sample badge when `isPlaceholder`,
   - actions: play (streams that verse), bookmark, copy/share (visual).
   A hairline divider separates consecutive verses.
4. The active ayah's number medallion turns gold and its play control becomes
   pause when the audio dock targets it; it shows an hourglass while buffering
   and a muted icon when the selected reciter has no verified edition. No
   full-row background tint is applied; the gold badge and icon state are the
   only active-ayah signals.
5. While a verse is playing, the reader aligns the beginning of that verse to
   the top of the reading area below the header when playback starts, resumes,
   or advances to another verse. Manual scrolling works between verse
   transitions; pausing playback leaves scrolling unrestricted. There is no
   follow toggle chip, floating return pill or drag-suspension state.

### Audio dock (streaming)

- Fixed at the bottom above the safe area; appears once a verse has been
  activated and disappears when closed.
- Shows the active surah + verse, the selected reciter and `AlQuran.cloud`.
- Previous / play-pause / next act on the real stream; previous and next wrap
  within the surah, and finishing a verse continues with the next one when
  Repeat One is off. The final verse of a surah stops instead of wrapping.
- Shows a live progress bar and `position / duration`, plus the line
  "ஒலி: AlQuran.cloud (islamic.network)". Only this progress area updates on
  playback ticks; it does not re-render the ayah list.
- A Repeat One switch (repeat icon with a `1` badge, accessibility role
  `switch`) repeats the active verse after each completion. Turning it off
  mid-verse lets that verse finish and then advances normally; it resets when
  the surah changes or the dock is closed.
- On failure the attribution line is replaced by the Tamil retry message; no
  invented progress and no silent substitution of another reciter.
- Audio is streamed per verse from the CDN: no download, no cache, no
  background playback, no microphone permission.

### Behaviour

- Reading mode, font sizes and the selected reciter restore from the saved
  preferences on launch.
- Reading mode changes propagate from `PreferencesProvider` immediately.
- Bookmark toggles write to in-memory state and appear in Bookmarks.
- A footer note states that theme, reading mode, font size and reciter are saved
  on the device, while bookmarks remain session-only. The disclosure-copy change
  did not alter layout.
- Unknown `surahId` falls back to the first surah rather than crashing.

### QA notes

- Arabic must be right-aligned and not clipped at 46sp.
- Long Tamil lines must wrap with the token line height.
- Dock must not cover the last ayah; add bottom padding.
- On playback start/resume/advance, the active ayah must align to the top of the
  reading area below the header (12 dp offset); it must not sit under the
  header.
- Audio progress ticks must not jank or re-render the ayah list; fast
  multi-fling scrolling must not leave blank rows.
- Repeat One must survive ayah completion cycles and reset cleanly on surah
  change or dock close.

---

## 4. Search

**File:** `src/features/search/SearchScreen.tsx`
**Route:** `Search`

### Layout

- Header "தேடல்", subtitle "அத்தியாயம் மற்றும் வசன எண்".
- Search field with clear action.
- Result rows opening the Reader.
- Empty prompt before typing; no-result state after typing.

### Behaviour

- Matches surah metadata (Tamil name, transliteration, meaning, Arabic name,
  number) and ayah text through the bundled FTS5 index.
- Arabic queries match vocalised and unvocalised spellings. Matching ignores
  Quranic diacritics, Quranic annotation/pause marks and tatweel, and treats
  common Alef, Ya/Alef Maqsura, Teh Marbuta and Uthmani superscript-Alef
  spellings of the same word as equivalent.
- Normalisation applies to matching only: the reader shows the stored Arabic
  and Tamil text verbatim, and result rows show the stored Tamil translation
  unchanged.
- Tamil search works and matches the stored translation text, which is not
  modified.
- Existing installations whose `quran.db` predates the search columns are
  upgraded before the screens mount, so Arabic and Tamil search work after an
  in-place app update; the stored theme preference is preserved.
- Ayah results are capped at 40 rows per query; the counts recorded in
  `TESTING.md` are full database totals, not the capped UI list.
- Ayah results open the reader at ayah 1, not the matched verse (K-15).
- No search history, no debounce needed at this dataset size.

---

## 5. Bookmarks

**File:** `src/features/bookmarks/BookmarksScreen.tsx`
**Route:** `Bookmarks`

### Layout

- Header with count of saved places.
- Cards: surah name, ayah number, note (if any), added label, remove action.
- Empty state with explanation.

### Behaviour

- Reads/writes `PreferencesProvider.bookmarks`.
- Remove is immediate and destructive without confirmation (acceptable for
  in-memory data; revisit when persisted).
- Tapping a card opens the Reader.
- **[NOT IMPLEMENTED]** Persistence, folders, notes editing, sync.

### QA notes

- Initial mock bookmarks must be clearly sample data.
- Empty state must mention that bookmarks reset when the app closes.

---

## 6. Prayer Times (`Prayer` tab)

**File:** `src/features/prayer/PrayerTimesScreen.tsx`
**Route:** `Prayer` — **must remain separate from Qibla.**

### Layout

1. Green header: location (Tamil + Latin), district, date, timezone.
2. "Today" card: five prayers with icons, times, and next-prayer emphasis.
3. Next-prayer countdown / progress treatment **[MOCK]**.
4. Tomorrow preview.
5. Monthly table: day, weekday, fajr, dhuhr, asr, maghrib, isha.
6. Calculation-method note and notification placeholder.
7. Qibla shortcut (navigates to the separate Qibla screen).

### Behaviour

- All times are illustrative strings from `src/data/mock/prayerTimes.ts`.
- No location permission, no API, no calculation, no notifications.
- The notification card is a **disabled preview**: the switch is off and
  non-interactive, and the copy states that sound, alarms and battery
  permissions are not connected. Do not re-enable it until notifications exist.
- Monthly table is horizontally safe at 320 dp (compact columns).

### QA notes

- Must state that timings are sample values not valid for prayer.
- Time formatting should stay 12-hour as in the mockups unless the owner asks
  otherwise.
- Do not claim a calculation method was applied.

---

## 7. Qibla

**File:** `src/features/qibla/QiblaScreen.tsx`
**Route:** `Qibla` — separate screen, reached from Home and Prayer.

### Layout

1. Header "கிப்லா திசை", subtitle "மக்கா நோக்கிய திசை".
2. Large drawn compass (`Compass` component) with cardinal marks and needle.
3. Bearing readout (sample `294.4°` for Colachel).
4. Instruction card: face the direction, calibrate, avoid metal.
5. Explicit caveat: live compass/location not connected; bearing is illustrative.

### Behaviour

- Static needle rotation from mock data.
- **[NOT IMPLEMENTED]** `expo-location`, `expo-sensors`, permission flow, true
  bearing calculation, calibration state.

### QA notes

- Compass must scale down on small screens without clipping labels.
- Text must not imply the needle tracks the device.

---

## 8. Reciter picker

**File:** `src/features/audio/ReciterPickerScreen.tsx`
**Route:** `ReciterPicker`

### Layout

- Header "ஓதுபவர் தேர்வு", subtitle "வசன வாரியான ஒலி".
- List of eight reciters with name and style.
- Selected row marked with a check.
- Seven rows read "வசன வாரியான ஒலி தயார்"; Saad Al-Ghamdi reads
  "சரிபார்க்கப்பட்ட ஒலி இல்லை", is dimmed and cannot be selected.
- Footer states that verse audio streams live from AlQuran.cloud, is not saved
  on the device, that personal/educational use is permitted and commercial
  release needs a licence check.

### Behaviour

- Selection updates `reciterId`, saves it on the device and restores it on the
  next launch; the reader dock and verse play buttons follow the new edition,
  and an active verse is reloaded from it. A saved id that is no longer offered
  or has no verified ayah-level audio falls back to the default reciter.
- Streams only on an explicit play tap: no autoplay on open.
- Reciter names are public metadata only; no endorsement implied.

---

## 9. Settings (`Settings` tab)

**File:** `src/features/settings/SettingsScreen.tsx`

### Layout

- Profile/status card explaining the prototype state.
- **Reading group:** Appearance & theme; Font & reading.
- **Preferences group:** Language (Tamil primary), Reciter.
- **Prayer group:** Prayer times, notifications (placeholder).
- **About group:** About, reset preferences.
- Footer: version, "no backend connected" note, and a disclosure that theme,
  font size, reading mode and reciter are saved on the device while bookmarks
  remain session-only.

### Behaviour

- Appearance → `Appearance`; Reciter → `ReciterPicker`; About → `About`.
- Reset restores theme/fonts/mode/reciter/initial bookmarks.
- Notification row must not toggle anything real; label it as pending.
- **[NOT IMPLEMENTED]** Language switching, accounts, sync. Theme, font sizes,
  reading mode and reciter are stored on the device; bookmarks remain
  session-only.

---

## 10. Appearance

**File:** `src/features/settings/AppearanceScreen.tsx`
**Route:** `Appearance`

### Layout

1. Header "தோற்றம் & வாசிப்பு", subtitle "மாற்றங்கள் உடனடியாகத் தெரியும்".
2. Theme section: system / light / dark.
3. Arabic font size: minus/plus controls, 22–46, current value.
4. Tamil font size: minus/plus controls, 13–26.
5. Reading mode: both / Arabic / Tamil.
6. Live preview card using current settings.
7. Note that theme, font sizes and reading mode are saved and continue on the
   next launch.

### Behaviour

- All controls write to `PreferencesProvider`; changes are instant.
- Values are clamped at the provider level, not just in the UI.
- Theme, font sizes and reading mode are persisted in `user_preferences.db` and
  restored on launch. This disclosure-copy change did not alter layout.
- **[NOT IMPLEMENTED]** Per-surah overrides and font family choice.

### QA notes

- Preview must handle the largest Arabic size without overflow.
- Dark mode contrast of the preview surface must be checked.

---

## 11. About

**File:** `src/features/about/AboutScreen.tsx`
**Route:** `About`

### Layout

- App identity block (Arabic/Tamil/Latin names, version).
- Milestone statement: offline reading/search delivered; verse audio streams from
  AlQuran.cloud; prayer calculation, Qibla sensor and AI are not implemented.
- Status list: what works / what is mocked / what is blocked.
- Rights section: app code is MIT; fonts are SIL OFL; Arabic is Tanzil CC BY 3.0;
  Tamil is QuranEnc `tamil_omar`; audio is not bundled.
- Repository link is shown; no invented publisher or permission claim.

### Behaviour

- Static content.
- **[NOT IMPLEMENTED]** Acknowledgements list for future licensed sources; it
  must be added when those sources are chosen.

---

## 12. Empty, error and loading states

| Situation | Required treatment |
|---|---|
| Startup (fonts/database) | Single branded native splash with emblem and gold spinner until Home lays out; a Tamil error + retry replaces it on failure |
| No search results | Icon + "முடிவுகள் இல்லை" + suggestion |
| No bookmarks | Icon + explanation that bookmarks are session-only |
| Unknown surah id | Fall back to first surah, never crash |
| Quran DB unavailable | Reader shows non-Quranic fallback ayahs with the sample badge |
| Juz/Page tabs | Explanatory empty state, no invented data |
| Audio unavailable | Disabled play icon + "இந்த ஓதுபவருக்கு சரிபார்க்கப்பட்ட வசன ஒலி இல்லை" in the dock |
| Audio stream fails | Dock replaces attribution with the Tamil retry message; text reading continues |
| Offline while playing | Same retry message; no cached audio, no invented progress |
| Placeholder ayahs | Sample badge retained; recitation still follows the verse number on screen |

---

## 13. Accessibility checklist per screen

- Every `IconButton` has a Tamil `label`.
- Text contrast meets WCAG AA for body sizes in both themes.
- Touch targets ≥ 44×44 dp.
- Screen readers announce the sample-data badge near the content it qualifies.
- Scroll containers do not trap focus.
- Arabic content is not read as Tamil by the accessibility layer where it can be
  avoided (separate text nodes).

---

## 14. Developer-only Tajweed smoke harness [DEV ONLY]

**File:** `src/features/dev/TajweedSmokeHarness.tsx`, mounted from
`src/app/AppRoot.tsx` behind a `__DEV__` guard and only after Home has laid out.
Not a route and not part of the shipped UI.

### Layout

- A small floating **TF4 DEV** pill (primary background, gold border) at the
  bottom-right, above the tab bar; it overlays whichever screen is showing.
- Tapping it opens a full-screen modal:
  1. Header "TajweedFormer V4 Smoke Harness (`__DEV__`)" with subtitle
     "Dev verification harness · Sample clips & live microphone" and a Close
     action.
  2. **Engine Status** card — native availability, lifecycle state, key
     configured, model ready, model id/version/build, context, `chunkMs`,
     backend, download progress and prepare time; actions Prepare Model, Status,
     Diagnose.
  3. **Live Microphone (model.listen)** card — listening flag and mode,
     microphone diagnosis readout, and actions Start Mic, Mic (2s Silence),
     Stop, Cancel. Start actions stay disabled until the model is ready and while
     a session is already running.
  4. **Built-in Sample Clips** card — the model's clip list with kind and
     duration; actions Run Sample Clip, Stop, Cancel.
  5. **Recognition & Completion** card — chunk/completion/error counts,
     first-chunk latency and inter-chunk gap, last chunk speech/final flags,
     accumulated settled-token stream, latest tentative tokens, payload keys,
     latest text, completion reason and final text.
  6. **Quran Reference Pack (explicit download)** card — available, downloaded,
     cached and fetching state; the last fetch result (status, SDK duration,
     reference variant names); Surah/Ayah inputs with a mapping check against the
     flattened ayah record; actions Download Quran Reference Pack, Ref Info,
     Inspect Reference Ayah, and presets 1:1, 1:2, 112:1, 2:255 and 2:282.
  7. **Snapshot Ayah Alignment (M1.2b)** card — aligns retained `timing_log_probs`
     from the latest finished `SOURCE_END`/`SILENCE`/`LIMIT`/`FINISHED` take
     against the cached Quran reference for the entered Surah/Ayah; displays audio
     vs model duration (`audioDurationMs` / `modelDurationMs`), word spans, path
     score and `inAudio` check (explicitly `n/a` for live microphone takes where
     SDK 4.1.2 does not expose exact capture sample count).
  8. Last-error and `diagnose()` cards when present.
  9. Event log (30 most recent entries, also mirrored to `console.log` as
     `[TajweedSmoke] ...`).

### Behaviour and constraints

- Nothing downloads, prepares or listens automatically: the model is fetched only
  on "Prepare Model", the Quran reference pack only on "Download Quran Reference
  Pack", and recognition starts only on "Run Sample Clip", "Start Mic" or
  "Mic (2s Silence)".
- The sample-clip path uses the SDK's own audio and never touches the microphone
  or a runtime permission. The live-microphone path calls the SDK's
  `model.listen()` and therefore triggers the standard Android `RECORD_AUDIO`
  runtime prompt on first use; denial is handled without a crash, and granting the
  permission later restores capture. Both paths are reachable only from explicit
  developer taps and only in `__DEV__` builds.
- Lifecycle: Stop ends the session normally (single `FINISHED` completion); Cancel
  emits a `CANCELLED` completion and keeps partial results; backgrounding the app
  ends an active session with `BACKGROUND` and never auto-restarts on return to
  the foreground. Harness copy is English-only and is not localised.
- The "M0 Metadata & Take Snapshot (diagnostics only)" card reports reference-pack
  availability (it never downloads a pack; downloading belongs to the Reference
  Pack card), one ayah's reference-record counts, and the last finished take's
  retained-head shapes and byte sizes; its Ref Info, Ref 1:1 / 112:1, Snapshot and
  Release Snapshot actions run only on developer taps. Cancel or background
  interruptions produce no snapshot; valid completions (`FINISHED`, `SOURCE_END`,
  `SILENCE`, `LIMIT`) retain the take snapshot for M1.2b alignment diagnostics,
  still without Tajweed correctness scoring.
- Reference fetching and listening are mutually exclusive: a fetch is refused
  while a take is active, and Start Mic, Mic (2s Silence), Run Sample Clip and the
  download action are disabled while a fetch runs. Invalid surah/ayah input is
  rejected with a typed error and no crash.
- This is developer tooling, not a feature: no user-facing recitation,
  automated Surah/Ayah identification or Tajweed scoring exists yet. M1.2b
  (`aa4a0a9`) wires diagnostic snapshot-to-ayah Viterbi alignment in the harness
  for explicitly selected ayahs only.
- **[NOT IMPLEMENTED]** Production microphone capture, a calibrated
  recitation-decision engine, calibrated Tajweed feedback, automatic verse
  detection and any production recitation-verification screen. Live-microphone
  M0 results are recorded in `TESTING.md` §17, M1.2b snapshot alignment results
  (including the `c16_l64` lookahead-tail and `audio=unknown(mic)` timing
  caveats) in `TESTING.md` §23, and Stage 2 sample-clip results in §16.

---

## Recitation Experience (`RecitationExperience`, Android R&D Mushaf Mode)

Current implemented behaviour on `feature/quran-audio-ai-transcription` through
`7fb868c` (still Android-only R&D, not a production Tajweed verdict):

- **Model preparation:** Prepares the `TajweedFormer 4.1.2` model automatically
  on screen entry when unready (single attempt, no retry loop on failure), while
  never auto-downloading the Quran reference pack. Settings shows manual retry
  or reference-download actions only when needed.
- **Persistence:** Arabic font size and recitation settings persist in
  `user_preferences.db` (see `PROJECT_STATE.md` §1).
- **Controls (`RecitationDock`):**
  - Real mic mode (`mode === 'mic'`) shows **`mic`** (idle), **`stop`**
    (listening — SDK 4.1.2 has no native pause/resume API), and **`refresh`**
    after a completed take (`effectivePhase === 'completed'`). Both idle restart
    and `refresh` resume from `displayedAyahIndex` (where recitation stopped),
    not the original start anchor.
  - **`pause` / `play`** exist only in Demo mode (`mode === 'demo'`).
  - Tap-to-select any ayah row works while stopped.
- **Session lifecycle recovery (`useRecitationSession.ts`):** `handleStartMic`
  guards against double-tap/in-flight starts; on `session_open`, state resyncs
  via `refreshStatus()` instead of forcing `isListening=false`; orphan active
  chunks re-attach listening state while late chunks from already-closed takes
  are ignored.
- **Live matching & honesty (`recitationLogic.ts`):**
  - Two-tier mismatch highlighting: isolated short-vowel diffs are amber/minor;
    consonants, long vowels, and multi-unit/repeated diffs stay red/major.
  - Inter-ayah lookahead resync (`MAX_AYAH_LOOKAHEAD = 3`) uses opening anchors
    (Pass A) and unique interior anchors for `offset + 1` (Pass B) while
    guarding shared openings (e.g., `77:29 → 77:30`, `77:47 → 77:49`) and
    preserving already-matched green words on auto-advance.
  - Clean current-ayah replay recovery only fires when the replay slice does
    not match `offset + 1` better than `offset`.
- **Multi-ayah post-take analysis:** When
  `decodedUnitCount > Math.max(20, referenceUnitCount * 1.5)`, the analysis card
  displays `பல வசனப் பதிவு (ஒரு வசன மதிப்பீடு பொருந்தாது)` and `handleAnalyze`
  skips `decoderHypothesisToMistakeCards(...)` so trailing ayahs never create
  bogus single-ayah mistake cards or red medallions.
- **Release visibility:** `TF4 DEV` and Demo-mode entry remain `__DEV__`-only;
  Release APKs emit no `[TajweedSmoke]` phoneme logs.
