# Mockups & Visual Verification — Tamil Quran App

Visual reference inventory and screenshot comparison guide. **Never modify, rename, compress, or delete any reference image in `original/`, `stitch_redesign/`, or `legacy_reference/`.**

---

## 1. Directory Structure

| Folder | Role | Rule |
|---|---|---|
| `original/` | **Primary visual identity** (TNTJ-style green/white/gold Android captures `Mock_ui_1..19.jpg` + `Mock_ui_20.zip`) | Read-only primary reference |
| `stitch_redesign/` | **Secondary visual direction** (`screen.png` + `code.html` + `serene_devotional_manuscript/DESIGN.md`) | Secondary sizing/spacing reference |
| `legacy_reference/` | Archival early visual explorations (`Reference.jpeg`, `Reference_.webp`) | Archival only; do not build from |
| `development_screenshots/` | Real captures of the running app (`latest/`, `history/`, local `README.md`) | App captures only; never store mockups here |

---

## 2. `mockup/original/` Mapping (`Mock_ui_1` – `Mock_ui_20`)

All 20 entries were directly inspected on 2 December 2026:

| File | Screen / Overlay Shown | Notes |
|---|---|---|
| `Mock_ui_1.jpg` | **Home Dashboard** (Light, top) | Green header (Qibla, Settings, Dark-mode icons), Dhuhr 12:07 PM Colachel card, Al-Buruj:1 continue-reading card, Al-Quran hero + search/Qibla/bookmark dock, top row of explore cards |
| `Mock_ui_2.jpg` | **Home Dashboard** (Light, scrolled) | Continue-reading card, hero + quick-action dock, and all 6 explore cards (Introduction, Topical Index, Duas, Compiled History, About Translation, Explanations) |
| `Mock_ui_3.jpg` | **Qibla Direction** (`கிப்லா திசை`) | Colachel bearing `294.4°`, gold compass with Kaaba indicator pointing WNW |
| `Mock_ui_4.jpg` | **Settings** (`அமைப்புகள்`) | Language (`தமிழ்`), Script style (2 Bismillah cards), Arabic font size (`32`), Tamil font size (`16`), Reciter (`Yasser Al-Dosari`) |
| `Mock_ui_5.jpg` | **Reciter Picker Bottom Sheet** | Modal over Settings: `ஓதுபவரை தேர்வு செய்க` radio list (Alafasy, Abdul Basit, Al-Sudais, Al-Muaiqly, Al-Ghamdi, Al-Shuraim, Al-Husary, Al-Minshawi, Al-Shatri) + `சரி` button |
| `Mock_ui_6.jpg` | **Home Dashboard** (Dark) | Dark-mode equivalent of `Mock_ui_1.jpg` (sun toggle in header, Al-Mu'minun ayah 40 in continue-reading card) |
| `Mock_ui_7.jpg` | **Prayer Times — Battery Optimization Dialog** | Android modal prompt (`பேட்டரி மேலாண்மை`) over today's prayer list (`லுஹர்`, `அஸ்ர்`, `மக்ரிப்`) |
| `Mock_ui_8.jpg` | **Prayer Times** (`தொழுகை நேரங்கள்`, Today) | Colachel header, live clock (`10:54 AM 08`), notifications toggle card (`பேட்டரி` / `அலாரம்` status chips), `இன்று`/`நாளை` toggle, prayer rows |
| `Mock_ui_9.jpg` | **Prayer Notification Sound Sheet** | Bottom sheet over Prayer Times (`அறிவிப்பு ஒலி`: `முழு பாங்கு`, `அல்லாஹு அக்பர்(short)`, `Notification tone`) |
| `Mock_ui_10.jpg` | **Prayer Times — Monthly Table** | `நவம்பர் 2026` / `டிசம்பர் 2026` toggle, share action, 6-column schedule (`தேதி`, `பஜ்ர்`, `லுஹர்`, `அஸ்ர்`, `மக்ரிப்`, `இஷா`) |
| `Mock_ui_11.jpg` | **Search** (`தேடுக (தமிழ்/அரபி)`) | Empty search input focused with on-screen QWERTY keyboard |
| `Mock_ui_12.jpg` | **Home — Recent Reading Menu** | Dropdown overlay (`கடைசியாக படித்த 5 இடங்கள்`: Al-Mu'minun:40, Aal-i-Imran:5, Al-Buruj:1, Al-Inshiqaq:1, Al-Mutaffifin:1) |
| `Mock_ui_13.jpg` | **Surah Reader** (`23. அல்முஃமி...`, scrolled) | `இருமொழியும்`/`அரபு`/`தமிழ்` segmented control, ayahs 40–41 with share/bookmark/play icons, floating green settings FAB |
| `Mock_ui_14.jpg` | **Quran / Surah Index** (`அல் குர்ஆன்`) | `அத்தியாயம் தேடல்` search bar, diamond badges `1`–`6`, Tamil name/meaning/count, Arabic name, cloud download + play icon |
| `Mock_ui_15.jpg` | **Surah Reader** (`2. அல்பகரா`, top) | Segmented control, Bismillah header, ayahs 1–2 with footnote marker pill `3` and floating green settings FAB |
| `Mock_ui_16.jpg` | **Reader Quick Settings Dialog** | Modal over Surah Reader: Arabic size slider (`32px`), Tamil size slider (`16px`), Auto-scroll speed (`30 px/s`), Reciter selector, `சரி` button |
| `Mock_ui_17.jpg` | **Go to Verse Sheet — Numpad** | Bottom sheet (`வசனத்திற்கு செல்ல`), `குறிப்பை உள்ளிடவு` tab, `10:20` example keypad + `செல் ->` |
| `Mock_ui_18.jpg` | **Go to Verse Sheet — Wheel Picker** | Same bottom sheet, `தேர்வு` tab selected with surah & verse scroll wheels (`6. அல்அன்ஆம்`, `6`) |
| `Mock_ui_19.jpg` | **Bookmarks — Empty State** (`குறிப்புகள்`) | Bookmark icon + Tamil guidance copy (`குறிப்புகள் ஏதுமில்லை...`) |
| `Mock_ui_20.zip` | **Original Mockup Archive** | Verified via `unzip -l`: contains `1.jpg` through `19.jpg` matching `Mock_ui_1.jpg`–`Mock_ui_19.jpg` byte-for-byte (`3,627,814` bytes total) |

---

## 3. Secondary References (`mockup/stitch_redesign/`)

| App Screen / Route | Reference Directory |
|---|---|
| `Home` tab | `home_dashboard/screen.png` |
| `Quran` tab (`SurahIndex`) | `surah_index/screen.png` |
| `SurahReader` | `arabic_typography/screen.png` (typography only; no full reader layout reference) |
| `Prayer` tab (`PrayerTimes`) | `prayer_times/screen.png` and `prayer_times_qibla/screen.png` |
| `Qibla` | `qibla_compass/screen.png` and `prayer_times_qibla/screen.png` |
| `Settings` tab | `settings/screen.png` |
| `Appearance` | `appearance_themes/screen.png` and `reading_preferences/screen.png` |

**No reference exists** in `stitch_redesign/` for `Search`, `Bookmarks`, `ReciterPicker`, or `About`—verify those against `src/theme/tokens.ts`, `mockup/original/`, and the nearest screen.

---

## 4. Visual Inspection & Screenshot Rules

### Before Editing UI
1. Inspect the primary reference in `original/` (table above) and secondary reference in `stitch_redesign/` (`screen.png` / `code.html`).
2. Check any existing real capture in `development_screenshots/latest/`.
3. Compare typography (Tamil Noto Sans/Serif, Arabic Amiri, line heights), spacing, token colours, scrolling, clipping at ~320 dp width, and light/dark legibility.
4. **Never remove or weaken disclosures, `SampleBadge`, accessibility props, or real offline features just because a static mockup omits them.**

### After Editing UI (Only When Device/Emulator Verification Is Requested)
1. Never launch the emulator unprompted; when requested, inspect affected screens in light mode, dark mode, and ~320 dp width.
2. Capture full-resolution PNGs only when useful for before/after visual verification (see `development_screenshots/README.md` for `adb exec-out screencap` commands and `<screen>__<theme>__<W>x<H>__<YYYY-MM-DD>.png` naming).
3. Copy prior captures into `development_screenshots/history/` only when a before/after comparison is meaningful. Never claim a screen was inspected if it was not launched.
