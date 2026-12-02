import { sha256Tagged, stableStringify } from "../seal/hash.js";
import type { LedgerEntry, RefinementLedger } from "../schemas/ledger.js";

export type LedgerEntryHashInput = Pick<LedgerEntry, "id" | "level" | "content" | "parentId">;

export function hashLedgerEntry(input: LedgerEntryHashInput): string {
  return sha256Tagged(stableStringify(input));
}

export function computeChainHash(entries: Pick<LedgerEntry, "hash">[]): string {
  return sha256Tagged(stableStringify(entries.map((e) => e.hash)));
}

export function withEntryHash(
  input: LedgerEntryHashInput,
  extras?: { createdAt?: string },
): Omit<LedgerEntry, "hash"> & { hash: string } {
  const hash = hashLedgerEntry(input);
  return { ...input, hash, ...extras };
}

export function recomputeLedgerChain(ledger: RefinementLedger): RefinementLedger {
  const chainHash = computeChainHash(ledger.entries);
  return { ...ledger, chainHash };
}