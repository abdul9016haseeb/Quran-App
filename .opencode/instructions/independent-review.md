# Independent review with `hydrogen-reviewer`

Use the project `hydrogen-reviewer` subagent once per coherent, meaningful implementation task, architecture change or difficult design decision — not for trivial edits, formatting, status queries or every small step.

Give it the objective, authorised scope, changed files or Git diff, and the verification already run. It runs read-only on Gemini Hydrogen via Antigravity ACP. Resolve actionable findings and re-run affected checks; report unresolved disagreements to the owner instead of silently overriding them.

Keep DeepSeek as the primary Build model. Use the repository's existing verification ladder and Waydroid workflow; never commit or push without the owner. For live Android evidence the reviewer uses the same project `maestro` MCP server and Waydroid device sequentially with the implementation agent, following `.opencode/skills/verify-app/SKILL.md` and its no-reset/shared-device rules.
