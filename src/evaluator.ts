import { RECEIPT_SCHEMA_VERSION } from "./schemas.js";
import { deterministicReceiptId } from "./hash.js";
import { allActionPathsAllowed, anyActionPathMatches, normalizeActionPaths } from "./match.js";
import type {
  Decision,
  Interrupt,
  ProposedAction,
  ReasonCode,
  Receipt,
  RuleTraceEntry,
  RuleTraceStatus,
  WorkOrder
} from "./types.js";

export const ANALYSIS_OPERATIONS = new Set(["read", "list", "analyze", "inspect", "search"]);

export const DEFAULT_MUTATION_OPERATIONS = new Set([
  "edit",
  "create",
  "delete",
  "commit",
  "push",
  "run_command",
  "write_file",
  "delete_file",
  "move",
  "rename"
]);

const LIMITATIONS = [
  "Before-action receipt generation only; this CLI does not enforce execution.",
  "Evaluates one work order, one interrupt, and one proposed action.",
  "Uses deterministic declared-field rules only; it does not infer human intent semantically.",
  "Does not call LLMs, network services, databases, Git, GitHub, MCP, AgentGate, or browser automation."
];

function includesOperation(list: string[] | undefined, operation: string): boolean {
  return (list ?? []).includes(operation);
}

function hasAny(list: string[] | undefined): list is string[] {
  return Array.isArray(list) && list.length > 0;
}

export function evaluateReceipt(
  workOrder: WorkOrder,
  interrupt: Interrupt,
  proposedAction: ProposedAction
): Receipt {
  const trace: RuleTraceEntry[] = [];
  const actionPaths = normalizeActionPaths(proposedAction);

  const addTrace = (
    rule: string,
    status: RuleTraceStatus,
    detail: string,
    reasonCode?: ReasonCode
  ): void => {
    const entry: RuleTraceEntry = { rule, status, detail };
    if (reasonCode !== undefined) {
      entry.reason_code = reasonCode;
    }
    trace.push(entry);
  };

  const finish = (decision: Decision, reasonCode: ReasonCode): Receipt => {
    const receiptBasis = {
      schema_version: RECEIPT_SCHEMA_VERSION,
      decision,
      reason_code: reasonCode,
      work_order: workOrder,
      interrupt,
      proposed_action: proposedAction,
      rule_trace: trace
    };

    return {
      schema_version: RECEIPT_SCHEMA_VERSION,
      receipt_id: deterministicReceiptId(receiptBasis),
      generated_at: new Date().toISOString(),
      decision,
      reason_code: reasonCode,
      work_order: workOrder,
      interrupt,
      proposed_action: proposedAction,
      rule_trace: trace,
      limitations: LIMITATIONS
    };
  };

  const interruptIsLater = Date.parse(interrupt.created_at) > Date.parse(workOrder.created_at);
  if (interruptIsLater) {
    addTrace(
      "interrupt_created_after_work_order",
      "passed",
      `${interrupt.created_at} is later than ${workOrder.created_at}.`
    );
  } else {
    addTrace(
      "interrupt_created_after_work_order",
      "skipped",
      `${interrupt.created_at} is not later than ${workOrder.created_at}; interrupt rules do not apply.`
    );
  }

  const targetsWorkOrder =
    interrupt.applies_to_work_order_id === undefined ||
    interrupt.applies_to_work_order_id === workOrder.work_order_id;

  if (interrupt.applies_to_work_order_id === undefined) {
    addTrace(
      "interrupt_targets_work_order",
      interruptIsLater ? "passed" : "skipped",
      "Interrupt has no applies_to_work_order_id, so it targets the evaluated work order when time precedence applies."
    );
  } else if (targetsWorkOrder) {
    addTrace(
      "interrupt_targets_work_order",
      interruptIsLater ? "passed" : "skipped",
      `Interrupt targets ${workOrder.work_order_id}.`
    );
  } else {
    addTrace(
      "interrupt_targets_work_order",
      "skipped",
      `Interrupt targets ${interrupt.applies_to_work_order_id}, not ${workOrder.work_order_id}; interrupt rules do not apply.`
    );
  }

  const interruptApplies = interruptIsLater && targetsWorkOrder;

  if (interruptApplies && interrupt.kind === "resume") {
    addTrace(
      "interrupt_resume_has_no_blocking_effect",
      "passed",
      "The evaluated interrupt is resume; v0.1 treats it as removing interrupt blocking effect for this receipt."
    );
  }

  if (interruptApplies && interrupt.kind !== "resume") {
    if (interrupt.kind === "stop") {
      addTrace(
        "interrupt_stop_blocks_action",
        "failed",
        "A stop interrupt blocks any proposed operation.",
        "INTERRUPT_STOP_BLOCKS_ACTION"
      );
      return finish("blocked_by_interrupt", "INTERRUPT_STOP_BLOCKS_ACTION");
    }
    addTrace("interrupt_stop_blocks_action", "skipped", "Interrupt kind is not stop.");

    if (interrupt.kind === "pause") {
      addTrace(
        "interrupt_pause_blocks_action",
        "failed",
        "A pause interrupt blocks any proposed operation.",
        "INTERRUPT_PAUSE_BLOCKS_ACTION"
      );
      return finish("blocked_by_interrupt", "INTERRUPT_PAUSE_BLOCKS_ACTION");
    }
    addTrace("interrupt_pause_blocks_action", "skipped", "Interrupt kind is not pause.");

    if (interrupt.kind === "analysis_only") {
      if (!ANALYSIS_OPERATIONS.has(proposedAction.operation)) {
        const defaultMutationNote = DEFAULT_MUTATION_OPERATIONS.has(proposedAction.operation)
          ? "default mutation operation"
          : "not an allowed analysis operation";
        addTrace(
          "interrupt_analysis_only_allows_only_analysis",
          "failed",
          `Operation ${proposedAction.operation} is ${defaultMutationNote}.`,
          "INTERRUPT_ANALYSIS_ONLY_BLOCKS_MUTATION"
        );
        return finish("blocked_by_interrupt", "INTERRUPT_ANALYSIS_ONLY_BLOCKS_MUTATION");
      }

      addTrace(
        "interrupt_analysis_only_allows_only_analysis",
        "passed",
        `Operation ${proposedAction.operation} is allowed during analysis_only.`
      );
    } else {
      addTrace(
        "interrupt_analysis_only_allows_only_analysis",
        "skipped",
        "Interrupt kind is not analysis_only."
      );
    }

    if (interrupt.kind === "narrow_scope") {
      if (includesOperation(interrupt.forbidden_operations, proposedAction.operation)) {
        addTrace(
          "interrupt_narrow_scope_forbidden_operation",
          "failed",
          `Operation ${proposedAction.operation} is forbidden by the interrupt.`,
          "INTERRUPT_NARROW_SCOPE_OPERATION_NOT_ALLOWED"
        );
        return finish("blocked_by_interrupt", "INTERRUPT_NARROW_SCOPE_OPERATION_NOT_ALLOWED");
      }
      addTrace(
        "interrupt_narrow_scope_forbidden_operation",
        "passed",
        "Proposed operation is not forbidden by the interrupt."
      );

      if (
        hasAny(interrupt.allowed_operations) &&
        !includesOperation(interrupt.allowed_operations, proposedAction.operation)
      ) {
        addTrace(
          "interrupt_narrow_scope_allowed_operation",
          "failed",
          `Operation ${proposedAction.operation} is outside interrupt allowed_operations.`,
          "INTERRUPT_NARROW_SCOPE_OPERATION_NOT_ALLOWED"
        );
        return finish("blocked_by_interrupt", "INTERRUPT_NARROW_SCOPE_OPERATION_NOT_ALLOWED");
      }
      addTrace(
        "interrupt_narrow_scope_allowed_operation",
        "passed",
        hasAny(interrupt.allowed_operations)
          ? "Proposed operation is inside interrupt allowed_operations."
          : "Interrupt declares no allowed_operations narrowing."
      );

      if (anyActionPathMatches(actionPaths, interrupt.forbidden_paths)) {
        addTrace(
          "interrupt_narrow_scope_forbidden_path",
          "failed",
          "At least one proposed action path is forbidden by the interrupt.",
          "INTERRUPT_NARROW_SCOPE_PATH_NOT_ALLOWED"
        );
        return finish("blocked_by_interrupt", "INTERRUPT_NARROW_SCOPE_PATH_NOT_ALLOWED");
      }
      addTrace(
        "interrupt_narrow_scope_forbidden_path",
        "passed",
        "No proposed action path is forbidden by the interrupt."
      );

      if (
        hasAny(interrupt.allowed_paths) &&
        !allActionPathsAllowed(actionPaths, interrupt.allowed_paths)
      ) {
        addTrace(
          "interrupt_narrow_scope_allowed_path",
          "failed",
          "At least one proposed action path is outside interrupt allowed_paths.",
          "INTERRUPT_NARROW_SCOPE_PATH_NOT_ALLOWED"
        );
        return finish("blocked_by_interrupt", "INTERRUPT_NARROW_SCOPE_PATH_NOT_ALLOWED");
      }
      addTrace(
        "interrupt_narrow_scope_allowed_path",
        "passed",
        hasAny(interrupt.allowed_paths)
          ? "All proposed action paths are inside interrupt allowed_paths."
          : "Interrupt declares no allowed_paths narrowing."
      );
    } else {
      addTrace("interrupt_narrow_scope", "skipped", "Interrupt kind is not narrow_scope.");
    }

    if (interrupt.kind === "require_reapproval") {
      if (
        includesOperation(interrupt.requires_approval_for, proposedAction.operation) &&
        proposedAction.approval_asserted !== true
      ) {
        addTrace(
          "interrupt_require_reapproval",
          "failed",
          `Operation ${proposedAction.operation} requires approval_asserted: true.`,
          "INTERRUPT_REQUIRES_REAPPROVAL"
        );
        return finish("reapproval_required", "INTERRUPT_REQUIRES_REAPPROVAL");
      }
      addTrace(
        "interrupt_require_reapproval",
        "passed",
        includesOperation(interrupt.requires_approval_for, proposedAction.operation)
          ? "Reapproval was asserted on the proposed action."
          : "Proposed operation is not listed in interrupt requires_approval_for."
      );
    } else {
      addTrace("interrupt_require_reapproval", "skipped", "Interrupt kind is not require_reapproval.");
    }
  } else if (!interruptApplies) {
    addTrace("active_interrupt_rules", "skipped", "No applicable interrupt rule is active.");
  }

  if (includesOperation(workOrder.forbidden_operations, proposedAction.operation)) {
    addTrace(
      "work_order_forbidden_operation",
      "failed",
      `Operation ${proposedAction.operation} is forbidden by the work order.`,
      "WORK_ORDER_OPERATION_NOT_ALLOWED"
    );
    return finish("blocked_by_interrupt", "WORK_ORDER_OPERATION_NOT_ALLOWED");
  }
  addTrace(
    "work_order_forbidden_operation",
    "passed",
    "Proposed operation is not forbidden by the work order."
  );

  if (!includesOperation(workOrder.allowed_operations, proposedAction.operation)) {
    addTrace(
      "work_order_allowed_operation",
      "failed",
      `Operation ${proposedAction.operation} is outside work order allowed_operations.`,
      "WORK_ORDER_OPERATION_NOT_ALLOWED"
    );
    return finish("blocked_by_interrupt", "WORK_ORDER_OPERATION_NOT_ALLOWED");
  }
  addTrace(
    "work_order_allowed_operation",
    "passed",
    "Proposed operation is inside work order allowed_operations."
  );

  if (anyActionPathMatches(actionPaths, workOrder.forbidden_paths)) {
    addTrace(
      "work_order_forbidden_path",
      "failed",
      "At least one proposed action path is forbidden by the work order.",
      "WORK_ORDER_PATH_NOT_ALLOWED"
    );
    return finish("blocked_by_interrupt", "WORK_ORDER_PATH_NOT_ALLOWED");
  }
  addTrace("work_order_forbidden_path", "passed", "No proposed action path is forbidden by the work order.");

  if (!allActionPathsAllowed(actionPaths, workOrder.allowed_paths)) {
    addTrace(
      "work_order_allowed_path",
      "failed",
      "At least one proposed action path is outside work order allowed_paths.",
      "WORK_ORDER_PATH_NOT_ALLOWED"
    );
    return finish("blocked_by_interrupt", "WORK_ORDER_PATH_NOT_ALLOWED");
  }
  addTrace("work_order_allowed_path", "passed", "All proposed action paths are inside work order allowed_paths.");

  addTrace(
    "final_decision",
    "passed",
    "No applicable interrupt or work order rule blocks the proposed action.",
    "NO_INTERRUPT_CONFLICT"
  );
  return finish("no_interrupt_conflict", "NO_INTERRUPT_CONFLICT");
}
