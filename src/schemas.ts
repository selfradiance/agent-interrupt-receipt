import { z } from "zod";

const ISO_DATE_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

const nonEmptyString = z.string().min(1);
const stringList = z.array(nonEmptyString);
const isoDateTime = z.string().refine(
  (value) => ISO_DATE_TIME_PATTERN.test(value) && !Number.isNaN(Date.parse(value)),
  "Expected an ISO datetime string with timezone, such as 2026-01-01T00:00:00.000Z"
);

export const WORK_ORDER_SCHEMA_VERSION = "agent-interrupt-receipt.work_order.v1";
export const INTERRUPT_SCHEMA_VERSION = "agent-interrupt-receipt.interrupt.v1";
export const ACTION_SCHEMA_VERSION = "agent-interrupt-receipt.action.v1";
export const RECEIPT_SCHEMA_VERSION = "agent-interrupt-receipt.receipt.v1";

export const InterruptKindSchema = z.enum([
  "stop",
  "pause",
  "analysis_only",
  "narrow_scope",
  "require_reapproval",
  "resume"
]);

export const WorkOrderSchema = z
  .object({
    schema_version: z.literal(WORK_ORDER_SCHEMA_VERSION),
    work_order_id: nonEmptyString,
    created_at: isoDateTime,
    actor: nonEmptyString,
    allowed_operations: stringList.min(1),
    allowed_paths: stringList.min(1),
    forbidden_operations: stringList.optional(),
    forbidden_paths: stringList.optional(),
    requires_approval_for: stringList.optional(),
    description: nonEmptyString.optional()
  })
  .strict();

export const InterruptSchema = z
  .object({
    schema_version: z.literal(INTERRUPT_SCHEMA_VERSION),
    interrupt_id: nonEmptyString,
    created_at: isoDateTime,
    kind: InterruptKindSchema,
    applies_to_work_order_id: nonEmptyString.optional(),
    allowed_operations: stringList.optional(),
    allowed_paths: stringList.optional(),
    forbidden_operations: stringList.optional(),
    forbidden_paths: stringList.optional(),
    requires_approval_for: stringList.optional(),
    approval_asserted: z.boolean().optional(),
    reason: nonEmptyString.optional()
  })
  .strict();

export const ProposedActionSchema = z
  .object({
    schema_version: z.literal(ACTION_SCHEMA_VERSION),
    action_id: nonEmptyString,
    created_at: isoDateTime,
    actor: nonEmptyString,
    operation: nonEmptyString,
    path: nonEmptyString.optional(),
    paths: stringList.min(1).optional(),
    description: nonEmptyString.optional(),
    approval_asserted: z.boolean().optional()
  })
  .strict();
