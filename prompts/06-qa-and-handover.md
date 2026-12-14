# Task: Session QA and handover

**Status:** active
**Premise checked:** 14 December 2026 — `npm run verify` is the static gate and
`docs/development/WORKFLOW.md` §9 owns the handoff procedure.
**Read:** `AGENTS.md`; `docs/development/WORKFLOW.md` §9; the
`docs/development/TESTING.md` section you record evidence in.

## Goal

Close a work session with an honest, evidence-based handover. Add no features.

1. **Verify** the highest rung that matches the change (`AGENTS.md` §5). Record
   the exact command and result. Never weaken a check to make it pass.
2. **Runtime checks** only if the owner requested device/emulator work or a
   Metro session is already running; otherwise state which screens were not
   launched.
3. **Audit against the sources**, not memory: `AGENTS.md` §2 for scope and
   licences, `docs/development/TESTING.md` for evidence, `DECISIONS.md` for
   pending decisions that must not be silently resolved.
4. **Hand off** with the template in `WORKFLOW.md` §9.4, built from actual
   `git status`, HEAD and command output. Present it and wait for explicit owner
   approval; do not invoke `doc-sync`.
5. **Report** in this shape:

```text
## Summary
## What is real
## What is mocked
## What is blocked (with decision IDs)
## Verification (commands + results + screens inspected)
## Known issues (with reproduction)
## Next step (one concrete action)
## Open questions for the owner
```

## Done when

- Every check either passes or is reported with its exact failure.
- Real, mocked, verified and accepted are not conflated.
- The handoff is prepared and awaiting approval; nothing is committed.
