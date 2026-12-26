# Deadly Roads — owner rules for Claude Code

Engineering rules, invariants and commands are in `AGENTS.md`; read it. The rules below come from the owner and
replace anything in `AGENTS.md`, the Section 70 documents or earlier authorizations that says otherwise.

## Work alone (2026-12-26)

"Override all previous parallel execution authorizations. Work independently without delegation."

- No sub-agents, Dynamic Workflows, Ultracode, Codex, or new or cloud sessions. This includes reviews: review your
  own diff.
- Section 70's parallel execution is cancelled. Its requirements stay, worked one at a time from
  `docs/DEVELOPMENT_QUEUE.md`.
- Background shell commands (tests, dev server, route drives) are not delegation.

## Graphify (2026-12-26)

"Keep Graphify always enabled."

- When `graphify-out/graph.json` exists, ask it before searching files, and run `graphify update .` after code changes.
- Build the code graph without sub-agents (AST only).
- On 2026-12-26 the plugin was enabled but the `graphify` command was not installed, so no graph existed. Installing
  it needs the owner's approval.

## Unchanged

- Sections 1–70 and their addenda, and every owner acceptance gate, stay in force.
- Never merge `main`, force-push or rewrite history without explicit approval.
