# Workflow Efficiency Audit — Tamil Quran App

**Date:** 19 November 2026
**Auditor:** OpenCode (AI agent), at the owner's request
**Scope:** documentation, prompts, changelog/state, visual references, testing and
agent collaboration. No application code was changed.
**Status:** **Superseded (14 December 2026).** Most P0 recommendations were
adopted; the remaining harness work is now defined by `AGENTS.md` and
`.opencode/skills/`. Retained as historical evidence only — do not route to it
for current guidance, and do not cite its measurements (they predate the native
module, audio streaming and the current documentation split).

---

## How to read this report

Every claim is labelled so it can be challenged:

| Label | Meaning |
|---|---|
| **Verified** | Checked directly in this repository during the audit (file, line or command named). |
| **Git finding** | Derived from `git log`, `git status` or a diff. |
| **External** | Published practice or documentation outside this repository, with the source named. |
| **Deduction** | My inference from verified facts; not directly measured. |
| **Estimate** | A rough effort or saving. Never a measurement. |
| **Unknown** | Could not be verified in this environment. |

The audit was read-only. The only file created is this report. Nothing was
committed, no branch changed, no package installed, and `mockup/`,
`docs/architecture/sources/` and the application source were not modified.

---

## 1. Executive summary

**The code discipline is not the problem. The documentation contract is.**

This repository is a small, pre-release, single-app prototype: 49 source files,
7,654 lines of TypeScript/TSX, 12 commits and no users yet (**Verified**). Its
code rules are unusually good: strict typing, token-driven design, explicit mock
disclosures, append-only ADRs and honest scope boundaries. The friction comes
from a process that treats **every change as if it were a release**.

The strongest evidence:

1. **Documentation is comparable in volume to the source tree.** 4,435 lines /
   29,083 words of Markdown across the active docs and prompts, against 7,654
   lines of source (**Verified**, `wc`). That is 58% of the source line count,
   with a similar word volume. Only about 2,558 of those lines are normative;
   the rest is changelog, historical research and prompts.
2. **The mandatory read-before-work set is 1,563 lines** (`AGENTS.md`,
   `requirements.md`, `PROJECT_STATE.md`, `DECISIONS.md`, `WORKFLOW.md`)
   (**Verified**). That is roughly 15,000–25,000 tokens before an agent edits a
   divider (**Estimate**). The task prompts add their own reading lists.
3. **The finish checklist requires documentation on every change.** `AGENTS.md`
   §8 mandates `CHANGELOG.md`, conditionally `PROJECT_STATE.md`, and device
   screenshots for affected screens (**Verified**, `AGENTS.md:335-341`;
   `WORKFLOW.md:200-202`). The prompts repeat the same requirement.
4. **The state documents are already stale.** `PROJECT_STATE.md` says the branch
   is `feature/home-screen` and PR #1 is open, while the actual branch is
   `feature/surah-reader-screen` and PR #1 was merged in `b17dbbc` (**Verified**,
   `PROJECT_STATE.md:6-7`; `git log`, `git branch`). The same file says no
   device was attached on 19 Nov, yet the reader was verified on the emulator
   that day (**Verified**, `PROJECT_STATE.md:118-120`; `adb` in the preceding
   task).
5. **The changelog duplicates Git and itself.** `CHANGELOG.md` has no releases,
   196 lines, **three separate `### Changed` sections** under `[Unreleased]`,
   plus `Verified` and `Known limitations` sections that duplicate
   `PROJECT_STATE.md` and the Git history (**Verified**, `CHANGELOG.md:9-196`).
6. **Six prompts repeat the same instructions.** Every prompt re-lists required
   reading, hard constraints and a definition of done already present in
   `AGENTS.md`; at least one (`02`) is partly completed and still describes the
   completed content-layer work as future (**Verified**, `prompts/01`–`06`).
7. **There is no automated test suite and no CI.** No `test` script, no Jest
   config, no test files, no `.github/` workflows, no configured hooks
   (**Verified**).
   `TESTING.md` is a good manual plan, but every verification is manual or
   agent-reported, so agents compensate by updating prose.

**Recommendation in one sentence:** keep Git as the change log, ADRs for
*why*, one short state file for *where we are*, tests and CI for *proof*, the
screen spec for *behaviour*, a milestone changelog for *releases*, screenshots
only for meaningful visual changes, and a ~150-line `AGENTS.md` as the router.

If the P0 items in §12 are adopted, a small UI change would go from "code +
changelog + state + screenshot index" to "code + typecheck/lint + one visual
check + one commit". That is an estimated 70–85% reduction in documentation
work per small change (**Estimate**), without removing any architectural
knowledge.

---

## 2. Current workflow assessment

### 2.1 Where the project actually is

| Fact | Value | Evidence |
|---|---|---|
| Stage | Pre-release, offline-reader milestone, no users | **Verified** (`README.md:6-10`, `PROJECT_STATE.md`) |
| Branch / HEAD | `feature/surah-reader-screen` / `0ccddfd` | **Verified** (`git branch`, `git log`) |
| Working tree | Clean after the last two commits | **Verified** (`git status`) |
| Commits | 12 | **Verified** (`git rev-list --count HEAD`) |
| Source size | 49 files, 7,654 lines | **Verified** (`git ls-files`, `wc`) |
| Documentation | 18 measured docs/prompts, 4,435 lines | **Verified** (`wc`) |
| Tests | None | **Verified** (no test files/config; no `test` script) |
| CI | None | **Verified** (no `.github/`) |
| Native build | Warm 8–22 s; first build 34 min | **Verified** (`PROJECT_STATE.md:148-176`) |
| Device | Android 14 emulator, 1080×2400 | **Verified** (`adb` in the preceding task) |

This stage matters. A prototype with one owner and AI agents does not need the
documentation overhead of a regulated release, but it does need enough
continuity that a different agent can resume safely. The right target is
"minimum durable knowledge", not "maximum documentation".

### 2.2 How a change currently flows

```text
read AGENTS + requirements + PROJECT_STATE + DECISIONS + WORKFLOW (+ prompt)
  → change code
  → typecheck + lint
  → run Android, inspect light/dark/320 dp
  → capture screenshots into latest/ (and history/ if meaningful)
  → update CHANGELOG always
  → update PROJECT_STATE if capability changed
  → update SCREEN_SPEC if behaviour changed
  → update TESTING/plan if relevant
  → report what is real/mocked/blocked
```

**Verified** from `AGENTS.md:335-341`, `WORKFLOW.md:184-202`,
`WORKFLOW.md:298-316`, and the six prompts.

### 2.3 What is genuinely good and should be preserved

- **Content integrity rules are precise** (`AGENTS.md` §4.1). This is the most
  important part of the repository and should not be diluted.
- **ADR discipline is already professional**: append-only, statuses, owner
  approval markers, superseded decisions kept for history (`DECISIONS.md:329-335`).
- **Scope boundaries are explicit and honest** (`requirements.md` §2,
  `DECISIONS.md` pending table, in-UI mock labels).
- **The code is small and typed**, with a clear feature-first structure and
  tokens. There is no accidental complexity to undo.
- **Build performance work is documented with measurements** and operational
  rules (Metro for JS, avoid unnecessary `npm install`).
- **The repository is not over-tooled**: no monorepo tooling, no state library,
  no UI kit, no Storybook. That should stay true.
- **Recent commits already use `feat:`, `fix:`, `docs:` prefixes**
  (**Git finding**), which makes changelog automation realistic.

### 2.4 What currently costs time

| Cost | Evidence | Who pays |
|---|---|---|
| Reading ~1,563 lines before routine work | **Verified** read set | Every agent, every session |
| Changelog entry on every change | `AGENTS.md:341`, `WORKFLOW.md:200` | Every change |
| State update whenever a capability changes | `AGENTS.md:340` | Every feature/UX change |
| Screenshot capture for every affected screen | `AGENTS.md:338-339` | Every UI change |
| Screen-spec update for behaviour changes | `WORKFLOW.md:200-201` | Medium changes |
| Repeating constraints across six prompts | `prompts/*` | Every agent, every prompt |
| Prose verification that duplicates commands | `CHANGELOG.md:143-161`, `PROJECT_STATE.md:104-137` | Every QA pass |
| Manually keeping branch/PR/device facts current | `PROJECT_STATE.md:6-7,118-120` | Every session |

The last row is the clearest symptom: state that must be true *now* is stored in
a long document updated by hand. Git and the device already know these facts.
When a hand-maintained fact goes stale within a day, the document is not
providing continuity; it is providing false confidence.

---

## 3. Documentation inefficiencies

### 3.1 Inventory and verdict

Line counts are **Verified** (`wc`). "Update trigger" is the proposed rule, not
the current one.

| Document | Lines | Actual role | Current update frequency | Verdict |
|---|---:|---|---|---|
| `AGENTS.md` | 342 | Agent operating rules + visual workflow | occasionally | **Trim to ~150**, keep as router |
| `requirements.md` | 282 | Product scope, FR/NFR, acceptance | milestone | Keep, remove duplicated pending decisions |
| `PROJECT_STATE.md` | 274 | Handover + status + history + build + issues | every capability change | **Shrink to ≤60**, milestone/session end only |
| `README.md` | 186 | Human onboarding | occasionally | Keep, link status instead of duplicating it |
| `CHANGELOG.md` | 196 | Change history + verification + limitations | every change | **Generate at milestones**; remove Verified/limitations |
| `DECISIONS.md` | 335 | ADR log + pending decisions | on decisions | Keep; canonical decision source |
| `TECHNOLOGY_EVALUATION.md` | 558 | Historical research and alternatives | never now | **Archive**; decisions already extracted |
| `IMPLEMENTATION_PLAN.md` | 208 | Phase roadmap | milestone | Keep, update only on scope change |
| `SCREEN_SPEC.md` | 419 | Screen behaviour | behaviour change | Keep, canonical behaviour source |
| `TESTING.md` | 182 | QA matrix and test plan | rarely | Keep; merge command list with workflow |
| `WORKFLOW.md` | 330 | Environment + change loop + review checklist | occasionally | **Merge/trim** with TESTING and AGENTS |
| `BUILD_PERFORMANCE_ANALYSIS.md` | 514 | One-off measurement | never | **Archive**; keep summary + rules |
| `prompts/*.md` (6) | 609 | Task specs | per task | **Slim**, add status, deduplicate |
| `docs/architecture/sources/*` | ~32 KB | Original brief and AI opinions | never | Keep as historical archive |

### 3.2 Overlapping sources of truth

**Verified** examples:

| Fact | Where it appears | Problem |
|---|---|---|
| What works / what is mocked | `README.md:39-53`, `PROJECT_STATE.md:23-61`, `CHANGELOG.md:163-186` | Three lists drift independently |
| Screen behaviour | `requirements.md` §3, `SCREEN_SPEC.md`, `README.md:39-53` | Requirements/README should point to the spec |
| Verification results | `PROJECT_STATE.md:104-137`, `CHANGELOG.md:143-161`, `TESTING.md` | Same commands recorded in prose twice |
| Pending decisions | `requirements.md` §7, `DECISIONS.md:305-326`, `PROJECT_STATE.md:224-239` | Requirements says it "mirrors" DECISIONS, then duplicates it |
| Change procedure | `AGENTS.md` §8, `WORKFLOW.md` §3/§8, `prompts/01,02,03,04,05,06` | Six overlapping finish checklists |
| Visual reference mapping | `AGENTS.md` §7.3, `mockup/development_screenshots/README.md` | The screenshot README points back to AGENTS; mapping should live with the images |

Overlap is not automatically waste. README, requirements and screen spec serve
different readers. The waste is in **facts that change** being copied into
places that are not updated together. Stable facts can be repeated; volatile
facts need one owner.

### 3.3 Stale-in-a-day evidence

- `PROJECT_STATE.md:6-7` names `feature/home-screen` and an open PR #1; the
  current branch is `feature/surah-reader-screen` and the PR is merged
  (**Verified**).
- `PROJECT_STATE.md:118-120` says no device was attached on 19 Nov; the reader
  was visually verified on the emulator that day (**Verified** in this session).
- `CHANGELOG.md` has three `### Changed` headings under `[Unreleased]`
  (`:11`, `:68`, `:117`) and mixes release notes with QA evidence.
- `IMPLEMENTATION_PLAN.md:13` calls Phase 0 "current" while Phase 1 content is
  already delivered (`:50-54`).
- `prompts/02-content-data-layer.md` tells an agent to "replace the mock content
  layer", but the SQLite content layer already exists (**Verified**,
  `PROJECT_STATE.md:87-89`).

**Deduction:** the documents are not stale because agents are careless. They
are stale because the process requires editing too many documents, too often,
for facts that change independently. Reducing the number of manual edits is
more reliable than asking agents to try harder.

### 3.4 Historical material should be archived, not deleted

- `docs/architecture/sources/` contains the original brief and external AI
  opinions. It explains *why* the stack was chosen; it is not active guidance.
- `TECHNOLOGY_EVALUATION.md` is a dated research record. Its decisions are
  already in `DECISIONS.md`; keeping both active invites divergence.
- `BUILD_PERFORMANCE_ANALYSIS.md` is a one-off investigation. The operational
  rules (ABIs, workers, Metro vs rebuild) already appear in `WORKFLOW.md` §2 and
  `PROJECT_STATE.md` §6.
- `mockup/original/`, `legacy_reference/` and `development_screenshots/history/`
  are provenance. Preserve them.

**Recommendation:** create `docs/archive/` (or add an explicit "Historical"
header) and move research records there **only after** confirming the ADRs
capture every binding decision. Do not rewrite or delete them, and do not move
them as part of an unrelated change.

---

## 4. Prompt-management assessment

### 4.1 Inventory

| Prompt | Purpose | Relevance today | Main issue | Action |
|---|---|---|---|---|
| `01-ui-refinement.md` | UI polish without new capability | Active | Repeats constraints; mandates changelog | Keep, slim, reference AGENTS |
| `02-content-data-layer.md` | Verified content + data layer | **Partly done** | Describes completed work as future | Split into "done" + remaining (manifest, persistence) or archive |
| `03-prayer-qibla-integration.md` | Real prayer/Qibla | Future, blocked by P-07 | Six-file reading list | Keep gated; slim |
| `04-audio-recitation.md` | Real audio | Future, blocked by P-03 | Six-file reading list | Keep gated; slim |
| `05-ai-recitation-feedback.md` | Measured AI POC | Future, blocked by P-10 | Long; duplicates constraints | Keep gated; slim |
| `06-qa-and-handover.md` | Session QA + handover | Active | Duplicates AGENTS/WORKFLOW finish rules | Replace with verify script + handover template |

### 4.2 Findings

1. **Every prompt re-teaches the project.** All six list `AGENTS.md`,
   `requirements.md` and `PROJECT_STATE.md`; several add `DECISIONS.md`,
   `TECHNOLOGY_EVALUATION.md`, `SCREEN_SPEC.md`, `TESTING.md` and
   `IMPLEMENTATION_PLAN.md` (**Verified**). The lists are not wrong, but they
   are a second, drifting copy of "what to read".
2. **Constraints are duplicated.** "Do not add backend/audio/AI", "never invent
   scripture", "update CHANGELOG", "typecheck/lint" appear in prompts and in
   `AGENTS.md`/`WORKFLOW.md`. If a rule changes, it must be changed in seven
   places.
3. **Prompts encode point-in-time state.** Prompt 02 is the clearest case: it
   was written before the SQLite layer existed. Prompts should encode a task
   contract, not a snapshot of the repository.
4. **There is no status metadata.** A reader cannot tell whether a prompt is
   ready to execute, blocked, or already completed without reading the whole
   file and cross-checking `DECISIONS.md`.
5. **The prompts are not agent-specific, which is good.** They are plain
   Markdown and can be pasted into OpenCode, Codex, Antigravity or any other
   agent. That portability should be preserved.

### 4.3 Recommended prompt model

Keep prompts as **thin task specifications**, one per deliverable type:

```markdown
# Task: <name>
Status: active | blocked (P-xx) | completed
Prerequisites: <decision IDs, not file lists>
Read: AGENTS.md, PROJECT_STATE.md, <the one domain doc>
Done when: <3-6 verifiable conditions>
Verify: <commands + manual checks specific to this task>
```

- Remove the shared reading list and hard constraints; point to `AGENTS.md`.
- Put only task-specific gates in the prompt (e.g. "only after P-03 is
  resolved", "licence text must be on file").
- Add `Status:` and `Last verified:` lines.
- Keep one canonical "definition of done" in `AGENTS.md`; prompts add only
  deltas.
- Update a prompt **when the task contract changes**, not every session.
- For completed work (02), mark it `completed` and link the commit/ADR, or
  replace it with the remaining sub-task.

**Multi-agent portability:** `AGENTS.md` is the shared contract. OpenCode reads
it automatically; Claude Code reads it when no `CLAUDE.md` exists (**External**,
Claude Code memory docs); Codex, Jules and others support the format
(**External**, agents.md). Avoid maintaining separate `CLAUDE.md`,
`.cursorrules` and similar copies. If a tool does not read `AGENTS.md`, add the
smallest possible adapter (for example a `CLAUDE.md` containing `@AGENTS.md`),
not a fork of the rules. Antigravity's support could not be verified from this
environment (**Unknown**).

---

## 5. Changelog and project-state assessment

### 5.1 What the current documents are doing

`CHANGELOG.md` is being used for four different jobs:

1. release notes (the legitimate job),
2. a duplicate of Git history,
3. a QA/verification record,
4. a known-limitations register.

`PROJECT_STATE.md` is being used for five:

1. current status,
2. handover,
3. architecture summary,
4. verification record,
5. issue tracker and next-step list.

That is why both are long and why both drift. Each job has a better owner.

### 5.2 Recommended ownership

| Information | Authoritative owner | Update trigger |
|---|---|---|
| What changed and why (code) | Git commits / PR | Every commit |
| Why an architectural choice was made | `DECISIONS.md` (ADR) | When a decision changes |
| What the app should do | `requirements.md` + `SCREEN_SPEC.md` | Scope or behaviour change |
| Where the project is now | `PROJECT_STATE.md` (short) | Milestone or agent handover |
| Proof that checks passed | CI + `npm run verify` output | Every push/PR |
| User-visible release history | `CHANGELOG.md` (generated) | Milestone/release |
| Known defects | Short issue table in `PROJECT_STATE.md` | When a defect appears/resolves |
| Agent task contract | `prompts/` or skills | When the task changes |

### 5.3 Changelog recommendation

**Stop editing `CHANGELOG.md` for individual changes.** Use Conventional
Commits (**External**, conventionalcommits.org) and generate the changelog at a
milestone or release with a tool such as `git-cliff` (**External**,
git-cliff.org). Recent commits already follow the convention, so adoption is
cheap.

Why this is appropriate here:

- There are no releases yet; a 196-line unreleased changelog adds no user value.
- Commit bodies can carry the "what/why" detail, where it is attached to the
  diff and reviewed.
- A generated changelog cannot drift from history.
- The `Verified` and `Known limitations` sections should move to CI output and
  `PROJECT_STATE.md` respectively.

Keep a short `[Unreleased]` section only if the owner wants a curated
human-readable summary before a release. Even then, it should be written once at
milestone close, not per change.

### 5.4 Project-state recommendation

Replace the 274-line document with a **≤60-line current-state file** plus links.
It should contain only what an incoming agent cannot derive quickly:

```markdown
# Project State
Updated: 2026-11-19 · Commit: 0ccddfd · Branch: feature/surah-reader-screen
Milestone: Phase 1 (offline reading) — content done; persistence/QA partial

## Works
- 114 surahs / 6,236 ayahs from bundled SQLite (Tanzil + tamil_omar)
- Reader modes, font sizing, theme persistence, offline search

## Mocked (labelled in UI)
- Prayer times, Qibla bearing, audio dock, reciter audio

## Blocked
- P-03 audio rights · P-07 prayer method · P-08 persistence scope

## Known defects
- K-12 hardware back · K-14 Arabic search · K-15 reader deep link
- K-16 DB replacement · K-17 DB manifest (full table: docs/... if needed)

## Verification
- 2026-11-19: typecheck, lint pass; reader inspected light/dark/320 dp on
  Android 14 emulator. No CI yet.

## Next
1. Fix reader deep link (K-15)
2. Add DB manifest/checksum (K-17)
```

Everything else (history, build measurements, full issue details) belongs in
Git, `CHANGELOG.md`, `BUILD_PERFORMANCE_ANALYSIS.md` or a linked issue list.

**When to update it:** at a milestone boundary, when a blocker/decision
changes, or at the end of a session that leaves the project in a new state. Not
for a colour, spacing or copy change.

---

## 6. Mockup and visual-reference assessment

### 6.1 Inventory

| Location | Contents | Role | Clarity |
|---|---|---|---|
| `mockup/original/` | 19 JPGs, generic `Mock_ui_N.jpg`, plus `Mock_ui_20.zip` | Primary identity reference (TNTJ-style) | **Low**: no screen mapping, names are opaque |
| `mockup/stitch_redesign/` | 9 screen folders with `screen.png` + `code.html`, plus `serene_devotional_manuscript/DESIGN.md` | Secondary visual direction | **High**: folder per screen |
| `mockup/legacy_reference/` | 2 files | Historical reference | **Low**: not mapped, documented only as archival |
| `mockup/development_screenshots/latest/` | 5 PNGs | Current app captures | **Medium**: mostly follows naming; one stray file |
| `mockup/development_screenshots/history/` | 3 PNGs + `.gitkeep` | Before/after evidence | **High** for its purpose |

**Verified** by directory listing and `mockup/development_screenshots/README.md`.

### 6.2 Findings

1. **The index exists but lives in the wrong place.** `AGENTS.md` §7.3 (~22
   lines) maps screens to reference folders. Agents only need it for UI work,
   yet every session loads it as part of `AGENTS.md`. It belongs in
   `mockup/README.md`, with `AGENTS.md` linking to it.
2. **The primary reference cannot be resolved by name.** An agent told to
   "match the Home design" must open 20 numbered JPGs to find it. That is a
   direct time cost and a source of wrong-reference mistakes.
3. **`legacy_reference` has no stated role** beyond "archival" in `AGENTS.md`.
   One sentence in the visual index would prevent accidental use.
4. **The screenshot workflow is manual.** Capture is an `adb` command copied
   from `AGENTS.md` §7.4; naming is manual; comparison is human. It works, but
   it is repeated work.
5. **History is useful but should be selectively kept.** Three meaningful
   before/after captures are fine. Keeping a history copy for every trivial
   change would become noise.
6. **There is no automated visual comparison.** That is acceptable at this
   stage; pixel diffing a font-heavy Tamil/Arabic UI is noisy.

### 6.3 Recommendation

- Add `mockup/README.md` containing: folder purpose, primary vs secondary vs
  archival, a screen → reference table, and the current screenshot naming rule.
  Move §7.3 there and leave a one-line pointer in `AGENTS.md`.
- Do a **one-time annotation pass** over `mockup/original/`: add a table row
  mapping each `Mock_ui_N.jpg` to a screen (view the images; do not infer from
  filenames). If an image maps to no screen, mark it "unused reference".
- Keep `latest/` and `history/`; require history copies only when a before/after
  comparison is meaningful (the current README already says this).
- Rename or explicitly classify `Screenshot_1795076852.png`; the README already
  admits it is out of convention.
- Add `scripts/screenshot.sh <screen> <theme>` that checks `adb devices`,
  captures, and writes the conventional filename. This is a small, low-risk
  automation.
- Defer pixel-diff automation until Maestro flows exist and screens are
  deterministic. Use screenshots as evidence, not as a merge gate, until then.

---

## 7. Testing and development bottlenecks

### 7.1 Highest-impact problems

| # | Problem | Evidence | Impact | Fix | Effort |
|---|---|---|---|---|---|
| 1 | No automated tests | No test files/config/script (**Verified**) | Logic regressions rely on manual emulator checks | Jest + RNTL for pure logic; later Maestro | 4–8 h **Estimate** |
| 2 | No CI | No `.github/` (**Verified**) | Checks depend on agent discipline; no shared evidence | GitHub Actions: install, typecheck, lint, test, export | 2–4 h **Estimate** |
| 3 | Manual 20-step QA on every relevant change | `TESTING.md` §3 | Repeated emulator navigation and screenshotting | Keep the matrix for release; run a short smoke for changes | Process change |
| 4 | Agents read 1,563 lines before work | `AGENTS.md`, `PROJECT_STATE.md`, etc. | Context cost and slower starts | Trim/router docs | 1–2 h **Estimate** |
| 5 | Rebuild vs Metro ambiguity | `WORKFLOW.md` §2 explains both | Unnecessary native builds | Put a 3-line decision table at the top of AGENTS | 15 min |
| 6 | Screenshot capture is manual | `AGENTS.md` §7.4 | Repeated adb/naming work | `scripts/screenshot.sh` | 1–2 h **Estimate** |
| 7 | Verification duplicated in prose | `PROJECT_STATE.md:104-137`, `CHANGELOG.md:143-161` | Agents rewrite evidence by hand | CI + one-line verification in state | Included in #2 |
| 8 | No DB manifest/checksum | K-17 (**Verified**) | Content provenance not reproducible | Build-time manifest + `db:verify` | 4–6 h **Estimate** |

### 7.2 On tests: what is worth testing first

Do not start with snapshot tests. The highest-value targets are pure logic that
is currently entangled with the UI:

1. `quranRepository` mapping/validation (surah count, ayah count, unique keys).
2. Search query normalisation (K-14) and result shaping.
3. Prayer-time formatting and Qibla bearing maths (once real logic exists).
4. Bookmark/reading-mode state reducers.
5. Content manifest/checksum validation.

`jest-expo` and `@testing-library/react-native` are the documented Expo path
(**External**, Expo unit-testing docs). The project already plans this in
`TESTING.md` §8; the missing piece is execution. Note that testing libraries are
dev dependencies and `TESTING.md:151` currently requires owner approval, which is
reasonable.

### 7.3 On end-to-end tests

Maestro is the Expo-recommended path for E2E and can run locally or in Expo
Workflows (**External**, Expo E2E docs). It is a good fit for the 20-step smoke
test later, but it is **P2**: the flows need stable test IDs and the app still
has known navigation defects (K-12, K-15). Writing E2E first would encode
current bugs.

### 7.4 On build speed

The build is not the bottleneck. Warm builds are 8–22 s and the first build cost
was a one-time toolchain download/compile (**Verified**,
`PROJECT_STATE.md:148-176`). Do not add caching services or restructure the
build. The only useful change is making the "JS-only vs native" decision
impossible to miss.

---

## 8. Comparison with professional AI-assisted development practices

The table separates **established practice** (external, verifiable) from **my
recommendation** for this project.

| Practice | Status | Evidence | Fit here | Recommendation |
|---|---|---|---|---|
| `AGENTS.md` as the agent contract | Established | agents.md: 60k+ projects; OpenCode loads it; Claude Code reads it when no `CLAUDE.md` | Already used | Keep, trim to ~150 lines, make it the router |
| Tool-specific instruction files (`CLAUDE.md`, `.cursorrules`) | Established but fragmented | Claude Code memory docs | Not needed if `AGENTS.md` is read | Avoid duplicate copies; add a thin adapter only if a tool requires it |
| Nested/path-scoped instructions | Established | OpenCode nearest-file loading; Claude Code rules/skills | One app, small tree | Not needed now; use only if the repo grows |
| Auto memory (agent-written notes) | Established | Claude Code auto memory | Useful for personal preferences, not repo facts | Do not rely on it for project truth; keep facts in Git/state |
| ADRs | Established | adr.github.io (Nygard, 2011) | Already excellent | Keep `DECISIONS.md`; no tooling needed |
| Conventional Commits | Established | conventionalcommits.org | Partly adopted | Adopt fully; enables automation |
| Generated changelog | Established | git-cliff docs | Strong fit | Generate at milestones; stop per-change edits |
| CI on every push/PR | Established | GitHub Actions; Expo CI guidance | Missing; currently out of declared scope | Add after owner approves the scope change |
| Unit tests (Jest/RNTL) | Established | Expo docs | Missing | Add for pure logic first |
| E2E (Maestro/Detox) | Established | Expo recommends Maestro for E2E | Useful later | Defer until navigation bugs are fixed |
| PR review + CI as the quality gate | Established | GitHub flow | Repo is public; PRs used once | Use for features, not for one-line fixes |
| Docs site / generated API docs | Established but heavy | — | Not justified | Reject |
| Storybook/visual regression suite | Established in large UI teams | — | Overkill for 11 screens | Reject for now |
| Monorepo tools (Nx/Turborepo) | Established in monorepos | — | Single app | Reject |
| EAS Workflows | Established Expo service | Expo Workflows docs | No EAS project; CI/CD out of scope | Defer until release scope opens |

**Important distinction:** the industry does *not* standardise on "update five
documents per commit". Mature teams standardise on **one change record**
(commit/PR), **one decision log**, **one current-state source**, and **automated
evidence**. This project already has the first two; it is over-producing the
third and under-producing the fourth.

---

## 9. Recommended simplified documentation architecture

### 9.1 Current vs proposed

**Current (simplified):**

```text
AGENTS.md                     operating rules + visual workflow (342)
requirements.md               scope + FR/NFR + duplicated pending decisions
PROJECT_STATE.md              state + history + verification + issues (274)
README.md                     onboarding + duplicated status
CHANGELOG.md                  changes + verification + limitations (196)
docs/
  architecture/
    DECISIONS.md              ADR log + pending table
    TECHNOLOGY_EVALUATION.md  research (558)
    sources/                  historical input
  development/
    IMPLEMENTATION_PLAN.md    roadmap
    SCREEN_SPEC.md            screen behaviour
    TESTING.md                QA plan
    WORKFLOW.md               environment + loop + checklist
  performance/
    BUILD_PERFORMANCE_ANALYSIS.md  one-off study (514)
prompts/                      6 overlapping task specs
mockup/                       references + screenshots (no index file)
```

**Proposed:**

```text
AGENTS.md                     ~150 lines: commands, boundaries, conventions,
                              change protocol, doc map ("read only what you need")
README.md                     human onboarding and quick start
PROJECT_STATE.md              ≤60 lines: current milestone, works/mocked,
                              blockers, known defects, last verification, next
CHANGELOG.md                  generated at milestones from conventional commits
docs/
  architecture/
    DECISIONS.md              ADR log (single decision source)
  development/
    SCREEN_SPEC.md            canonical screen behaviour
    WORKFLOW.md               environment + change loop + verification commands
    TESTING.md                QA matrix + test plan (single QA source)
    IMPLEMENTATION_PLAN.md    milestone roadmap
    WORKFLOW_EFFICIENCY_AUDIT.md   this report (archive when acted on)
  archive/
    TECHNOLOGY_EVALUATION.md  historical research (linked from ADRs)
    BUILD_PERFORMANCE_ANALYSIS.md
    sources/                  original brief and AI opinions
prompts/                      thin task specs with status; one per deliverable
mockup/
  README.md                   visual index: purpose, primary/secondary/archive,
                              screen → reference table, capture naming
  original/ stitch_redesign/ legacy_reference/ development_screenshots/
```

### 9.2 Disposition table

| Document | Keep | Trim | Merge | Archive | Generate |
|---|---|---|---|---|---|
| `AGENTS.md` | ✔ | to ~150 lines | absorb prompt finish rules | | |
| `requirements.md` | ✔ | remove pending-decision duplication | | | |
| `PROJECT_STATE.md` | ✔ | to ≤60 lines | | | facts from Git/CI |
| `README.md` | ✔ | status list → link | | | |
| `CHANGELOG.md` | ✔ | | | | at milestones |
| `DECISIONS.md` | ✔ | | | | |
| `SCREEN_SPEC.md` | ✔ | | | | |
| `WORKFLOW.md` | ✔ | duplicate checklist | QA commands ↔ TESTING | | |
| `TESTING.md` | ✔ | | QA matrix stays here | | test results from CI |
| `IMPLEMENTATION_PLAN.md` | ✔ | completed detail | | | |
| `TECHNOLOGY_EVALUATION.md` | | | | ✔ | |
| `BUILD_PERFORMANCE_ANALYSIS.md` | | | | ✔ | |
| `sources/` | | | | ✔ | |
| `prompts/` | ✔ | shared rules | | completed tasks | status headers |
| `mockup/README.md` | new | | visual mapping | | |

### 9.3 One owner per fact

| Fact | Single owner | Everyone else links |
|---|---|---|
| Scope and acceptance | `requirements.md` | README, plan |
| Screen behaviour | `SCREEN_SPEC.md` | README |
| Architectural why | `DECISIONS.md` | requirements, audit |
| Current status | `PROJECT_STATE.md` | README, handover |
| Release history | `CHANGELOG.md` | README |
| Test procedure | `TESTING.md` | WORKFLOW |
| Commands and conventions | `AGENTS.md` | WORKFLOW |
| Build environment | `WORKFLOW.md` §2 | README |
| Visual references | `mockup/README.md` | AGENTS |
| Task contract | `prompts/<task>.md` | — |

### 9.4 Why this is better, not just smaller

- **Fewer edits per change:** only the owner of a changed fact is touched.
- **Less context per session:** routine work reads ~250 lines instead of 1,563.
- **Less drift:** volatile facts (branch, commit, test output) come from tools.
- **Better handover:** a short state file is more likely to be accurate than a
  long one.
- **Preserved knowledge:** nothing is deleted; historical research moves to an
  archive and ADRs remain the decision record.

### 9.5 Migration caution

This audit deliberately does **not** move or rewrite anything. If the owner
approves the structure, migrate in small steps:

1. Create `mockup/README.md` and move the visual mapping.
2. Trim `AGENTS.md` and `PROJECT_STATE.md` (move, don't delete content).
3. Add the `verify` script and CI.
4. Archive research docs once ADRs are confirmed complete.
5. Consolidate prompts.

Each step is independently reversible and reviewable.

---

## 10. Recommended workflow for each change category

### 10.1 Summary

| Scenario | Required docs | Optional docs | Required testing | Git | State update |
|---|---|---|---|---|---|
| A. Small UI adjustment | none (report in commit body) | screenshot if visual | typecheck + lint + visual light/dark | one small commit | No |
| B. Feature | SCREEN_SPEC if behaviour; ADR if architecture | requirements if scope; plan if milestone | typecheck/lint + tests + device check | branch/PR | Yes, if capability changes |
| C. Architectural change | ADR (+ supersede old); plan | SCREEN_SPEC if behaviour | tests + migration check | PR | Yes, link ADR |
| D. Bug fix | none for small fix; issue row if tracked | CHANGELOG at release | regression test + typecheck/lint | `fix:` commit | Only if known-issue list changes |
| E. Agent handover | short handover (state already current) | — | `npm run verify` | none | State only at milestone/real change |

### 10.2 Scenario A — small UI adjustment (colour, font size, spacing, divider)

**Minimum workflow**

1. Read `AGENTS.md` and the relevant screen/component. No need to re-read the
   full requirements or plan.
2. Change the token or component.
3. Run `npm run typecheck` and `npm run lint`.
4. If the change is visible, run the app and inspect light + dark (and 320 dp if
   layout-affecting). Capture a screenshot only if it is useful evidence or a
   before/after comparison.
5. Commit with a conventional message; put the reasoning and verification in
   the commit body.
6. Stop.

**Do not update:** `CHANGELOG.md`, `PROJECT_STATE.md`,
`IMPLEMENTATION_PLAN.md`, `TESTING.md`, screenshot history (unless the
comparison is meaningful), or prompts.

*This directly addresses the divider task: one 9-line code change should not
require a changelog entry, a state update, and three screenshot files.*

### 10.3 Scenario B — feature implementation

**Required**

- `SCREEN_SPEC.md` if user-visible behaviour changes.
- Tests for new logic (unit; integration if data layer; E2E later).
- `PROJECT_STATE.md`: only if the feature changes "what works" or "what is
  mocked".
- `DECISIONS.md`: only if a new architectural choice is made.
- A conventional commit/PR with verification output.

**Optional**

- `requirements.md`: only if scope/acceptance changes.
- `IMPLEMENTATION_PLAN.md`: only if the milestone or sequencing changes.
- `CHANGELOG.md`: at milestone close, not per commit.

### 10.4 Scenario C — architectural change (database, state, navigation, core dependency)

**Required**

- New ADR in `DECISIONS.md` (context, decision, consequences, revisit
  conditions); mark superseded ADRs.
- Update `IMPLEMENTATION_PLAN.md` if sequencing/entry criteria change.
- Tests and a migration/rollback note.
- `PROJECT_STATE.md`: one line linking the ADR if the current state changes.

**Optional**

- `SCREEN_SPEC.md` if the user-visible behaviour changes.
- `TECHNOLOGY_EVALUATION.md` only if the research record is still active;
  otherwise cite the archived version.

### 10.5 Scenario D — bug fix

**Required**

- A regression test when the bug is in testable logic; otherwise a documented
  reproduction in the PR/commit body.
- `typecheck` + `lint`; device check if UI-related.
- `fix:` commit.

**Optional**

- `CHANGELOG.md` at release if user-visible.
- `PROJECT_STATE.md` only if a known-issue ID is added/removed.
- No plan or testing-doc update.

### 10.6 Scenario E — agent handover

The next agent needs, in order:

1. `AGENTS.md` (how to work).
2. `PROJECT_STATE.md` (where we are, ≤60 lines).
3. The relevant ADR or screen spec for the task.
4. The task prompt/skill.
5. `git log`/`git status` if they need detail.

**Handover artifact (≤30 lines, in the session or PR, not a new long doc):**

```markdown
## Session handover — 2026-11-19
Changed: reader divider visibility (SurahReaderScreen.tsx)
Verified: typecheck, lint; emulator Android 14, light/dark/320 dp
Not verified: physical device; iOS
Blocked: none
Next: fix reader deep link (K-15)
Docs touched: none (no capability/behaviour change)
```

Commit bodies and PR descriptions are better handover storage than a permanent
document because they sit next to the diff.

---

## 11. Automation opportunities

| Activity | Current | Proposed | Tool | Trigger | Maintenance | Verdict |
|---|---|---|---|---|---|---|
| Changelog | Manual, per change | Generate from conventional commits | `git-cliff` | Milestone/release | Low (`cliff.toml`) | **Adopt (P2)** |
| Project state | Manual long doc | Short manual file + facts from Git/CI | `git`, script | Milestone/session | Low | **Adopt (P0)** |
| Tests | Manual only | Unit tests for logic | `jest-expo` + RNTL | Every change/CI | Medium | **Adopt (P1)** |
| CI | None | typecheck/lint/test/export | GitHub Actions | Push/PR | Low | **Adopt after scope approval (P1)** |
| Screenshots | Manual adb + naming | Scripted capture | shell + adb | UI changes | Low | **Adopt (P1)** |
| Visual comparison | Human | Optional image diff for key screens | Maestro + pixelmatch | Pre-release | Medium/high (flaky) | **Defer (P3)** |
| E2E smoke | Manual 20 steps | 5–8 Maestro flows | Maestro | Pre-release/nightly | Medium | **Defer (P2)** |
| ADRs | Manual | Manual | none | Decision change | None | **Keep manual** |
| Plan | Manual | Manual | none | Milestone | None | **Keep manual** |
| Handover | Long state doc | Short template + verify output | script | Session end | Low | **Adopt (P1)** |
| DB manifest | Manual/missing | Build-time manifest + check | Python | DB rebuild | Medium | **Adopt (P2)** |
| Docs site | None | None | — | — | High | **Reject** |

**Automation rule:** automate something only if it removes a repeated manual
step and fails loudly. Do not auto-generate prose status; it will be wrong in a
different way than manual prose.

### 11.1 A minimal `verify` script

Add one script, used by humans, agents and CI:

```json
"verify": "npm run typecheck && npm run lint && npm test"
```

Later add `&& npx expo export --platform android` for release checks, not for
every small change.

### 11.2 A minimal state/handover helper

A script can print the volatile facts so they are never hand-copied:

```bash
git branch --show-current
git log -1 --format='%h %s'
git status --short
npm run verify
```

The short state file then records only judgement (what works, what is blocked,
what is next), not facts the tools already know.

---

## 12. Prioritized implementation roadmap

### P0 — high impact, do immediately

**P0-1. Trim `AGENTS.md` to ~150 lines and make it a router**

- *Problem:* 342 lines loaded every session; contains visual workflow, code
  rules, scope, git policy and finish checklist; duplicated elsewhere.
- *Solution:* keep commands, hard boundaries, code conventions, git rules and a
  short "what to read for this task" table. Move the visual mapping to
  `mockup/README.md`; move the detailed finish checklist to one short section.
- *Benefit:* less context, fewer contradictions; agents still see every hard
  rule.
- *Effort:* 1–2 h (**Estimate**).
- *Risk:* dropping a subtle rule. Mitigate by moving text, not deleting it, and
  reviewing the diff.

**P0-2. Stop per-change documentation**

- *Problem:* `AGENTS.md` §8 and `WORKFLOW.md` §3 require changelog + state +
  screenshots for small changes.
- *Solution:* change the rule to: small UI/copy change → code + typecheck/lint +
  visual check + commit body. Changelog only at milestones. State only when a
  capability/blocker changes. Screenshots only for meaningful visual evidence.
- *Benefit:* estimated 70–85% less doc work for small changes
  (**Estimate**); fewer stale edits.
- *Effort:* 30–60 min (**Estimate**).
- *Risk:* losing a useful record. The commit body and PR already hold it; the
  changelog is regenerated at milestones.

**P0-3. Shrink `PROJECT_STATE.md` to ≤60 lines**

- *Problem:* 274 lines mixing status, history, build data, issues and next steps;
  already stale.
- *Solution:* keep the minimal state example in §5.4; link to Git, ADRs and the
  issue table for detail.
- *Benefit:* faster onboarding, higher chance of accuracy.
- *Effort:* 1–2 h (**Estimate**).
- *Risk:* some detail becomes less visible. Keep a linked "known issues" section
  or a separate short issue table if needed.

**P0-4. Add a `verify` script and document it once**

- *Problem:* agents run different subsets of checks and then describe them in
  prose.
- *Solution:* `npm run verify` = typecheck + lint (+ tests when they exist).
  Document it in `AGENTS.md` and `TESTING.md` only.
- *Benefit:* one command, one evidence format.
- *Effort:* 15 min (**Estimate**).
- *Risk:* negligible.

### P1 — important, next 1–2 weeks

**P1-1. Add unit tests for pure logic**

- *Problem:* zero automated tests; repository/search/state logic is untested.
- *Solution:* `jest-expo` + RNTL, starting with content validation, search
  normalisation, state reducers and maths.
- *Benefit:* catches regressions without emulator loops; makes agent changes
  safer.
- *Effort:* 4–8 h for the first 8–12 tests (**Estimate**).
- *Risk:* setup time and native-module mocking. Keep tests focused on pure
  functions; avoid snapshot-heavy suites.

**P1-2. Add CI after owner approval**

- *Problem:* no shared evidence; `requirements.md` currently excludes CI/CD.
- *Solution:* a GitHub Actions workflow running `npm ci`, `typecheck`, `lint`,
  `test`, and (on PRs) `expo export`. This requires a scope amendment or an
  explicit owner decision.
- *Benefit:* removes manual verification prose and catches drift on every push.
- *Effort:* 2–4 h (**Estimate**).
- *Risk:* CI minutes and a new credential-free workflow; low. Android native
  builds are **not** recommended in CI yet (slow, signing not configured).

**P1-3. Consolidate workflow/testing guidance**

- *Problem:* `AGENTS.md` §8, `WORKFLOW.md` §3/§8 and `TESTING.md` repeat the
  checklist.
- *Solution:* `TESTING.md` owns the QA matrix; `WORKFLOW.md` owns commands and
  environment; `AGENTS.md` links both and states the finish rule once.
- *Benefit:* one place to change a check.
- *Effort:* 1–2 h (**Estimate**).
- *Risk:* low.

**P1-4. Prompt cleanup**

- *Problem:* six prompts repeat shared rules; prompt 02 is stale.
- *Solution:* add status/prerequisite headers, remove the shared reading list,
  point to `AGENTS.md`, mark 02 as partly complete, replace 06 with a handover
  template.
- *Benefit:* smaller prompts, less drift, clearer gating.
- *Effort:* 2–3 h (**Estimate**).
- *Risk:* a prompt may lose task-specific context; review one by one.

### P2 — useful, can wait

| Item | Problem | Solution | Benefit | Effort | Risk |
|---|---|---|---|---|---|
| Generated changelog | Manual entries duplicate Git and drift | `git-cliff` at milestone close | Zero hand-written history; consistent format | 1–2 h (**Estimate**) | Commit discipline required |
| Archive research docs | Old research looks active and competes with ADRs | Move `TECHNOLOGY_EVALUATION`, `BUILD_PERFORMANCE_ANALYSIS`, `sources/` to `docs/archive/` | Clearer active set; history preserved | ~1 h (**Estimate**) | Links need updating |
| Maestro E2E smoke | 20-step QA is manual | 5–8 flows for launch, reader, search, theme | Repeatable device evidence | 1–2 days (**Estimate**) | Flaky without test IDs; blocked by K-12/K-15 |
| DB manifest/checksum | K-17: provenance not reproducible | Build-time manifest + `db:verify` | Content integrity is testable | 4–6 h (**Estimate**) | Build-script changes need care |
| Screenshot script | Manual adb + naming | `scripts/screenshot.sh <screen> <theme>` | Removes repeated commands/typos | 1–2 h (**Estimate**) | Low |

### P3 — optional

| Item | Problem | Solution | Benefit | Effort | Risk |
|---|---|---|---|---|---|
| Visual diff | Human comparison only | Maestro screenshots + pixelmatch for key screens | Catches visual regressions | 1–2 days (**Estimate**) | Flaky with fonts/anti-aliasing |
| Auto handover | Session summary is manual | Script assembling git state + verify output | Faster, consistent handover | 2–4 h (**Estimate**) | Low value until CI exists |
| EAS Workflows | No release automation | Expo workflows for builds/E2E | Store-ready pipeline | Days (**Estimate**) | Requires scope change and account setup |
| Docs link checker | Links can rot silently | `lychee` or equivalent | Fewer broken references | 1 h (**Estimate**) | Extra tool to maintain |
| Per-directory `AGENTS.md` | Root file is large | Nested files if monorepo | Scoped context | Not now | Premature for one app |

### What not to do

- Do not add a docs site, Storybook, Nx/Turborepo, a state library or a second
  source of truth for status.
- Do not replace ADRs with a wiki.
- Do not auto-generate prose status.
- Do not gate every PR on pixel diffs.
- Do not add a `CLAUDE.md` copy of `AGENTS.md` unless a specific tool requires
  it; duplication will drift.

### Success measures (proposed)

| Measure | Current | Target |
|---|---|---|
| Mandatory read set before routine work | 1,563 lines | ≤250 lines |
| Doc files edited for a small UI change | 2–3 | 0–1 |
| Changelog edits per change | 1 | 0 (milestone only) |
| Automated tests | 0 | ≥10 pure-logic tests |
| CI checks on push | 0 | typecheck + lint + test |
| Time from task start to first code edit | not measured | shorter (qualitative) |

---

## Appendix A — Evidence log

Commands run (read-only): `git status`, `git branch`, `git log`, `git diff`,
`wc`, `find`, `grep`, `adb devices`, `adb shell wm size`, plus `webfetch` for
external references. `npm run typecheck` and `npm run lint` passed during the
preceding task; `npm run doctor` and `expo export` were not re-run for this
audit.

Key files inspected in full or in relevant sections:

- `AGENTS.md`, `requirements.md`, `PROJECT_STATE.md`, `README.md`,
  `CHANGELOG.md`
- `docs/architecture/DECISIONS.md`, `TECHNOLOGY_EVALUATION.md`
- `docs/development/WORKFLOW.md`, `TESTING.md`, `IMPLEMENTATION_PLAN.md`,
  `SCREEN_SPEC.md`
- `docs/performance/BUILD_PERFORMANCE_ANALYSIS.md`
- all six `prompts/*.md`
- `package.json`, `opencode.json`, `.gitignore`, `.easignore`,
  `plugins/withBuildPerformance.js`
- `mockup/` tree and `mockup/development_screenshots/README.md`
- `docs/architecture/sources/` file list and sizes

External sources consulted:

- agents.md (open `AGENTS.md` format; cross-agent support)
- OpenCode instructions docs (AGENTS.md discovery, `instructions` config)
- Claude Code memory docs (AGENTS.md support, <200-line guidance, rules/skills)
- conventionalcommits.org (Conventional Commits 1.0.0)
- git-cliff docs (generated changelogs)
- adr.github.io (ADR practice and history)
- Expo unit-testing docs (Jest, jest-expo, RNTL)
- Expo E2E docs (Maestro, Expo Workflows)

## Appendix B — Unknowns

1. **Antigravity instruction-file support** could not be verified. The report
   assumes it can consume `AGENTS.md` or a pasted prompt; confirm before relying
   on it.
2. **Actual time spent per document update** was not measured. All savings are
   estimates.
3. **Whether the owner uses GitHub PRs for all work** is unclear; only one PR is
   in the local history.
4. **Whether an Expo/EAS account exists** is unknown; no `eas.json` or project
   ID is present.
5. **Maestro compatibility with this SDK 58 build** was not tested.
6. **The mapping of `mockup/original/Mock_ui_*.jpg` to screens** requires a
   visual pass, which was not performed here.
7. **CI suitability** depends on the owner amending `requirements.md` §2.2,
   which currently excludes CI/CD.
8. **Physical-device status** is unknown; only the emulator was available.

## Appendix C — Proposed `AGENTS.md` outline (not a rewrite)

```text
1. Project in one paragraph
2. Commands (install, dev, verify, device, build/export)
3. Hard boundaries (content, licensing, scope, data)
4. Code and UI conventions (short; link to SCREEN_SPEC for behaviour)
5. Change protocol by size (small / feature / architecture / bug)
6. Git permissions
7. Visual verification in one paragraph; link mockup/README.md
8. What to read for this task (table, not a fixed list)
```

This keeps every binding rule while removing narrative that belongs in
`WORKFLOW.md`, `TESTING.md` or the ADRs.

---

*End of audit. No existing file was modified, no asset moved, and no git state
was changed.*
