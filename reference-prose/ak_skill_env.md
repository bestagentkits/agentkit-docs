Print a skill's verified runtime env: the venv interpreter for Python, or `node_modules` for Node.

**When to use it:** From a skill script that needs its managed interpreter or env paths, instead of parsing the per-skill record. A script inside an installed skill copy passes `--skill-dir` with its own skill directory.

Read-only. Paths are printed only when the env is ok; otherwise human stdout is empty, so `$(ak skill env ...)` is empty on failure.
