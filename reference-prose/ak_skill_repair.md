Rebuild a corrupted per-skill runtime env. Other states (ok, missing, unknown) are no-ops—safe for reconciliation loops.

**When to use it:** After `ak skill verify` reports corrupt.

Removes `~/.agentkit/skills/<kit>/<skill>/`, then re-runs install. Holds an exclusive advisory lock at `~/.agentkit/skills/<kit>/<skill>.lock`. When the shared env cache itself is broken, repair changes nothing and exits 1 naming the cache directory to delete before you run it again.
