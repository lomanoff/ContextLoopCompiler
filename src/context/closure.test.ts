import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { IslDocument } from "../schemas/isl.js";
import { islToVcir } from "../compile/isl-to-vcir.js";
import { verifyVcir } from "../verify/verifier.js";
import { emptyBundle } from "./ingest.js";
import { runContextClosure } from "./closure.js";

const closureDoc: IslDocument = {
  goals: [],
  invariants: [],
  fallbacks: [],
  capabilities: [],
  deny: [],
  shields: [],
  modules: [
    {
      name: "use",
      imports: [{ ref: "bundle:types/GreetingMessage" }],
      exports: [],
      nodes: [
        { id: "start", kind: "start" },
        { id: "end", kind: "end" },
      ],
      edges: [{ from: "start", to: "end" }],
      steps: [],
      slots: [],
    },
  ],
  contextNeeds: [
    {
      refs: [
        "file:types/greeting.ts#GreetingMessage",
        "bundle:types/GreetingMessage",
      ],
    },
  ],
  assertCtx: ['has(bundle:types/GreetingMessage)'],
  verify: true,
  moduleImports: [],
  interfaceBinds: [],
};

describe("runContextClosure", () => {
  it("closes when file ingest satisfies bundle refs", () => {
    const root = mkdtempSync(join(tmpdir(), "clc-closure-"));
    mkdirSync(join(root, "types"), { recursive: true });
    writeFileSync(
      join(root, "types", "greeting.ts"),
      "export interface GreetingMessage { text: string; }\n",
      "utf8",
    );

    const result = runContextClosure(closureDoc, {
      bundle: emptyBundle(),
      rootDir: root,
      maxRounds: 8,
    });
    assert.equal(result.closed, true);
    assert.equal(result.remainingNeeds.length, 0);
    assert.ok(result.rounds >= 1);
    assert.equal(result.lastIngest?.warnings.length ?? 0, 0);
    assert.match(result.bundleHash ?? "", /^sha256:[a-f0-9]{64}$/);

    const vcir = islToVcir(closureDoc);
    const verify = verifyVcir(vcir, closureDoc, result.bundle);
    assert.equal(verify.ok, true);
  });

  it("stops with remainingNeeds when file is missing", () => {
    const root = mkdtempSync(join(tmpdir(), "clc-closure-miss-"));
    const result = runContextClosure(closureDoc, {
      bundle: emptyBundle(),
      rootDir: root,
      maxRounds: 3,
    });
    assert.equal(result.closed, false);
    assert.ok(result.remainingNeeds.length > 0);
    assert.ok(
      result.remainingNeeds.some((r) => r.includes("GreetingMessage") || r.startsWith("file:")),
    );
  });
});