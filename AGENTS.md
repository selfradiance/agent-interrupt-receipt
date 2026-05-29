# Coding Agent Instructions

- Keep scope narrow: this repo is a local deterministic before-action receipt generator.
- Do not add network calls, LLM calls, databases, Git command execution, GitHub API calls, MCP, AgentGate, browser automation, or runtime-controller behavior to product code.
- Do not claim runtime enforcement. The CLI emits receipts before execution; it does not make an agent obey them.
- Prefer deterministic rules and stable reason codes over interpretation of human intent.
- Run `npm test`, `npm run typecheck`, `npm run build`, `npm run demo:blocked`, `npm run demo:reapproval`, `npm run demo:no-interrupt`, and `git diff --check` before claiming done.
- Keep `AGENT_INTERRUPT_RECEIPT_PROJECT_CONTEXT.md` local, gitignored, and untracked. Do not delete it.
