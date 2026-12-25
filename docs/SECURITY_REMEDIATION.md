# Exposure in commit 10fb642 (2026-12-25)

## What was exposed
A generated test report (`.vitest/json/output.json`) was committed to the public feature branch.
Category: absolute local file paths, which include the machine account name and tool workspace folder names.
Scan of the report found no access tokens, API keys, private keys, email addresses or credential URLs.

## Wider history scan
- No tokens or private keys in any commit.
- Two older commits (43b1b51, b729b2c; one is on `main`) carried a home-folder path in `AGENTS.md`.
  The current file is fixed. Removing them means rewriting `main` and needs a separate decision.

## Prevention
`scripts/check-leaks.mjs` runs as a pre-commit hook (`git config core.hooksPath .githooks`)
and in the `Leak check` workflow on every push.

## History cleanup for the feature branch — DONE (2026-12-25, owner approved)
The report was removed from the branch history and force-pushed; the final tree was unchanged and no commit on
the branch holds the report. A local backup bundle and `refs/original` still hold the old history (not pushed).
Still open: step 3 below, and the `AGENTS.md` path in the two older commits.

Steps used:
1. Keep a local bundle of the branch as a backup.
2. Remove the report from every commit after 01d772e, then push with `--force-with-lease`.
3. GitHub keeps unreferenced commits reachable by hash for a while; ask GitHub Support to purge 10fb642.
4. Other clones of this branch must re-fetch and reset to the new history.
