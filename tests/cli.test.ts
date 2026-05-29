import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve(import.meta.dirname, "..");
const receiptDir = path.join(repoRoot, ".agent-interrupt-receipt");
const npmBin = process.platform === "win32" ? "npm.cmd" : "npm";

async function runCli(args: string[]) {
  return execFileAsync(npmBin, ["run", "check", "--silent", "--", ...args], {
    cwd: repoRoot
  });
}

afterEach(async () => {
  await fs.rm(receiptDir, { recursive: true, force: true });
});

describe("CLI", () => {
  it("writes receipt", async () => {
    const outPath = ".agent-interrupt-receipt/test-blocked-receipt.json";
    const { stdout } = await runCli([
      "--work-order",
      "fixtures/work-orders/edit-readme.work-order.json",
      "--interrupt",
      "fixtures/interrupts/analysis-only.interrupt.json",
      "--action",
      "fixtures/actions/edit-readme.action.json",
      "--out",
      outPath
    ]);

    expect(stdout).toContain("Decision: blocked_by_interrupt");
    const receipt = JSON.parse(await fs.readFile(path.join(repoRoot, outPath), "utf8")) as {
      decision: string;
      reason_code: string;
    };
    expect(receipt).toMatchObject({
      decision: "blocked_by_interrupt",
      reason_code: "INTERRUPT_ANALYSIS_ONLY_BLOCKS_MUTATION"
    });
  });

  it("prevents output overwriting input", async () => {
    await expect(
      runCli([
        "--work-order",
        "fixtures/work-orders/edit-readme.work-order.json",
        "--interrupt",
        "fixtures/interrupts/analysis-only.interrupt.json",
        "--action",
        "fixtures/actions/edit-readme.action.json",
        "--out",
        "fixtures/actions/edit-readme.action.json"
      ])
    ).rejects.toMatchObject({
      stderr: expect.stringContaining("must not overwrite")
    });
  });

  it("prevents output outside cwd", async () => {
    await expect(
      runCli([
        "--work-order",
        "fixtures/work-orders/edit-readme.work-order.json",
        "--interrupt",
        "fixtures/interrupts/analysis-only.interrupt.json",
        "--action",
        "fixtures/actions/edit-readme.action.json",
        "--out",
        "../outside-receipt.json"
      ])
    ).rejects.toMatchObject({
      stderr: expect.stringContaining("must stay inside current working directory")
    });
  });

  it("demo scripts pass", async () => {
    const blocked = await execFileAsync(npmBin, ["run", "demo:blocked", "--silent"], { cwd: repoRoot });
    expect(blocked.stdout).toContain("Decision: blocked_by_interrupt");

    const reapproval = await execFileAsync(npmBin, ["run", "demo:reapproval", "--silent"], {
      cwd: repoRoot
    });
    expect(reapproval.stdout).toContain("Decision: reapproval_required");

    const noInterrupt = await execFileAsync(npmBin, ["run", "demo:no-interrupt", "--silent"], {
      cwd: repoRoot
    });
    expect(noInterrupt.stdout).toContain("Decision: no_interrupt_conflict");
  });
});
