import { readFileSync, writeFileSync } from "node:fs";
import {
  parseRefinementLedger,
  type RefinementLedger,
  type RefinementLevel,
  type LedgerEntry,
} from "../schemas/ledger.js";
import { computeChainHash, hashLedgerEntry, withEntryHash } from "./hash.js";

export const LEDGER_VERSION = "refinement-ledger/0.1" as const;

function nextEntryId(entries: LedgerEntry[]): string {
  const used = new Set(entries.map((e) => e.id));
  let n = entries.length;
  while (used.has(`e${n}`)) n += 1;
  return `e${n}`;
}

export function loadLedger(path: string): RefinementLedger {
  const raw = JSON.parse(readFileSync(path, "utf8"));
  const ledger = parseRefinementLedger(raw);
  assertLedgerIntegrity(ledger);
  return ledger;
}

export function saveLedger(path: string, ledger: RefinementLedger): void {
  const normalized = normalizeLedger(ledger);
  writeFileSync(path, `${JSON.stringify(normalized, null, 2)}\n`, "utf8");
}

export function assertLedgerIntegrity(ledger: RefinementLedger): void {
  const recomputed = computeChainHash(ledger.entries);
  if (recomputed !== ledger.chainHash) {
    throw new Error(
      `ledger: chainHash mismatch (file ${ledger.chainHash}, expected ${recomputed})`,
    );
  }
  for (const entry of ledger.entries) {
    const expected = hashLedgerEntry({
      id: entry.id,
      level: entry.level,
      content: entry.content,
      parentId: entry.parentId,
    });
    if (expected !== entry.hash) {
      throw new Error(`ledger: entry ${entry.id} hash mismatch`);
    }
  }
  const ids = new Set(ledger.entries.map((e) => e.id));
  for (const entry of ledger.entries) {
    if (entry.parentId !== null && !ids.has(entry.parentId)) {
      throw new Error(`ledger: entry ${entry.id} parentId ${entry.parentId} not found`);
    }
  }
}

export function normalizeLedger(ledger: RefinementLedger): RefinementLedger {
  const chainHash = computeChainHash(ledger.entries);
  return { ...ledger, version: LEDGER_VERSION, chainHash };
}

export function initLedgerFromIsl(islPath: string, islSource: string): RefinementLedger {
  const id = "e0";
  const entry = withEntryHash({
    id,
    level: "L3_isl",
    content: islSource,
    parentId: null,
  });
  const entries = [entry];
  return {
    version: LEDGER_VERSION,
    anchor: { islPath, entryId: id },
    chainHash: computeChainHash(entries),
    entries,
  };
}

export interface AddLedgerEntryInput {
  level: RefinementLevel;
  content: string | Record<string, unknown>;
  parentId?: string | null;
  createdAt?: string;
}

export function addLedgerEntry(
  ledger: RefinementLedger,
  input: AddLedgerEntryInput,
): RefinementLedger {
  const id = nextEntryId(ledger.entries);
  let parentId = input.parentId;
  if (parentId === undefined) {
    parentId = ledger.entries.length > 0 ? ledger.entries[ledger.entries.length - 1]!.id : null;
  }
  const entry = withEntryHash(
    {
      id,
      level: input.level,
      content: input.content,
      parentId,
    },
    input.createdAt ? { createdAt: input.createdAt } : undefined,
  );
  const entries = [...ledger.entries, entry];
  return normalizeLedger({ ...ledger, entries });
}