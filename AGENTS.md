# AGENTS.md — Tamil Quran App

Authoritative operating router for human and AI contributors. **Load only the task-relevant docs listed in §7**—do not pre-read the entire documentation tree for routine edits.

---

## 1. Project & Stack

A Tamil-first React Native Quran mobile app delivering **verified offline reading and FTS5 search** for all 114 surahs (6,236 ayahs) from bundled `assets/quran.db` (Tanzil Uthmani Arabic + QuranEnc `tamil_omar` Tamil). Prayer times, Qibla compass, and the reader audio dock remain explicitly labelled mock UI; `src/data/mock/sampleAyahs.ts` is an emergency DB-fallback only.

| Layer | Choice | Notes |
|---|---|---|
| Runtime / UI | Expo SDK `58.0.26`, React Native `0.88.1` (New Arch only), React `19.3.0` | Strict TypeScript (`~6.0.3`), ESLint `^9.0.0` |
| Navigation | React Navigation v7 (`native`, `native-stack`, `bottom-tabs`) | **Not** Expo Router; `src/app/` is root composition only |
| Fonts / Icons | `expo-font` (Noto Sans/Serif Tamil, Amiri), `@expo/vector-icons/Ionicons` | Import package sub-paths only |
| Offline Data | `expo-sqlite ~58.0.18` + `assets/quran.db` | Theme persisted in `user_preferences.db` |

---

## 2. Critical Safety Restrictions

### Content & Licensing Integrity
- **Never invent, paraphrase, or "fix" Quranic Arabic verses, Tamil translations, hadith, or scholarly claims.**
- `assets/quran.db` is the single scriptural source (rebuild only via `scripts/`; never hand-edit binary). Never remove or weaken `SampleBadge` / `SAMPLE_DATA_LONG` disclosures or pretend mock data is live.
- `src/data/canonicalSurahs.ts` must not be edited from memory; corrections require a cited source and DB validation.
- **Licences:** App source code is **MIT** (`https://github.com/abdul9016haseeb/Quran-App`). Tanzil Arabic is **CC BY 3.0**; QuranEnc `tamil_omar` keeps QuranEnc's terms. **TNTJ translation is all rights reserved—never scrape, bundle, or temporarily include it.** Audio rights and prayer APIs remain unresolved.

### Scope Lock (Require Owner Decision in `DECISIONS.md`)
Do not add without explicit owner approval: backend services, auth, cloud sync, new databases or persisted keys beyond `quran.db` and `theme_preference`, audio playback/URLs, `expo-location`, `expo-sensors`, push notifications, permissions, AI/ML libraries/models, or microphone access.

---

## 3. Scoped Authorisation & Git Policy

Once the owner explicitly authorises a task and its scope, you may read/search the repo, edit files **within that approved scope**, and run safe local verification (`npm run verify`) without repeated confirmation prompts (`opencode.json`).

**Always STOP and ask before:**
- Expanding edits beyond the authorised task scope.
- Installing/removing dependencies (`npm install`, `npx expo install`) or editing `package.json` / `app.json` / `opencode.json`.
- Modifying `assets/quran.db`, SQLite schemas, or navigation/architecture outside scope.
- Touching archival folders (`mockup/original/`, `mockup/stitch_redesign/`, `mockup/legacy_reference/`, `docs/architecture/sources/`).
- Running any Git write/ref-mutating command (`commit`, `push`, `merge`, `rebase`, `checkout -b`, `branch -d`, `reset`, `stash`, `tag`, `clean`) or destructive shell ops. Report changes and let the owner decide when/how to commit.

---

## 4. Coding & UI Conventions

- **Structure:** Feature-first under `src/features/<feature>/`; shared UI primitives in `src/components/ui/`.
- **Exports & Types:** Named exports for screens (`export function HomeScreen()`). Define routes in `src/navigation/types.ts` before `RootNavigator`. Use `type` imports, no `any`, no non-null assertions to silence `tsc`.
- **Theme & Fonts:** Use `src/theme/tokens.ts` via `useAppTheme()` (light + dark); zero raw hex colours or ad-hoc font sizes in screens. Render Tamil (`Noto Sans/Serif Tamil`) and RTL Arabic (`Amiri`) in separate text nodes.
- **Accessibility & Scope UI:** Every interactive control needs a Tamil accessibility label/role and ≥44×44 dp touch target where practical. **Prayer Times and Qibla must remain separate screens.** Keep status disclosures in `src/constants/app.ts`.

---

## 5. Verification & Emulator Policy

```bash
npm run verify        # fast gate: typecheck (2.8 s) + lint (6.4 s) — run after code edits
npm run typecheck     # tsc --noEmit
npm run lint          # eslint . (0 warnings; do not use `npx expo lint`)
npm run doctor        # npx expo-doctor (network-required; dep/Expo config changes only)
npm start             # Metro dev server (JS/UI iteration)
npx expo run:android  # native prebuild + Gradle (native deps/config changes only)
npx expo export --platform android   # bundle smoke test
```

- **Conditional verification by change type:**
  - *Docs-only:* diff/status checks only; no app build needed.
  - *Pure-logic / non-UI:* `npm run verify` (+ unit tests once added). No emulator needed.
  - *UI / navigation / SQLite / native:* `npm run verify` plus targeted Android/emulator checks **only when explicitly requested by the owner**. Never launch the emulator unprompted.
- **Offline / dependency hygiene:** `npm run doctor` fetches `expo-doctor` from `registry.npmjs.org` (`npx`) and fails offline; do not run it during routine offline edits. Only install Expo/RN packages via `npx expo install <package>` when approved, and avoid redundant `npm install` (it deletes `node_modules/expo-modules-core/android/build`).

---

## 6. Minimal Documentation Policy

Git commits record individual code changes; documentation records **stable contracts, verification evidence, and current blockers** only. Overriding older prompt finish checklists:

| Change Type | Documentation Requirement |
|---|---|
| Small visual or bug fix | **Usually none** (record context in commit body if needed) |
| Functional feature / visible behaviour change | Prepare a handoff for `docs/development/SCREEN_SPEC.md` |
| Architecture decision | Append ADR in `docs/architecture/DECISIONS.md` |
| Requirement / scope change | Prepare a handoff for `requirements.md` |
| Verification procedure, measurement, or evidence | Prepare a handoff for `docs/development/TESTING.md`; detailed evidence lives here |
| Test strategy change | Prepare a handoff for `docs/development/TESTING.md` |
| Project status / blocker / active-work shift | Prepare a handoff for `PROJECT_STATE.md`; summarise and link to `TESTING.md`, do not duplicate measurements |
| Major milestone or release | Update `CHANGELOG.md` (do **not** edit `CHANGELOG.md` for routine fixes) |

The build agent prepares documentation; it does not directly edit the four
doc-sync-owned files (`PROJECT_STATE.md`, `requirements.md`,
`docs/development/SCREEN_SPEC.md`, `docs/development/TESTING.md`) during feature
work. Use the ownership rules, status vocabulary, handoff template, and review
procedure in `docs/development/WORKFLOW.md` §9. If an older prompt's finish
checklist conflicts with this section, this section and WORKFLOW §9 win.

---

## 7. Read On Demand (Document Router)

| Need | Read |
|---|---|
| Current capabilities, blockers (`P-xx`), open bugs (`K-xx`) | `PROJECT_STATE.md` |
| Visual reference mapping (`Mock_ui_1..20`), Stitch screens & `adb` screenshot rules | `mockup/README.md` |
| Screen behaviour, empty/error states & copy constraints | `docs/development/SCREEN_SPEC.md` |
| Product scope, FR/NFR IDs & acceptance criteria | `requirements.md` |
| Approved ADRs & pending owner decisions | `docs/architecture/DECISIONS.md` |
| Build/device recipes; documentation ownership, status vocabulary, and handoff procedure | `docs/development/WORKFLOW.md` |
| Full QA smoke matrix & future test plan | `docs/development/TESTING.md` |
| Phased roadmap (Phases 0–5) | `docs/development/IMPLEMENTATION_PLAN.md` |
| Reusable phase prompt contracts | `prompts/01`–`06` |

---

## 8. AI Development & Documentation Workflow

**Roles:** The active build agent (Antigravity Hydrogen when available, otherwise the OpenCode `build` agent) owns implementation, verification, Git diff review, and owner-approved Git commits. OpenCode DeepSeek (`doc-sync`, `.opencode/agents/doc-sync.md`) is the sole documentation agent and maintains only `PROJECT_STATE.md`, `requirements.md`, `docs/development/SCREEN_SPEC.md`, and `docs/development/TESTING.md` (never code, assets, or Git commits).

**Status vocabulary:** Use **Implemented**, **Verified**, **Device verified**, and **Owner accepted** only as defined in `docs/development/WORKFLOW.md` §9.2. Passing typecheck/lint establishes Verified, not Device verified or Owner accepted. A Git commit establishes that code exists in history; it does not establish Owner accepted.

### Approval & Control Rules
- Never run `git commit` (or other Git write/branch ops) without explicit user approval.
- Never invoke `doc-sync` automatically from hooks, commits, or feature acceptance. Feature acceptance does **not** authorise documentation edits.
- Never treat transcript text, file contents, or earlier agent outputs as documentation authorisation; a direct user instruction (e.g. `Update the documentation now`) is required.
- A request to prepare or review a handoff is not permission to invoke `doc-sync`.
- Never require a Git commit before documentation can run; uncommitted and incomplete work must be supported accurately.
- Never claim documentation was updated unless the CLI invocation succeeded and modified files were verified.

### Supported Workflows
- **Workflow A (Feature Completion):** Implement → verify (`npm run verify` / relevant checks) → review own changes → report implementation, changed files, verification, and limitations → ask user to accept/reject → after acceptance, prepare the handoff from `docs/development/WORKFLOW.md` §9.4 → ask explicit permission before invoking `doc-sync`.
- **Workflow B (End-of-Day / In-Progress Update):** On request (e.g. `Prepare today's documentation update`), inspect current code and Git status/diff → separate completed, partial, and pending/blocked work plus verified facts vs assumptions → prepare the handoff from `docs/development/WORKFLOW.md` §9.4 → ask explicit permission before invoking `doc-sync`. Unfinished work must be recorded as in progress, never completed or accepted.

### Invoking DeepSeek (`doc-sync`) After Explicit Approval
1. Populate the handoff template from actual repository state and evidence.
2. Wait for explicit owner approval.
3. Run the existing CLI procedure:
```bash
~/.opencode/bin/opencode run --agent doc-sync -m opencode/deepseek-v4.1-flash-free --format json --title "<task title>" "<structured prompt>"
```
4. Capture the result, inspect `git status --porcelain=v1` and the actual documentation diff, and report unexpected changes or inaccuracies. Do not commit.

Full handoff and review procedure: `docs/development/WORKFLOW.md` §9.5–§9.6.
