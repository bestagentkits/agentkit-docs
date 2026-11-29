Report the per-skill runtime env health as ok, missing, corrupt, or unknown based on the manifest and live runtime block.

**When to use it:** After a fresh checkout, after editing `skill.yaml`, or in CI to detect drift.

Read-only. Corrupt also covers a `cache_dir` outside `~/.agentkit/cache` and a missing or dangling venv interpreter; `ak skill env` runs the same checks and prints the verified paths.
