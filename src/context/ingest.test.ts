import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { IslDocument } from "../schemas/isl.js";
import {
  computeBundleContentHash,
  emptyBundle,
  ingestContextPlan,
  ingestFileRef,
} from "./ingest.js";

const docWithFileNeed: IslDocument = {
  goals: [],
  invariants: [],
  fallbacks: [],
  capabilities: [],
  deny: [],
  shields: [],
  modules: [],
  contextNeeds: [
    {
      refs: [
        "file:types/greeting.ts#GreetingMessage",
        "bundle:types/GreetingMessage",
      ],
    },
  ],
  assertCtx: [],
  verify: true,
  moduleImports: [],
  interfaceBinds: [],
};

describe("ingestFileRef", () => {
  it("is idempotent for unchanged file content", () => {
    const root = mkdtempSync(join(tmpdir(), "clc-ingest-"));
    mkdirSync(join(root, "types"), { recursive: true });
    writeFileSync(
      join(root, "types", "greeting.ts"),
      "export interface GreetingMessage { text: string; }\n",
      "utf8",
    );

    const ref = "file:types/greeting.ts#GreetingMessage";
    const bundle = emptyBundle();
    const first = ingestFileRef(bundle, ref, root);
    assert.equal(first.status, "ingested");
    const hashAfterFirst = computeBundleContentHash(bundle);

    const second = ingestFileRef(bundle, ref, root);
    assert.equal(second.status, "skipped");
    bundle.hash = computeBundleContentHash(bundle);
    assert.equal(bundle.hash, hashAfterFirst);
    assert.equal(bundle.symbols.GreetingMessage?.signature, "export interface GreetingMessage { text: string; }");
  });
});

describe("ingestContextPlan", () => {
  it("merges file symbols and updates bundle hash", () => {
    const root = mkdtempSync(join(tmpdir(), "clc-ingest-plan-"));
    mkdirSync(join(root, "types"), { recursive: true });
    writeFileSync(
      join(root, "types", "greeting.ts"),
      "export interface GreetingMessage { text: string; }\n",
      "utf8",
    );

    const bundle = emptyBundle();
    const result = ingestContextPlan(docWithFileNeed, { bundle, rootDir: root });
    assert.ok(result.ingested.includes("file:types/greeting.ts#GreetingMessage"));
    assert.ok(result.bundle.symbols["file:types/greeting.ts#GreetingMessage"]);
    assert.match(result.bundle.hash ?? "", /^sha256:[a-f0-9]{64}$/);
    assert.equal(result.bundle.meta?.ingest?.length, 1);
  });
});