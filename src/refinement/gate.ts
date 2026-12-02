import { resolve } from "node:path";
import { loadLedger } from "./ledger-ops.js";
import { validateMonotonicNarrowing } from "./narrow.js";

export interface RefineGateIssue {
  code: "refine.narrow";
  message: string;
}

export interface RefineGateResult {
  ok: boolean;
  issues: RefineGateIssue[];
}

export interface RefinementCompileGateInput {
  ledgerPath: string;
  islPath: string;
  cwd?: string;
}

function resolveFromCwd(path: string, cwd: string): string {
  return resolve(cwd, path);
}

export function runRefinementCompileGate(input: RefinementCompileGateInput): RefineGateResult {
  const cwd = input.cwd ?? process.cwd();
  const issues: RefineGateIssue[] = [];
  const ledgerFile = resolveFromCwd(input.ledgerPath, cwd);
  const compileIsl = resolveFromCwd(input.islPath, cwd);

  let ledger;
  try {
    ledger = loadLedger(ledgerFile);
  } catch (err) {
    return {
      ok: false,
      issues: [
        {
          code: "refine.narrow",
          message: err instanceof Error ? err.message : String(err),
        },
      ],
    };
  }

  const anchorIsl = ledger.anchor?.islPath;
  if (!anchorIsl) {
    issues.push({
      code: "refine.narrow",
      message: "ledger missing anchor.islPath",
    });
  } else {
    const anchoredIsl = resolveFromCwd(anchorIsl, cwd);
    if (anchoredIsl !== compileIsl) {
      issues.push({
        code: "refine.narrow",
        message: `anchor islPath mismatch (ledger ${anchorIsl}, compile ${input.islPath})`,
      });
    }
  }

  const narrow = validateMonotonicNarrowing(ledger);
  if (!narrow.ok) {
    for (const issue of narrow.issues) {
      issues.push({
        code: "refine.narrow",
        message: issue.entryId
          ? `[${issue.entryId}] ${issue.message}`
          : issue.message,
      });
    }
  }

  return { ok: issues.length === 0, issues };
}