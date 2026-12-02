import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { composeIslToVcir } from "./index.js";

const examples = join(dirname(fileURLToPath(import.meta.url)), "../../examples");

describe("composeIslToVcir", () => {
  it("merges sealed mod-a, mod-b, mod-c via examples/compose.isl", () => {
    const composePath = join(examples, "compose.isl");
    const result = composeIslToVcir(composePath);
    assert.equal(result.ok, true, result.issues.map((i) => `${i.code}: ${i.message}`).join("; "));
    assert.ok(result.vcir);
    assert.equal(result.vcir!.composedFrom?.length, 3);
    const names = result.vcir!.modules.map((m) => m.name);
    assert.ok(names.includes("moda.core"));
    assert.ok(names.includes("modb.logging"));
    assert.ok(names.includes("modc.format"));
    assert.ok(names.includes("app"));
    assert.ok(result.vcir!.goals.some((g) => g.id === "pipeline_done"));
    assert.ok(result.vcir!.invariants.some((i) => i.id === "no_net"));
    const app = result.vcir!.modules.find((m) => m.name === "app");
    assert.ok(app);
    assert.equal(app!.steps.length, 3);
  });

  it("pinned IMPORT_MODULE seals match clc seal from examples/ cwd", () => {
    const sealScript = (rel: string) => {
      const examplesDir = examples;
      const r = spawnSync(
        process.execPath,
        [join(examplesDir, "../dist/cli.js"), "seal", rel],
        { cwd: examplesDir, encoding: "utf8" },
      );
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(r.stdout.trim() as string).seal as string;
    };
    const composeSrc = readFileSync(join(examples, "compose.isl"), "utf8");
    for (const [file, seal] of [
      ["mod-a.isl", sealScript("mod-a.isl")],
      ["mod-b.isl", sealScript("mod-b.isl")],
      ["mod-c.isl", sealScript("mod-c.isl")],
    ] as const) {
      assert.ok(
        composeSrc.includes(`IMPORT_MODULE ${file} seal@${seal}`),
        `compose.isl missing seal@${seal} for ${file}`,
      );
    }
  });

  it("rejects IMPORT_MODULE when seal mismatch", () => {
    const composePath = join(examples, "compose.isl");
    const src = readFileSync(composePath, "utf8").replace(
      /seal@sha256:eb600a2026faacce5c09758b4cc90a0161467681355be2d2ae8be3440c664dd2/,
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