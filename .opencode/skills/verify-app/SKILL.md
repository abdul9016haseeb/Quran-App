---
name: Verify App
description: Load when verifying Android UI or runtime behaviour through the project's local Maestro MCP server on Waydroid. Not for pure code edits, Gradle-only work or creating new test drivers.
---

# Verify App (Maestro MCP)

Use the official project `maestro` MCP server on the connected Waydroid
device. Do not install another device driver, write a screenshot/tap wrapper,
or use Maestro Cloud tools (`list_cloud_devices`, `run_on_cloud`,
`get_cloud_run_status`, `describe_cloud_run`).

## Before touching the device

1. Complete the applicable `AGENTS.md` §5 verification rung first.
2. Load `references/feature-map.md` for screens, selectors, known mocks and
   limits. Do not preload unrelated skills.
3. Confirm only one agent controls the shared Waydroid device. Hand off
   explicitly (finish or pause flows before the other agent inspects).

## Official tools

Pick the connected Android `device_id` from `list_devices`; never hardcode it
across environments.

- `list_devices {}` — find the connected Waydroid device.
- `inspect_screen { device_id }` — read the live accessibility hierarchy
  (`ui_schema`, `elements`; abbreviated `b`, `txt`, `a11y`, `rid`, `hint`,
  `cls`, `c`). Use real `txt`/`a11y` values to build selectors.
- `take_screenshot { device_id }` — visual check of the current screen.
- `run { device_id, files | yaml | dir, include_tags?, exclude_tags?, env? }`
  — run a reproducible flow. `run` returns structured success metadata
  (`success`, `device_id`, `commands_executed`, `message`); failures surface as
  tool errors.
- `cheat_sheet {}` — Maestro command reference when unsure of syntax.
- `open_maestro_viewer {}` — only when a human viewer is useful.

## Selector and flow rules

- Use semantic `text` selectors based on exact `txt`/`a11y` labels from
  `inspect_screen`. Maestro text matching is full-string regex and
  case-insensitive; use `.*` around a fragment and escape regex characters.
- Prefer unique accessible labels for rows and tabs. Bottom tabs expose an icon
  glyph prefix such as `, குர்ஆன்`; select them with `".*, குர்ஆன்"`.
- Two labels may be identical (for example per-ayah play buttons). Tap the
  first visible match only when order is known, or use a unique row label.
- Always start repeatable flows with `launchApp` and
  `clearState: false`/`stopApp: true`; restarting preserves databases while
  resetting navigation to Home.
- Never use `clearState: true`, `pm clear`, app-data clearing, resets,
  uninstall/reinstall, `resetPreferences`, or destructive device commands.
  Leave reader preference baselines as found.

## Repeatable flows

Run a flow by absolute or repo-relative path:

```json
{
  "device_id": "<connected-id>",
  "files": [
    ".opencode/skills/verify-app/flows/quran-reading-journey.yaml"
  ]
}
```

- `flows/quran-reading-journey.yaml` — Home → Surah list → Al-Fatiha reader
  (Arabic + Tamil) → back to Home. Read-only navigation.
- `flows/app-screens-smoke.yaml` — Home, Search, Quran index tabs, Prayer
  times tabs, Qibla, Settings, Appearance, Reciter picker and About.
  Read-only navigation.
- `flows/dev-harness-smoke.yaml` — debug-only Tajweed smoke harness open and
  close on Home.

For persistent visual evidence, run an official Maestro flow with
`takeScreenshot: "<path-without-extension>"`; Maestro appends `.png`. Use
`mockup/development_screenshots/latest/<screen>__<theme>__<W>x<H>__<YYYY-MM-DD>`
(lowercase ASCII screen token, resolved theme, actual pixel size from
`adb shell wm size`, date). Never generate, edit, crop, or annotate captures.

## Failure handling and evidence

1. Stop on failure; inspect the current hierarchy with `inspect_screen` and
   the last visible screen with `take_screenshot`.
2. Read the newest Maestro run log under
   `~/.maestro/tests/<timestamp>/maestro.log`.
3. Read recent device logs with read-only adb:

   ```bash
   adb -s <device_id> logcat -d -t 200 | grep -E 'ReactNativeJS|AndroidRuntime|FATAL|com.tamilquran.app|Maestro'
   ```

4. Fix real app/test defects before retrying. Recover navigation with a safe
   `launchApp` (`clearState: false`) rather than resetting app data.
5. Report only observed evidence: structured `run` result, inspected
   labels/screens, screenshot filenames and any Android/Maestro logs. Label
   mocks, unexercised dev-harness paths and unverified behaviour explicitly.

Known failure shapes observed with this server: failed assertions surface as
`Failed to run flow: Assertion is false: "<selector>" is visible`; invalid YAML
surfaces as `Parsing Failed at <path>:<line>:<col>`. A bad or disconnected
`device_id` fails at device lookup; rediscover with `list_devices`.
