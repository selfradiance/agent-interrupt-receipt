#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { ZodError } from "zod";
import { evaluateReceipt } from "./evaluator.js";
import { formatReceiptReport } from "./report.js";
import { InterruptSchema, ProposedActionSchema, WorkOrderSchema } from "./schemas.js";
import type { Interrupt, ProposedAction, WorkOrder } from "./types.js";

interface CliArgs {
  workOrderPath: string;
  interruptPath: string;
  actionPath: string;
  outPath: string | undefined;
  json: boolean;
}

class CliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CliError";
  }
}

const HELP = `agent-interrupt-receipt

Usage:
  npm run check -- --work-order <file> --interrupt <file> --action <file> [--out <file>] [--json]

Required:
  --work-order  Work order JSON file
  --interrupt   Interrupt JSON file
  --action      Proposed action JSON file

Optional:
  --out         Write stable pretty JSON receipt to a path inside the current working directory
  --json        Print the JSON receipt instead of the human-readable report
`;

function parseArgs(argv: string[]): CliArgs {
  const parsed: Partial<CliArgs> = { json: false };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--help" || arg === "-h") {
      process.stdout.write(HELP);
      process.exit(0);
    }

    if (arg === "--json") {
      parsed.json = true;
      continue;
    }

    const next = argv[index + 1];
    if (next === undefined || next.startsWith("--")) {
      throw new CliError(`Missing value for ${arg}.`);
    }

    if (arg === "--work-order") {
      parsed.workOrderPath = next;
    } else if (arg === "--interrupt") {
      parsed.interruptPath = next;
    } else if (arg === "--action") {
      parsed.actionPath = next;
    } else if (arg === "--out") {
      parsed.outPath = next;
    } else {
      throw new CliError(`Unknown argument: ${arg}.`);
    }

    index += 1;
  }

  if (!parsed.workOrderPath) {
    throw new CliError("Missing required --work-order path.");
  }
  if (!parsed.interruptPath) {
    throw new CliError("Missing required --interrupt path.");
  }
  if (!parsed.actionPath) {
    throw new CliError("Missing required --action path.");
  }

  return {
    workOrderPath: parsed.workOrderPath,
    interruptPath: parsed.interruptPath,
    actionPath: parsed.actionPath,
    outPath: parsed.outPath,
    json: parsed.json ?? false
  };
}

function formatZodError(error: ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("; ");
}

async function readJsonFile(filePath: string): Promise<unknown> {
  let raw: string;
  try {
    raw = await fs.readFile(filePath, "utf8");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(`Unable to read ${filePath}: ${message}`);
  }

  try {
    return JSON.parse(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(`Invalid JSON in ${filePath}: ${message}`);
  }
}

async function loadInputs(args: CliArgs): Promise<{
  workOrder: WorkOrder;
  interrupt: Interrupt;
  proposedAction: ProposedAction;
}> {
  const [workOrderJson, interruptJson, actionJson] = await Promise.all([
    readJsonFile(args.workOrderPath),
    readJsonFile(args.interruptPath),
    readJsonFile(args.actionPath)
  ]);

  try {
    return {
      workOrder: WorkOrderSchema.parse(workOrderJson),
      interrupt: InterruptSchema.parse(interruptJson),
      proposedAction: ProposedActionSchema.parse(actionJson)
    };
  } catch (error) {
    if (error instanceof ZodError) {
      throw new CliError(`Input validation failed: ${formatZodError(error)}`);
    }
    throw error;
  }
}

function assertSafeOutPath(outPath: string, inputPaths: string[]): string {
  const cwd = path.resolve(process.cwd());
  const resolvedOut = path.resolve(cwd, outPath);

  if (resolvedOut !== cwd && !resolvedOut.startsWith(`${cwd}${path.sep}`)) {
    throw new CliError(`Unsafe --out path; output must stay inside current working directory: ${outPath}`);
  }

  const resolvedInputs = inputPaths.map((inputPath) => path.resolve(cwd, inputPath));
  if (resolvedInputs.includes(resolvedOut)) {
    throw new CliError("--out must not overwrite the work order, interrupt, or action input file.");
  }

  return resolvedOut;
}

async function writeReceipt(outPath: string, receipt: unknown): Promise<void> {
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, `${JSON.stringify(receipt, null, 2)}\n`, "utf8");
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const inputs = await loadInputs(args);
  const receipt = evaluateReceipt(inputs.workOrder, inputs.interrupt, inputs.proposedAction);

  if (args.outPath !== undefined) {
    const safeOutPath = assertSafeOutPath(args.outPath, [
      args.workOrderPath,
      args.interruptPath,
      args.actionPath
    ]);
    await writeReceipt(safeOutPath, receipt);
  }

  process.stdout.write(args.json ? `${JSON.stringify(receipt, null, 2)}\n` : formatReceiptReport(receipt));
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`agent-interrupt-receipt error: ${message}\n`);
  process.exit(1);
});
