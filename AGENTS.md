# AGENTS.md — Tamil Quran App

Authoritative operating router for human and AI contributors. Load only what the
task needs (§7); do not pre-read the whole documentation tree for routine work.

## 1. Project & Stack

A Tamil-first React Native Quran app: verified offline reading and FTS5 search
for 114 surahs (6,236 ayahs) from bundled `assets/quran.db` (Tanzil Uthmani
Arabic + QuranEnc `tamil_omar` Tamil), plus per-ayah recitation streamed from
AlQuran.cloud. Prayer times and the Qibla compass stay labelled mock UI (`P-07`);
audio is real but online-only, never bundled or cached. `src/data/mock/sampleAyahs.ts`
is an emergency DB fallback only.

| Layer | Choice | Notes |
|---|---|---|
| Runtime / UI | Expo SDK `58.0.26`, RN `0.88.1` (New Arch only), React `19.3.0` | Strict TS `~6.0.3`, ESLint `^9.0.0` |
| Navigation | React Navigation v7 | **Not** Expo Router; `src/app/` is root composition only |
| Fonts / Icons | `expo-font` (Noto Sans/Serif Tamil, Amiri), Ionicons | Import package sub-paths only |
| Offline data | `expo-sqlite ~58.0.18` + `assets/quran.db` | Settings in `user_preferences.db` |
| Native | Local Expo module `modules/tajweed-engine/` (Kotlin + TS bridge), config plugins in `plugins/` | `ai.quranlab:tajweedformer:4.1.2`, **minSdk 26**, key from `android/local.properties` (ADR-018) |

## 2. Critical Safety Restrictions

### Content & licensing integrity
- **Never invent, paraphrase, or "fix" Quranic Arabic, Tamil translations, hadith or scholarly claims.**
- `assets/quran.db` is the single scriptural source (rebuild only via `scripts/`; never hand-edit binary). Never remove or weaken `SampleBadge` / `SAMPLE_DATA_LONG` disclosures or pretend mock data is live.
- `src/data/canonicalSurahs.ts` must not be edited from memory; corrections need a cited source and DB validation.
- **Licences:** app source is MIT. Tanzil Arabic is CC BY 3.0; QuranEnc `tamil_omar` keeps QuranEnc's terms. **TNTJ translation is all rights reserved — never scrape, bundle, or temporarily include it.** Commercial audio, prayer APIs and the Quran Lab SDK's production terms remain unresolved (`P-03`, `P-07`, `P-10`–`P-12`).

### Scope lock
`requirements.md` §2.2 lists what is out of scope. The only AI/audio/microphone
exception is §2.3 (Android-only recitation-verification R&D, ADR-018); it does
not extend to production screens, scoring claims or iOS. Anything not already in
§2.1/§2.3 needs an owner decision in `DECISIONS.md` first: backend, auth, sync,
new databases or persisted keys, `expo-location`/`expo-sensors`, notifications,
new permissions, new dependencies or additional ML models.

### Native build safety
- **Never run `npx expo prebuild --clean` without owner approval.** It deletes the generated `android/` folder; `plugins/withBrandedSplash.js` regenerates the splash theme, `MainActivity.kt`, `BrandSplashModule.kt` and its package registration.
- `android/` and `ios/` are generated and gitignored. Never treat them as source; change the config plugin or local Expo module instead.
- Never run `npm install` to fix a Gradle error: it deletes `node_modules/expo-modules-core/android/build` and forces a cold rebuild.

## 3. Scoped Authorisation & Git Policy

Once the owner authorises a task and its scope, read/search the repo, edit files
**within that scope**, and run the §5 ladder without repeated confirmation.

**Always STOP and ask before:** expanding scope; installing/removing dependencies
or editing `package.json`/`app.json`/`opencode.json`; modifying `assets/quran.db`,
SQLite schemas, navigation architecture or `minSdk`; touching archival folders
(`mockup/original/`, `mockup/stitch_redesign/`, `mockup/legacy_reference/`,
`docs/architecture/sources/`); running `expo prebuild --clean`; any Git
write/ref-mutating command (`commit`, `push`, `merge`, `rebase`, `checkout -b`,
`branch -d`, `reset`, `stash`, `tag`, `clean`) or destructive shell operation.
Report changes; the owner decides when to commit.

## 4. Coding & UI Conventions

- **Structure:** feature-first under `src/features/<feature>/`; shared primitives in `src/components/ui/`.
- **Exports & types:** named exports for screens; routes in `src/navigation/types.ts` before `RootNavigator`; `type` imports, no `any`, no non-null assertions to silence `tsc`.
- **Theme & fonts:** `src/theme/tokens.ts` via `useAppTheme()`; zero raw hex or ad-hoc font sizes in screens; Tamil and RTL Arabic in separate text nodes.
- **Accessibility:** every interactive control needs a Tamil label/role and ≥44×44 dp target. Prayer Times and Qibla stay separate screens. Disclosures live in `src/constants/app.ts`.
- **Kotlin → JS bridge (ADR-018):** operations resolve a typed error map `{ code, message, fix, docs, cause?: { stage, reason, httpStatus, errorName, errorCode, needs } }`; never throw raw exceptions across the bridge, never log the SDK key, and never emit `onEngineError` for a cancellation — cancellation is classified as `CANCELLED` and emits one take-completed event.

## 5. Verification Ladder

Run only the rung that matches the change; report which rung you reached.

| Change | Verify |
|---|---|
| Docs only | `git diff --check`; no build |
| `src/**` TS/UI | `npm run verify` (typecheck + lint + Jest tests, 0 warnings); Metro reload for JS |
| `modules/*/src/**` bridge | `npm run verify` **+** `cd android && ./gradlew :tajweed-engine:compileDebugKotlin` |
| `modules/*/android/**` Kotlin | module compile → `cd android && ./gradlew :app:compileDebugKotlin` |
| `plugins/**`, `app.json`, deps, manifest | compile → `cd android && ./gradlew :app:assembleDebug` |
| ABI/APK requested | `npm run apk:debug` (two ABIs) or `TAMIL_QURAN_ARCHS=<abi>` |
| Optional pre-release JS bundle smoke test | `npx expo export --platform android` |
| Device behaviour (owner-requested) | `device:list` → `device:install` → `device:logcat` |

Never build an APK for docs, skill or JS-only changes, and never take device
evidence without an explicit request. The export bundle check is optional and
pre-release only, not routine UI verification. `npm run doctor` needs network and
applies to dependency/Expo-config changes only; `npx expo lint` is broken here —
use `npm run lint`.

## 6. Minimal Documentation Policy

Git commits record individual changes; documentation records stable contracts,
evidence and current blockers only.

| Change | Documentation |
|---|---|
| Small visual or bug fix | Usually none; context in the commit body |
| Visible behaviour change | Handoff for `docs/development/SCREEN_SPEC.md` |
| Architecture decision | Append an ADR in `docs/architecture/DECISIONS.md` |
| Requirement / scope change | Handoff for `requirements.md` |
| Verification evidence or test strategy | Handoff for `docs/development/TESTING.md` |
| Status, blocker or active-work shift | Handoff for `PROJECT_STATE.md` (summarise, link evidence) |
| Major milestone or release | `CHANGELOG.md` |

The build agent does not edit the four doc-sync-owned files (`PROJECT_STATE.md`,
`requirements.md`, `docs/development/SCREEN_SPEC.md`,
`docs/development/TESTING.md`) during feature work; it prepares a handoff. If an
older prompt's finish checklist conflicts, this table and `WORKFLOW.md` §9 win.

## 7. Skills & Document Router

Load a skill when its row matches; do not load all three.

| Task | Load |
|---|---|
| Screens, UI, theme, fonts, SQLite reads, Expo config | `expo-rn-ui` |
| `modules/**`, `plugins/**`, Gradle, ABI, APK, adb, Waydroid | `android-native-build` |
| TajweedFormer bridge, lifecycle, snapshots, diagnostics | `tajweed-engine-native` |

| Need | Read |
|---|---|
| What works / mocked / blocked (`P-xx`, `K-xx`) | `PROJECT_STATE.md` |
| Screen behaviour and copy constraints | `docs/development/SCREEN_SPEC.md` |
| Product scope, FR/NFR IDs | `requirements.md` §2–§4 |
| ADRs and pending owner decisions | `docs/architecture/DECISIONS.md` |
| Build/device recipes; doc ownership, status vocabulary, handoff | `docs/development/WORKFLOW.md` |
| QA matrix, device evidence, test plan | `docs/development/TESTING.md` |
| Visual reference mapping and screenshot rules | `mockup/README.md` |
| Milestone roadmap | `docs/development/IMPLEMENTATION_PLAN.md` |

## 8. AI Development Workflow

Roles, status vocabulary, approval rules, handoff template and review procedure
live in **`docs/development/WORKFLOW.md` §9**; do not re-derive them here. Short
form: implement → verify (§5) → review your own diff → report what is real,
verified and missing → owner accepts or rejects → then prepare a handoff. Never
commit or invoke `doc-sync` automatically, and never claim documentation was
updated without a reviewed diff.
