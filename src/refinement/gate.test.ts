import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { addLedgerEntry, initLedgerFromIsl, saveLedger } from "./ledger-ops.js";
import { runRefinementCompileGate } from "./gate.js";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const cli = join(repoRoot, "dist/cli.js");
const helloIsl = join(repoRoot, "examples/hello-module.isl");
const helloLedger = join(repoRoot, "examples/refinement/hello.ledger.json");
const helloBundle = join(repoRoot, "examples/bundle.json");

describe("refinement compile gate", () => {
  it("passes hello.ledger.json against hello-module.isl", () => {
    const result = runRefinementCompileGate({
      ledgerPath: helloLedger,
      islPath: helloIsl,
      cwd: repoRoot,
    });
    assert.equal(result.ok, true, result.issues.map((i) => i.message).join("; "));
  });

  it("rejects isl path mismatch vs ledger anchor", () => {
    const result = runRefinementCompileGate({
      ledgerPath: helloLedger,
      islPath: "examples/order-cancel.isl",
      cwd: repoRoot,
    });
    assert.equal(result.ok, false);
    assert.ok(
      result.issues.some((i) => i.code === "refine.narrow" && i.message.includes("mismatch")),
    );
  });

  it("rejects ledger with widening entry", () => {
    const dir = mkdtempSync(join(tmpdir(), "clc-gate-"));
    const ledgerPath = join(dir, "bad.ledger.json");
    const base = initLedgerFromIsl("examples/hello-module.isl", "CAPABILITY pure io:write\n");
    const widened = addLedgerEntry(base, {
      level: "L1_cases",
      content: "CAPABILITY net exec",
      parentId: "e0",
    });
    saveLedger(ledgerPath, widened);
    const result = runRefinementCompileGate({
      ledgerPath,
      islPath: helloIsl,
      cwd: repoRoot,
    });
    assert.equal(result.ok, false);
    assert.ok(result.issues.every((i) => i.code === "refine.narrow"));
  });
});

describe("verify --ledger integration", () => {
  it("verify ok with hello ledger", () => {
    const r = spawnSync(
      process.execPath,
      [cli, "verify", helloIsl, "--bundle", helloBundle, "--ledger", helloLedger],
      { cwd: repoRoot, encoding: "utf8" },
    );
    assert.equal(r.status, 0, r.stderr || r.stdout);
    assert.match(r.stdout, /verify: ok/);
  });

  it("verify fails with widening ledger", () => {
    const dir = mkdtempSync(join(tmpdir(), "clc-gate-cli-"));
    const ledgerPath = join(dir, "bad.ledger.json");
    const base = initLedgerFromIsl("examples/hello-module.isl", "CAPABILITY pure io:write\n");
    saveLedger(
      ledgerPath,
      addLedgerEntry(base, {
        level: "L1_cases",
        content: "STEP x net:fetch",
        parentId: "e0",
      }),
    );
    const r = spawnSync(
      process.execPath,
      [cli, "verify", helloIsl, "--bundle", helloBundle, "--ledger", ledgerPath],
      { cwd: repoRoot, encoding: "utf8" },
    );
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /refine\.narrow:/);
  });
});