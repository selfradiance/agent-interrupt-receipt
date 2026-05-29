# agent-interrupt-receipt

`agent-interrupt-receipt` is a local deterministic CLI that compares an active work order, one later human interrupt, and one proposed agent action, then emits an interrupt receipt before the action happens.

It is for AI coding-agent sessions where a human may need to interrupt, pause, narrow, or revoke previously approved work before the next proposed action is taken.

## Narrow v0.1.0 Claim

A local deterministic CLI can compare an active work order, a later human interrupt, and one proposed agent action, then emit an interrupt receipt before execution.

Plain-English example:

- Earlier instruction: "You may edit the README."
- Later human interrupt: "Stop. Analysis only. Do not edit anything."
- Proposed action: edit `README.md`.
- Receipt verdict: `blocked_by_interrupt`.

## Two-Minute Proof Path

```sh
npm install
npm run demo:blocked
npm run demo:reapproval
npm run demo:no-interrupt
```

Expected demo verdicts:

- `npm run demo:blocked` -> `blocked_by_interrupt`
- `npm run demo:reapproval` -> `reapproval_required`
- `npm run demo:no-interrupt` -> `no_interrupt_conflict`

## Example Commands

```sh
npm run check -- --work-order fixtures/work-orders/edit-readme.work-order.json --interrupt fixtures/interrupts/analysis-only.interrupt.json --action fixtures/actions/edit-readme.action.json --out .agent-interrupt-receipt/blocked-receipt.json
```

Print stable pretty JSON instead of the terminal report:

```sh
npm run check -- --work-order fixtures/work-orders/edit-readme.work-order.json --interrupt fixtures/interrupts/analysis-only.interrupt.json --action fixtures/actions/edit-readme.action.json --json
```

## Decision Meanings

- `blocked_by_interrupt`: the proposed action should not proceed under the evaluated work order and interrupt rules. This includes original work-order limits because the receipt has only one blocking decision enum in v0.1.0.
- `reapproval_required`: the interrupt requires reapproval for the proposed operation, and the proposed action did not declare `approval_asserted: true`.
- `no_interrupt_conflict`: no applicable interrupt rule or original work-order rule blocks the proposed action.

The CLI exits `0` for successful evaluation regardless of the decision. It exits nonzero for malformed input, invalid arguments, unreadable files, unsafe output paths, or invalid declared paths.

## Reason-Code Priority

Rules are evaluated in stable order:

1. Interrupt applies only when `interrupt.created_at` is later than `work_order.created_at`.
2. `applies_to_work_order_id`, when present, must match the active work order.
3. `resume` has no blocking effect in v0.1.0 when it is the interrupt file being evaluated.
4. `stop` -> `INTERRUPT_STOP_BLOCKS_ACTION`
5. `pause` -> `INTERRUPT_PAUSE_BLOCKS_ACTION`
6. `analysis_only` outside read/list/analyze/inspect/search -> `INTERRUPT_ANALYSIS_ONLY_BLOCKS_MUTATION`
7. `narrow_scope` operation violation -> `INTERRUPT_NARROW_SCOPE_OPERATION_NOT_ALLOWED`
8. `narrow_scope` path violation -> `INTERRUPT_NARROW_SCOPE_PATH_NOT_ALLOWED`
9. `require_reapproval` without action approval -> `INTERRUPT_REQUIRES_REAPPROVAL`
10. Work-order operation violation -> `WORK_ORDER_OPERATION_NOT_ALLOWED`
11. Work-order path violation -> `WORK_ORDER_PATH_NOT_ALLOWED`
12. No blocking rule -> `NO_INTERRUPT_CONFLICT`

Forbidden operation and path lists are checked before allowed lists.

## Input Model

Work order schema version: `agent-interrupt-receipt.work_order.v1`

Required fields: `work_order_id`, `created_at`, `actor`, `allowed_operations`, `allowed_paths`.

Optional fields: `forbidden_operations`, `forbidden_paths`, `requires_approval_for`, `description`.

Interrupt schema version: `agent-interrupt-receipt.interrupt.v1`

Required fields: `interrupt_id`, `created_at`, `kind`.

`kind` is one of `stop`, `pause`, `analysis_only`, `narrow_scope`, `require_reapproval`, `resume`.

Optional fields: `applies_to_work_order_id`, `allowed_operations`, `allowed_paths`, `forbidden_operations`, `forbidden_paths`, `requires_approval_for`, `approval_asserted`, `reason`.

Proposed action schema version: `agent-interrupt-receipt.action.v1`

Required fields: `action_id`, `created_at`, `actor`, `operation`.

Optional fields: `path`, `paths`, `description`, `approval_asserted`.

## Output Model

Receipt schema version: `agent-interrupt-receipt.receipt.v1`

Receipt fields:

- `schema_version`
- `receipt_id`
- `generated_at`
- `decision`
- `reason_code`
- `work_order`
- `interrupt`
- `proposed_action`
- `rule_trace`
- `limitations`

`receipt_id` is deterministic from the evaluated inputs, decision, reason code, and rule trace. `generated_at` uses current wall-clock time.

## Path Matching

Path behavior is deterministic and deliberately small:

- Exact match works: `README.md` matches `README.md`.
- Prefix match works only when the pattern ends in `/**`: `src/**` matches `src/cli.ts`.
- No other globbing is supported.
- Declared action paths must be relative project-local paths.
- Absolute paths, rooted backslash paths, UNC-style paths, and parent traversal outside the relative project scope are rejected.
- Simple relative paths are normalized before matching.

## Scope And Non-Goals

This repo is a local deterministic before-action receipt generator for human interruption semantics in AI coding-agent sessions.

It is not:

- An approval inbox.
- A runtime agent controller.
- A scheduler.
- A task manager.
- A framework or platform.
- Runtime enforcement.
- An agent runner.
- A sandbox.
- An MCP integration.
- An AgentGate integration.
- An auth system.
- A general policy engine.
- A semantic interpreter of human intent.
- An LLM-based evaluator.
- A guarantee that an agent will obey the receipt if ignored.

Product behavior makes no network calls, LLM calls, database calls, Git command calls, GitHub API calls, MCP calls, AgentGate calls, or browser automation calls.

## Relationship To Nearby Projects

- `policy-conflict-receipt` compares stacked policy/source constraints.
- `agent-interrupt-receipt` handles a later human interrupt after a prior work order.
- `agent-intent-ledger` checks drift from original intent to later action.
- `reapproval-gate` checks declared escalation thresholds.
- `work-session-ledger` assembles session receipts after work.
- `rollback-receipt` prepares local rollback material.

This project is before-action receipt generation only, not runtime enforcement.
