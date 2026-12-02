import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, it } from "node:test";
import { parseRefinementLedger } from "../schemas/ledger.js";
import { hashLedgerEntry, computeChainHash } from "./hash.js";
import {
  addLedgerEntry,
  initLedgerFromIsl,
  loadLedger,
  saveLedger,
} from "./ledger-ops.js";
import { validateMonotonicNarrowing } from "./narrow.js";

const HELLO_ISL = readFileSync(
  new URL("../../examples/hello-module.isl", import.meta.url),
  "utf8",
);

describe("refinement ledger schema and hash", () => {
  it("stable entry hash for same payload", () => {
    const payload = {
      id: "e0",
      level: "L3_isl" as const,
      content: "CAPABILITY pure",
      parentId: null,
    };
    const a = hashLedgerEntry(payload);
    const b = hashLedgerEntry(payload);
    assert.equal(a, b);
    assert.match(a, /^sha256:[a-f0-9]{64}$/);
  });

  it("chain hash changes when entry hash changes", () => {
    const h1 = hashLedgerEntry({
      id: "e0",
      level: "L0_nl",
      content: "hello",
      parentId: null,
    });
    const h2 = hashLedgerEntry({
      id: "e1",
      level: "L3_isl",
      content: "CAPABILITY pure",
      parentId: "e0",
    });
    const chain = computeChainHash([{ hash: h1 }, { hash: h2 }]);
    assert.notEqual(chain, h1);
    assert.match(chain, /^sha256:[a-f0-9]{64}$/);
  });

  it("init + add + roundtrip file", () => {
    const ledger = initLedgerFromIsl("examples/hello-module.isl", HELLO_ISL);
    parseRefinementLedger(ledger);
    const withL0 = addLedgerEntry(ledger, {
      level: "L0_nl",
      content: "Greet the user by name using safe console output.",
      parentId: "e0",
    });
    const dir = mkdtempSync(join(tmpdir(), "clc-ledger-"));
    const path = join(dir, "test.ledger.json");
    saveLedger(path, withL0);
    const loaded = loadLedger(path);
    assert.equal(loaded.entries.length, 2);
    assert.equal(loaded.anchor?.entryId, "e0");
  });
});

describe("refinement narrow", () => {
  it("accepts subset effects vs L3 anchor", () => {
    const base = initLedgerFromIsl("x.isl", HELLO_ISL);
    const ledger = addLedgerEntry(base, {
      level: "L0_nl",
      content: "Only pure io:write greeting — no net or exec.",
      parentId: "e0",
    });
    const result = validateMonotonicNarrowing(ledger);
    assert.equal(result.ok, true);
    assert.ok(result.anchorEffects.includes("pure"));
    assert.ok(result.anchorEffects.includes("io:write"));
  });

  it("rejects obvious widen vs L3", () => {
    const base = initLedgerFromIsl("x.isl", HELLO_ISL);
    const ledger = addLedgerEntry(base, {
      level: "L1_cases",
      content: "CAPABILITY net exec — call remote API",
      parentId: "e0",
    });
    const result = validateMonotonicNarrowing(ledger);
    assert.equal(result.ok, false);
    assert.ok(result.issues.some((i) => i.widenedEffects.includes("net")));
  });
});