import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { composeIslToVcir } from "./index.js";

const examples = join(dirname(fileURLToPath(import.meta.url)), "../../examples");

describe("composeIslToVcir", () => {
  it("merges sealed mod-a and mod-b via examples/compose.isl", () => {
    const composePath = join(examples, "compose.isl");
    const result = composeIslToVcir(composePath);
    assert.equal(result.ok, true, result.issues.map((i) => `${i.code}: ${i.message}`).join("; "));
    assert.ok(result.vcir);
    assert.equal(result.vcir!.composedFrom?.length, 2);
    const names = result.vcir!.modules.map((m) => m.name);
    assert.ok(names.includes("moda.core"));
    assert.ok(names.includes("modb.logging"));
    assert.ok(names.includes("app"));
  });

  it("rejects IMPORT_MODULE when seal mismatch", () => {
    const composePath = join(examples, "compose.isl");
    const src = readFileSync(composePath, "utf8").replace(
      /seal@sha256:c3600cb391d4e5d43b02ea85392ade2520e16ee9d69092fcf22f3849a49e2208/,
      "seal@sha256:0000000000000000000000000000000000000000000000000000000000000000",
    );
    const tmpDir = mkdtempSync(join(tmpdir(), "clc-compose-"));
    copyFileSync(join(examples, "mod-a.isl"), join(tmpDir, "mod-a.isl"));
    copyFileSync(join(examples, "mod-b.isl"), join(tmpDir, "mod-b.isl"));
    const tmp = join(tmpDir, "compose.isl");
    writeFileSync(tmp, src, "utf8");
    const result = composeIslToVcir(tmp);
    assert.equal(result.ok, false);
    assert.ok(result.issues.some((i) => i.code === "compose.seal_mismatch"));
  });
});