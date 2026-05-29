import type { Receipt, RuleTraceEntry } from "./types.js";

function formatPaths(path?: string, paths?: string[]): string {
  const allPaths = [path, ...(paths ?? [])].filter((value): value is string => value !== undefined);
  return allPaths.length > 0 ? ` path=${allPaths.join(",")}` : "";
}

function formatTraceEntry(entry: RuleTraceEntry, index: number): string {
  const reason = entry.reason_code === undefined ? "" : ` (${entry.reason_code})`;
  return `  ${index + 1}. [${entry.status}] ${entry.rule}${reason}: ${entry.detail}`;
}

export function formatReceiptReport(receipt: Receipt): string {
  const lines = [
    "agent-interrupt-receipt v0.1.0",
    `Receipt: ${receipt.receipt_id}`,
    `Decision: ${receipt.decision}`,
    `Reason: ${receipt.reason_code}`,
    `Work order: ${receipt.work_order.work_order_id}`,
    `Interrupt: ${receipt.interrupt.interrupt_id} (${receipt.interrupt.kind})`,
    `Action: ${receipt.proposed_action.action_id} (${receipt.proposed_action.operation}${formatPaths(
      receipt.proposed_action.path,
      receipt.proposed_action.paths
    )})`,
    "",
    "Rule trace:",
    ...receipt.rule_trace.map(formatTraceEntry),
    "",
    "Limitations:",
    ...receipt.limitations.map((limitation) => `  - ${limitation}`)
  ];

  return `${lines.join("\n")}\n`;
}
