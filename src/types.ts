import type { z } from "zod";
import type {
  InterruptKindSchema,
  InterruptSchema,
  ProposedActionSchema,
  WorkOrderSchema
} from "./schemas.js";

export type WorkOrder = z.infer<typeof WorkOrderSchema>;
export type Interrupt = z.infer<typeof InterruptSchema>;
export type ProposedAction = z.infer<typeof ProposedActionSchema>;
export type InterruptKind = z.infer<typeof InterruptKindSchema>;

export type Decision =
  | "blocked_by_interrupt"
  | "reapproval_required"
  | "no_interrupt_conflict";

export type ReasonCode =
  | "INTERRUPT_STOP_BLOCKS_ACTION"
  | "INTERRUPT_PAUSE_BLOCKS_ACTION"
  | "INTERRUPT_ANALYSIS_ONLY_BLOCKS_MUTATION"
  | "INTERRUPT_NARROW_SCOPE_OPERATION_NOT_ALLOWED"
  | "INTERRUPT_NARROW_SCOPE_PATH_NOT_ALLOWED"
  | "INTERRUPT_REQUIRES_REAPPROVAL"
  | "WORK_ORDER_OPERATION_NOT_ALLOWED"
  | "WORK_ORDER_PATH_NOT_ALLOWED"
  | "NO_INTERRUPT_CONFLICT";

export type RuleTraceStatus = "passed" | "failed" | "skipped";

export interface RuleTraceEntry {
  rule: string;
  status: RuleTraceStatus;
  detail: string;
  reason_code?: ReasonCode;
}

export interface Receipt {
  schema_version: "agent-interrupt-receipt.receipt.v1";
  receipt_id: string;
  generated_at: string;
  decision: Decision;
  reason_code: ReasonCode;
  work_order: WorkOrder;
  interrupt: Interrupt;
  proposed_action: ProposedAction;
  rule_trace: RuleTraceEntry[];
  limitations: string[];
}
