# Maestro Android verification

For any Android UI or runtime behaviour change, load the `verify-app` skill and
use the project `maestro` MCP server after the applicable `AGENTS.md` §5 ladder
rung. Use its local tools (`list_devices`, `inspect_screen`, `take_screenshot`,
`run`, `cheat_sheet`, `open_maestro_viewer`) on the connected Waydroid device;
do not use Maestro Cloud tools or install/use a second device driver.

The `hydrogen-reviewer` subagent uses the same Maestro MCP server and the same
verification workflow for independent inspection. Coordinate so only one agent
controls the shared Waydroid device at a time. Preserve app data: no
`clearState`, `pm clear`, or destructive reset commands. Report only evidence
actually observed; keep mocks and unverified device behaviour labelled.
