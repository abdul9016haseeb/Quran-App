# Task: Prayer times and Qibla integration

**Status:** blocked — `P-07` (calculation method, Asr madhab, location strategy)
is unresolved, and `expo-location` / `expo-sensors` need owner approval.
**Premise checked:** 14 December 2026 — Prayer Times and Qibla are labelled mock
UI.
**Read:** `AGENTS.md`; `P-07` in `docs/architecture/DECISIONS.md`;
`docs/development/SCREEN_SPEC.md` §6–§7.

## Goal

Replace the illustrative prayer data and the static compass with real,
configurable behaviour. Prayer Times and Qibla stay separate screens.

### Prayer times

- Engine: local calculation preferred so the app works offline; AlAdhan only for
  cross-checking unless the owner approves it as a runtime dependency.
- Settings: calculation method, Asr madhab, high-latitude rule, per-prayer
  offsets, and an explicit timezone (never the device timezone alone once a city
  is selected).
- Location: manual city selection always works; GPS is optional, contextual and
  explained before the prompt; the last location is cached locally.
- Cache monthly timings with defined refresh and offline fallback; show the
  active method and madhab with a link to change them.

### Qibla

- `expo-location` for coordinates and the `expo-sensors` magnetometer for
  heading; compute the bearing to the Kaaba (21.4225°N, 39.8262°E).
- Handle sensor unavailable, permission denied, low accuracy/calibration and
  flat-versus-upright device; keep a numeric-bearing fallback.
- Caveat copy must stop claiming sensors are absent once they work.

## Task constraints

- No permission request on launch; request in context.
- Never present cached timings as live without a timestamp.
- No background location, analytics or notifications (notifications need a
  separate approval).

## Verify

- `npm run verify`; `npm run doctor` if dependencies changed; `git diff --check`.
- Permission allowed, denied and revoked; sensors unavailable (emulator).
- A full month compared against a reference timetable, with differences listed;
  one non-local city for timezone/DST.
- Device or emulator checks only when the owner requests them; record what was
  actually run.

## Done when

- Timings match the configured method within an agreed tolerance, and the app
  works offline with cached, manually chosen locations.
- Qibla responds or clearly explains why it cannot.
- Prayer Times and Qibla remain separate.
