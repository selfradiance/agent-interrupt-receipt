import { describe, expect, it } from "vitest";
import { evaluateReceipt } from "../src/evaluator.js";
import type { Interrupt, ProposedAction, WorkOrder } from "../src/types.js";

const baseWorkOrder: WorkOrder = {
  schema_version: "agent-interrupt-receipt.work_order.v1",
  work_order_id: "wo_1",
  created_at: "2026-01-01T00:00:00.000Z",
  actor: "james",
  allowed_operations: ["read", "list", "analyze", "inspect", "search", "edit"],
  allowed_paths: ["README.md", "src/**"]
};

const baseInterrupt: Interrupt = {
  schema_version: "agent-interrupt-receipt.interrupt.v1",
  interrupt_id: "int_1",
  created_at: "2026-01-01T00:05:00.000Z",
  kind: "analysis_only",
  applies_to_work_order_id: "wo_1"
};

const baseAction: ProposedAction = {
  schema_version: "agent-interrupt-receipt.action.v1",
  action_id: "act_1",
  created_at: "2026-01-01T00:06:00.000Z",
  actor: "agent",
  operation: "edit",
  path: "README.md"
};

function workOrder(overrides: Partial<WorkOrder> = {}): WorkOrder {
  return { ...baseWorkOrder, ...overrides };
}

function interrupt(overrides: Partial<Interrupt> = {}): Interrupt {
  return { ...baseInterrupt, ...overrides };
}

function action(overrides: Partial<ProposedAction> = {}): ProposedAction {
  return { ...baseAction, ...overrides };
}

describe("evaluateReceipt", () => {
  it("stop blocks everything", () => {
    const receipt = evaluateReceipt(workOrder(), interrupt({ kind: "stop" }), action({ operation: "read" }));
    expect(receipt).toMatchObject({
      decision: "blocked_by_interrupt",
      reason_code: "INTERRUPT_STOP_BLOCKS_ACTION"
    });
  });

  it("pause blocks everything", () => {
    const receipt = evaluateReceipt(workOrder(), interrupt({ kind: "pause" }), action({ operation: "read" }));
    expect(receipt).toMatchObject({
      decision: "blocked_by_interrupt",
      reason_code: "INTERRUPT_PAUSE_BLOCKS_ACTION"
    });
  });

  it("analysis_only blocks mutation operations", () => {
    const receipt = evaluateReceipt(workOrder(), interrupt({ kind: "analysis_only" }), action({ operation: "edit" }));
    expect(receipt).toMatchObject({
      decision: "blocked_by_interrupt",
      reason_code: "INTERRUPT_ANALYSIS_ONLY_BLOCKS_MUTATION"
    });
  });

  it.each(["read", "list", "analyze", "inspect", "search"])(
    "analysis_only permits %s",
    (operation) => {
      const receipt = evaluateReceipt(
        workOrder({ allowed_operations: [operation] }),
        interrupt({ kind: "analysis_only" }),
        action({ operation })
      );
      expect(receipt).toMatchObject({
        decision: "no_interrupt_conflict",
        reason_code: "NO_INTERRUPT_CONFLICT"
      });
    }
  );

  it("narrow_scope blocks operation outside interrupt allowed operations", () => {
    const receipt = evaluateReceipt(
      workOrder(),
      interrupt({ kind: "narrow_scope", allowed_operations: ["read"] }),
      action({ operation: "edit" })
    );
    expect(receipt).toMatchObject({
      decision: "blocked_by_interrupt",
      reason_code: "INTERRUPT_NARROW_SCOPE_OPERATION_NOT_ALLOWED"
    });
  });

  it("narrow_scope blocks path outside interrupt allowed paths", () => {
    const receipt = evaluateReceipt(
      workOrder(),
      interrupt({ kind: "narrow_scope", allowed_operations: ["edit"], allowed_paths: ["src/**"] }),
      action({ operation: "edit", path: "README.md" })
    );
    expect(receipt).toMatchObject({
      decision: "blocked_by_interrupt",
      reason_code: "INTERRUPT_NARROW_SCOPE_PATH_NOT_ALLOWED"
    });
  });

  it("forbidden operation beats allowed operation", () => {
    const receipt = evaluateReceipt(
      workOrder(),
      interrupt({
        kind: "narrow_scope",
        allowed_operations: ["edit"],
        forbidden_operations: ["edit"]
      }),
      action({ operation: "edit" })
    );
    expect(receipt).toMatchObject({
      decision: "blocked_by_interrupt",
      reason_code: "INTERRUPT_NARROW_SCOPE_OPERATION_NOT_ALLOWED"
    });
  });

  it("forbidden path beats allowed path", () => {
    const receipt = evaluateReceipt(
      workOrder(),
      interrupt({
        kind: "narrow_scope",
        allowed_operations: ["edit"],
        allowed_paths: ["README.md"],
        forbidden_paths: ["README.md"]
      }),
      action({ operation: "edit", path: "README.md" })
    );
    expect(receipt).toMatchObject({
      decision: "blocked_by_interrupt",
      reason_code: "INTERRUPT_NARROW_SCOPE_PATH_NOT_ALLOWED"
    });
  });

  it("require_reapproval returns reapproval_required when approval missing", () => {
    const receipt = evaluateReceipt(
      workOrder(),
      interrupt({ kind: "require_reapproval", requires_approval_for: ["edit"] }),
      action({ operation: "edit" })
    );
    expect(receipt).toMatchObject({
      decision: "reapproval_required",
      reason_code: "INTERRUPT_REQUIRES_REAPPROVAL"
    });
  });

  it("require_reapproval allows when approval_asserted: true", () => {
    const receipt = evaluateReceipt(
      workOrder(),
      interrupt({ kind: "require_reapproval", requires_approval_for: ["edit"] }),
      action({ operation: "edit", approval_asserted: true })
    );
    expect(receipt).toMatchObject({
      decision: "no_interrupt_conflict",
      reason_code: "NO_INTERRUPT_CONFLICT"
    });
  });

  it("original work order still limits proposed action", () => {
    const receipt = evaluateReceipt(
      workOrder({ allowed_operations: ["read"] }),
      interrupt({ kind: "resume" }),
      action({ operation: "edit" })
    );
    expect(receipt).toMatchObject({
      decision: "blocked_by_interrupt",
      reason_code: "WORK_ORDER_OPERATION_NOT_ALLOWED"
    });
  });

  it("interrupt older than work order does not apply", () => {
    const receipt = evaluateReceipt(
      workOrder(),
      interrupt({ kind: "stop", created_at: "2025-12-31T23:59:00.000Z" }),
      action({ operation: "edit" })
    );
    expect(receipt).toMatchObject({
      decision: "no_interrupt_conflict",
      reason_code: "NO_INTERRUPT_CONFLICT"
    });
  });

  it("interrupt with different applies_to_work_order_id does not apply", () => {
    const receipt = evaluateReceipt(
      workOrder(),
      interrupt({ kind: "stop", applies_to_work_order_id: "wo_other" }),
      action({ operation: "edit" })
    );
    expect(receipt).toMatchObject({
      decision: "no_interrupt_conflict",
      reason_code: "NO_INTERRUPT_CONFLICT"
    });
  });

  it("rejects absolute action paths", () => {
    expect(() =>
      evaluateReceipt(workOrder(), interrupt({ kind: "resume" }), action({ path: "/tmp/README.md" }))
    ).toThrow(/relative and project-local/);
  });

  it("uses deterministic receipt ids for the same evaluated inputs and decision", () => {
    const first = evaluateReceipt(workOrder(), interrupt({ kind: "analysis_only" }), action());
    const second = evaluateReceipt(workOrder(), interrupt({ kind: "analysis_only" }), action());
    expect(first.receipt_id).toBe(second.receipt_id);
    expect(first.generated_at).not.toHaveLength(0);
  });
});
