Rebuild a corrupted per-skill runtime env. Other states (ok, missing, unknown) are no-ops—safe for reconciliation loops.

**When to use it:** After `ak skill verify` reports corrupt.

Holds an exclusive per-skill lock at `~/.agentkit/skills/<kit>/<skill>.lock` and waits on a per-hash cache lock at `~/.agentkit/cache/.lock-<hash>`. Rewrites `~/.agentkit/skills/<kit>/<skill>/.manifest.json` without removing the corrupt record beforehand or replacing healthy caches; on POSIX, broken non-symlink shared caches rebuild automatically via staging and atomic swap with rollback, while symlinked cache entries and broken caches on Windows require manual removal first (`skill_env.broken_cache`).
