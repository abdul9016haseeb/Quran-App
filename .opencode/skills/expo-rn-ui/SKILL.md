---
name: Expo React Native UI
description: Load when changing screens, navigation, theme tokens, fonts, Tamil copy, accessibility or SQLite reads under src/**. Not for Kotlin, Gradle, ABI or APK work.
---

# Expo / React Native UI

## Load only

`AGENTS.md` §2 and §4, the target file, and the one relevant
`docs/development/SCREEN_SPEC.md` section. Add `PROJECT_STATE.md` only if the
task depends on what is mocked. Do not read `TESTING.md`, `DECISIONS.md` or the
prompts unless the task is about evidence, an architectural choice or a specific
phase contract.

## Procedure

1. Read the screen/component and any shared primitive it already uses
   (`src/components/ui/`).
2. Check the `SCREEN_SPEC.md` section for the behaviour you are about to change;
   the spec wins over your assumption.
3. Prefer an existing token or primitive over a new one. A new shared primitive
   is justified only when two or more features use it.
4. Make the smallest diff that satisfies the task. One concern per change.
5. Add or update deterministic Jest tests for changed logic or component
   behaviour; assert behaviour, not snapshots.
6. Run `npm run verify` (typecheck + lint + Jest tests; 0 warnings).
7. Report what you changed, what you verified, and what you did not.

## Repo rules that are easy to break

- **Theme:** colours, spacing and font sizes come from `src/theme/tokens.ts`
  through `useAppTheme()`. No raw hex, no ad-hoc sizes in screens.
- **Text nodes:** Tamil and RTL Arabic are always separate `<Text>` nodes; Arabic
  needs `writingDirection: 'rtl'` and right alignment.
- **Navigation:** declare the route in `src/navigation/types.ts` before
  registering it in `RootNavigator.tsx` (or `MainTabs.tsx`).
- **Accessibility:** every interactive control gets a Tamil label/role and a
  ≥44×44 dp target. Do not remove existing labels.
- **Mock disclosure:** never remove or soften `SampleBadge` /
  `SAMPLE_DATA_LONG`. New placeholder data stays clearly non-Quranic.
- **Database:** read `assets/quran.db` through `src/data/quranRepository.ts`.
  Never edit the binary or its schema from a UI task.

## Verification

| Step | Command |
|---|---|
| Type + lint + JS tests | `npm run verify` |
| Tests only | `npm test` |
| Whitespace/diff hygiene | `git diff --check` |
| JS-only runtime | Metro (`npm start`) reload |

Never build an APK, run Gradle or launch an emulator for a `src/**` change. Visual
checks and device evidence happen only when the owner asks; say so explicitly in
the report instead of implying a device test.

## Pitfalls to prevent

- Editing `PROJECT_STATE.md`, `requirements.md`, `SCREEN_SPEC.md` or
  `TESTING.md` during feature work — prepare a handoff instead
  (`WORKFLOW.md` §9).
- Adding a dependency, UI kit, animation library or state library to solve a
  local problem.
- Rewriting a list/scroller or the reader layout for a styling fix.
- Hardcoding reader font sizes instead of using the preference values.
- Writing snapshot-heavy tests instead of behavioural assertions.
- Using `npx expo lint` (broken in this setup) instead of `npm run lint`.
- Claiming "verified on device" from a passing typecheck.

## Stop and ask

New dependency, new persisted key, new permission, navigation architecture
change, or any visible behaviour that `SCREEN_SPEC.md` does not already describe.
