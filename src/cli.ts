#!/usr/bin/env node
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { Command } from "commander";
import { islToVcir } from "./compile/isl-to-vcir.js";
import { emitRustSkeleton } from "./emit/rust.js";
import { emitTypeScriptSkeleton } from "./emit/typescript.js";
import { parseAndValidateIsl } from "./parser/index.js";
import { assertBundleClosureReady, parseBundle } from "./schemas/bundle.js";
import { contextPlanRefs } from "./context/plan.js";
import { emptyBundle, ingestContextPlan } from "./context/ingest.js";
import { runContextClosure } from "./context/closure.js";
import { fillTypeScriptModules } from "./fill/typescript.js";
import { fillRustModules } from "./fill/rust.js";
import { parseLlmProviderId, defaultLlmProviderFromEnv } from "./fill/llm-provider.js";
import { runTscOracle } from "./fill/tsc-oracle.js";
import { runCargoOracle } from "./fill/cargo-oracle.js";
import { checkVcirGovernor } from "./governor/check.js";
import { verifyVcir, type VerifyIssue } from "./verify/verifier.js";
import { buildSbpSeal } from "./seal/index.js";
import { composeIslToVcir } from "./compose/index.js";
import { RefinementLevelSchema } from "./schemas/ledger.js";
import {
  addLedgerEntry,
  initLedgerFromIsl,
  loadLedger,
  saveLedger,
} from "./refinement/ledger-ops.js";
import { validateMonotonicNarrowing } from "./refinement/narrow.js";
import { runRefinementCompileGate } from "./refinement/gate.js";

const program = new Command();

program.name("clc").description("Context Loop Compiler (CLC) MVP").version("0.0.1");

function loadIsl(path: string) {
  const source = readFileSync(path, "utf8");
  return parseAndValidateIsl(source);
}

function loadBundle(path: string | undefined) {
  if (!path) return undefined;
  const raw = JSON.parse(readFileSync(path, "utf8"));
  return parseBundle(raw);
}

function requiredBundleHash(requireBundle: string): string {
  return requireBundle.startsWith("bundle@") ? requireBundle.slice("bundle@".length) : requireBundle;
}

function printVerifyIssues(issues: VerifyIssue[]): void {
  for (const issue of issues) {
    const loc = issue.module ? `[${issue.module}] ` : "";
    console.error(`${issue.code}: ${loc}${issue.message}`);
    if (issue.hint) console.error(`  hint: ${issue.hint}`);
  }
}

function runRefinementGateOrExit(islPath: string, ledgerPath: string | undefined): boolean {
  if (!ledgerPath) return true;
  const gate = runRefinementCompileGate({ ledgerPath, islPath });
  if (!gate.ok) {
    for (const issue of gate.issues) {
      console.error(`${issue.code}: ${issue.message}`);
    }
    process.exitCode = 1;
    return false;
  }
  return true;
}

program
  .command("compose <isl>")
  .description("Verify sealed submodules (IMPORT_MODULE), merge VCIR, run verifier v1")
  .option("--bundle <path>", "Context Bundle JSON (shared by root and imports)")
  .action((islPath: string, opts: { bundle?: string }) => {
    const bundle = loadBundle(opts.bundle);
    const result = composeIslToVcir(islPath, bundle);
    if (!result.ok || !result.vcir) {
      printVerifyIssues(result.issues);
      process.exitCode = 1;
      return;
    }
    console.log(JSON.stringify(result.vcir, null, 2));
  });

program
  .command("seal <isl>")
  .description("Verify ISL → VCIR and emit Sealed Build Packet (SBP) metadata as JSON")
  .option("--bundle <path>", "Context Bundle JSON")
  .option("--ledger <path>", "Refinement ledger: run narrow gate before compile")
  .action((islPath: string, opts: { bundle?: string; ledger?: string }) => {
    if (!runRefinementGateOrExit(islPath, opts.ledger)) return;
    const source = readFileSync(islPath, "utf8");
    const { document, errors } = loadIsl(islPath);
    if (errors.length > 0) {
      for (const e of errors) console.error(e);
      process.exitCode = 1;
      return;
    }
    const bundle = loadBundle(opts.bundle);
    const vcir = islToVcir(document);
    const result = verifyVcir(vcir, document, bundle);
    if (!result.ok) {
      printVerifyIssues(result.issues);
      process.exitCode = 1;
      return;
    }
    const seal = buildSbpSeal(islPath, source, vcir, bundle);
    if (document.requireBundle) {
      const required = requiredBundleHash(document.requireBundle);
      if (seal.bundleHash !== required) {
        console.error(
          `seal: REQUIRE bundle mismatch (expected ${required}, got ${seal.bundleHash})`,
        );
        process.exitCode = 1;
        return;
      }
    }
    console.log(JSON.stringify(seal, null, 2));
  });

program
  .command("verify <isl>")
  .description("Verify ISL (parse + v0 checks against optional Context Bundle)")
  .option("--bundle <path>", "Context Bundle JSON")
  .option("--ledger <path>", "Refinement ledger: run narrow gate before compile")
  .action((islPath: string, opts: { bundle?: string; ledger?: string }) => {
    if (!runRefinementGateOrExit(islPath, opts.ledger)) return;
    const { document, errors } = loadIsl(islPath);
    if (errors.length > 0) {
      for (const e of errors) console.error(e);
      process.exitCode = 1;
      return;
    }
    const bundle = loadBundle(opts.bundle);
    if (document.moduleImports.length > 0) {
      const composed = composeIslToVcir(islPath, bundle);
      if (!composed.ok) {
        printVerifyIssues(composed.issues);
        process.exitCode = 1;
        return;
      }
      console.log("verify: ok (composed)");
      return;
    }
    const vcir = islToVcir(document);
    const result = verifyVcir(vcir, document, bundle);
    if (!result.ok) {
      printVerifyIssues(result.issues);
      process.exitCode = 1;
      return;
    }
    console.log("verify: ok");
  });

function emitIslToDir(
  islPath: string,
  opts: { out: string; bundle?: string; skipVerify?: boolean; ledger?: string },
  emit: (vcir: ReturnType<typeof islToVcir>) => { path: string; content: string }[],
) {
  if (!runRefinementGateOrExit(islPath, opts.ledger)) return;
  const { document, errors } = loadIsl(islPath);
  if (errors.length > 0) {
    for (const e of errors) console.error(e);
    process.exitCode = 1;
    return;
  }
  const bundle = loadBundle(opts.bundle);
  const vcir = islToVcir(document);
  if (document.verify !== false && !opts.skipVerify) {
    const result = verifyVcir(vcir, document, bundle);
    if (!result.ok) {
      printVerifyIssues(result.issues);
      process.exitCode = 1;
      return;
    }
  }
  const files = emit(vcir);
  const outDir = resolve(opts.out);
  for (const f of files) {
    const full = join(outDir, f.path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, f.content, "utf8");
    console.log(`wrote ${full}`);
  }
}

program
  .command("emit-ts <isl>")
  .description("Emit TypeScript skeleton from verified ISL → VCIR")
  .option("-o, --out <dir>", "Output directory", "generated")
  .option("--bundle <path>", "Context Bundle JSON")
  .option("--ledger <path>", "Refinement ledger: run narrow gate before compile")
  .option("--skip-verify", "Emit even if verification fails")
  .action(
    (islPath: string, opts: { out: string; bundle?: string; skipVerify?: boolean; ledger?: string }) => {
      emitIslToDir(islPath, opts, emitTypeScriptSkeleton);
    },
  );

program
  .command("emit-rust <isl>")
  .description("Emit Rust skeleton from verified ISL → VCIR")
  .option("-o, --out <dir>", "Output directory", "generated-rust")
  .option("--bundle <path>", "Context Bundle JSON")
  .option("--ledger <path>", "Refinement ledger: run narrow gate before compile")
  .option("--skip-verify", "Emit even if verification fails")
  .action(
    (islPath: string, opts: { out: string; bundle?: string; skipVerify?: boolean; ledger?: string }) => {
      emitIslToDir(islPath, opts, emitRustSkeleton);
    },
  );

program
  .command("fill-ts <isl>")
  .description("Fill SLOT stubs in emitted TypeScript, then typecheck with tsc --noEmit")
  .option("-o, --out <dir>", "Emitted TypeScript directory", "generated")
  .option("--bundle <path>", "Context Bundle JSON (for verify)")
  .option("--ledger <path>", "Refinement ledger: run narrow gate before compile")
  .option("--templates <dir>", "Slot fill templates (*.template)", "examples/slots")
  .option(
    "--llm <mode>",
    "LLM slot-fill provider (dry-run | openai); default from CLC_LLM_PROVIDER or dry-run",
  )
  .option("--skip-verify", "Fill even if verification fails")
  .option("--skip-tsc", "Fill only; do not run tsc oracle")
  .action(
    (
      islPath: string,
      opts: {
        out: string;
        bundle?: string;
        ledger?: string;
        templates: string;
        llm?: string;
        skipVerify?: boolean;
        skipTsc?: boolean;
      },
    ) => {
      if (!runRefinementGateOrExit(islPath, opts.ledger)) return;
      const { document, errors } = loadIsl(islPath);
      if (errors.length > 0) {
        for (const e of errors) console.error(e);
        process.exitCode = 1;
        return;
      }
      const bundle = loadBundle(opts.bundle);
      const vcir = islToVcir(document);
      if (document.verify !== false && !opts.skipVerify) {
        const result = verifyVcir(vcir, document, bundle);
        if (!result.ok) {
          printVerifyIssues(result.issues);
          process.exitCode = 1;
          return;
        }
      }
      const outDir = resolve(opts.out);
      const templateDir = resolve(opts.templates);
      let llmProvider;
      try {
        llmProvider = opts.llm
          ? parseLlmProviderId(opts.llm)
          : defaultLlmProviderFromEnv();
      } catch (err) {
        console.error(err instanceof Error ? err.message : String(err));
        process.exitCode = 1;
        return;
      }
      let fillResult: { paths: string[]; filled: string[] };
      try {
        fillResult = fillTypeScriptModules(vcir, outDir, {
          templateDir,
          llmProvider,
        });
      } catch (err) {
        console.error(err instanceof Error ? err.message : String(err));
        process.exitCode = 1;
        return;
      }
      for (const p of fillResult.paths) {
        console.log(`filled ${p}`);
      }
      for (const id of fillResult.filled) {
        console.log(`  slot ${id}`);
      }
      if (opts.skipTsc) {
        console.log("fill-ts: ok (tsc skipped)");
        return;
      }
      const tsc = runTscOracle(outDir);
      if (tsc.stdout) process.stdout.write(tsc.stdout);
      if (tsc.stderr) process.stderr.write(tsc.stderr);
      if (!tsc.ok) {
        console.error("fill-ts: tsc failed");
        process.exitCode = 1;
        return;
      }
      console.log("fill-ts: tsc ok");
    },
  );

program
  .command("fill-rust <isl>")
  .description("Fill SLOT unimplemented! stubs in emitted Rust, then cargo check")
  .option("-o, --out <dir>", "Emitted Rust crate directory", "generated-rust")
  .option("--bundle <path>", "Context Bundle JSON (for verify)")
  .option("--templates <dir>", "Slot fill templates (*.template)", "examples/slots")
  .option("--skip-verify", "Fill even if verification fails")
  .option("--skip-cargo", "Fill only; do not run cargo check")
  .action(
    (
      islPath: string,
      opts: {
        out: string;
        bundle?: string;
        templates: string;
        skipVerify?: boolean;
        skipCargo?: boolean;
      },
    ) => {
      const { document, errors } = loadIsl(islPath);
      if (errors.length > 0) {
        for (const e of errors) console.error(e);
        process.exitCode = 1;
        return;
      }
      const bundle = loadBundle(opts.bundle);
      const vcir = islToVcir(document);
      if (document.verify !== false && !opts.skipVerify) {
        const result = verifyVcir(vcir, document, bundle);
        if (!result.ok) {
          printVerifyIssues(result.issues);
          process.exitCode = 1;
          return;
        }
      }
      const outDir = resolve(opts.out);
      const templateDir = resolve(opts.templates);
      let fillResult: { paths: string[]; filled: string[] };
      try {
        fillResult = fillRustModules(vcir, outDir, { templateDir });
      } catch (err) {
        console.error(err instanceof Error ? err.message : String(err));
        process.exitCode = 1;
        return;
      }
      for (const p of fillResult.paths) {
        console.log(`filled ${p}`);
      }
      for (const id of fillResult.filled) {
        console.log(`  slot ${id}`);
      }
      if (opts.skipCargo) {
        console.log("fill-rust: ok (cargo skipped)");
        return;
      }
      const cargo = runCargoOracle(outDir);
      if (cargo.skipped) {
        console.log(`fill-rust: ok (cargo skipped: ${cargo.skipReason})`);
        return;
      }
      if (cargo.stdout) process.stdout.write(cargo.stdout);
      if (cargo.stderr) process.stderr.write(cargo.stderr);
      if (!cargo.ok) {
        console.error("fill-rust: cargo check failed");
        process.exitCode = 1;
        return;
      }
      console.log("fill-rust: cargo ok");
    },
  );

const context = program.command("context").description("Context Loop");

context
  .command("plan <isl>")
  .description("List CONTEXT need refs as JSON (for context loop planning)")
  .action((islPath: string) => {
    const { document, errors } = loadIsl(islPath);
    if (errors.length > 0) {
      for (const e of errors) console.error(e);
      process.exitCode = 1;
      return;
    }
    const refs = contextPlanRefs(document);
    console.log(JSON.stringify(refs, null, 2));
  });

context
  .command("ingest <isl>")
  .description("Resolve CONTEXT need file: slices under --root and merge into bundle JSON")
  .requiredOption("--bundle <path>", "Context Bundle JSON (created or updated)")
  .requiredOption("--root <dir>", "Root directory for file: refs")
  .action((islPath: string, opts: { bundle: string; root: string }) => {
    const { document, errors } = loadIsl(islPath);
    if (errors.length > 0) {
      for (const e of errors) console.error(e);
      process.exitCode = 1;
      return;
    }
    const bundlePath = resolve(opts.bundle);
    let bundle = emptyBundle();
    if (existsSync(bundlePath)) {
      bundle = loadBundle(bundlePath) ?? emptyBundle();
    }
    const rootDir = resolve(opts.root);
    const result = ingestContextPlan(document, { bundle, rootDir });
    for (const w of result.warnings) console.error(`ingest: warning: ${w}`);
    mkdirSync(dirname(bundlePath), { recursive: true });
    writeFileSync(bundlePath, `${JSON.stringify(result.bundle, null, 2)}\n`, "utf8");
    console.log(
      JSON.stringify(
        {
          ingested: result.ingested,
          skipped: result.skipped,
          bundleHash: result.bundle.hash,
        },
        null,
        2,
      ),
    );
  });

context
  .command("closure <isl>")
  .description("Loop CONTEXT plan → ingest until bundle refs resolve or --max-rounds")
  .option("--bundle <path>", "Context Bundle JSON (read/write)", "context-closure-bundle.json")
  .option("--root <dir>", "Root directory for file: refs", ".")
  .option("--max-rounds <n>", "Maximum ingest rounds", "8")
  .action(
    (islPath: string, opts: { bundle: string; root: string; maxRounds: string }) => {
      const { document, errors } = loadIsl(islPath);
      if (errors.length > 0) {
        for (const e of errors) console.error(e);
        process.exitCode = 1;
        return;
      }
      const bundlePath = resolve(opts.bundle);
      let bundle = emptyBundle();
      if (existsSync(bundlePath)) {
        bundle = loadBundle(bundlePath) ?? emptyBundle();
      }
      try {
        assertBundleClosureReady(bundle);
      } catch (e) {
        console.error(String(e));
        process.exitCode = 1;
        return;
      }
      const maxRounds = Math.max(1, Number.parseInt(opts.maxRounds, 10) || 8);
      const rootDir = resolve(opts.root);
      const result = runContextClosure(document, { bundle, rootDir, maxRounds });
      for (const w of result.lastIngest?.warnings ?? []) {
        console.error(`closure: warning: ${w}`);
      }
      mkdirSync(dirname(bundlePath), { recursive: true });
      writeFileSync(bundlePath, `${JSON.stringify(result.bundle, null, 2)}\n`, "utf8");
      const payload = {
        closed: result.closed,
        rounds: result.rounds,
        remainingNeeds: result.remainingNeeds,
        bundlePath,
        bundleHash: result.bundleHash,
      };
      console.log(JSON.stringify(payload, null, 2));
      if (!result.closed) process.exitCode = 1;
    },
  );

context
  .command("help")
  .description("Context loop subcommands")
  .action(() => {
    console.log(`clc context — Context Loop Compiler closure pipeline

Subcommands:
  plan <file.isl>              JSON list of refs from CONTEXT need lines
  ingest <file.isl> --bundle --root   Merge file: need slices into bundle (idempotent)
  closure <file.isl> [--bundle --root --max-rounds]   Plan → ingest loop until closed
  help                         This message

Planned (not in MVP):
  freeze                       Append snapshot to bundle with incremental hash

Pass a frozen bundle JSON to verify/emit-ts with --bundle.`);
  });

program
  .command("vcir <isl>")
  .description("Print VCIR JSON")
  .action((islPath: string) => {
    const { document, errors } = loadIsl(islPath);
    if (errors.length > 0) {
      for (const e of errors) console.error(e);
      process.exitCode = 1;
      return;
    }
    const vcir = islToVcir(document);
    console.log(JSON.stringify(vcir, null, 2));
  });

const governor = program.command("governor").description("Semantic Governor checks");

governor
  .command("check <isl>")
  .description("Report dangerous STEP effects vs CAPABILITY/DENY/SHIELD (JSON)")
  .option("--bundle <path>", "Context Bundle JSON (optional, for full verify context)")
  .action((islPath: string, _opts: { bundle?: string }) => {
    const { document, errors } = loadIsl(islPath);
    if (errors.length > 0) {
      console.error(JSON.stringify({ ok: false, parseErrors: errors }, null, 2));
      process.exitCode = 1;
      return;
    }
    const vcir = islToVcir(document);
    const report = checkVcirGovernor(vcir, { shields: document.shields });
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exitCode = 1;
  });

program
  .command("parse <isl>")
  .description("Parse ISL and report syntax errors")
  .action((islPath: string) => {
    const { errors } = loadIsl(islPath);
    if (errors.length > 0) {
      for (const e of errors) console.error(e);
      process.exitCode = 1;
      return;
    }
    console.log("parse: ok");
  });

const refine = program.command("refine").description("Refinement Ledger (NL → approved ISL)");

refine
  .command("init <ledger.json>")
  .description("Bootstrap ledger with L3_isl anchor from an ISL file")
  .requiredOption("--isl <path>", "Approved ISL source file")
  .action((ledgerPath: string, opts: { isl: string }) => {
    const islPath = resolve(opts.isl);
    const source = readFileSync(islPath, "utf8");
    const ledger = initLedgerFromIsl(islPath, source);
    const out = resolve(ledgerPath);
    saveLedger(out, ledger);
    console.log(
      JSON.stringify(
        { ledgerPath: out, anchorEntryId: ledger.anchor?.entryId, chainHash: ledger.chainHash },
        null,
        2,
      ),
    );
  });

refine
  .command("add <ledger.json>")
  .description("Append a refinement step; recompute entry and chain hashes")
  .requiredOption("--level <level>", "L0_nl | L1_cases | L2_sketch | L3_isl")
  .option("--text <text>", "String content for the entry")
  .option("--json <json>", "JSON object content (overrides --text)")
  .option("--parent <id>", "parent entry id (default: last entry)")
  .action(
    (
      ledgerPath: string,
      opts: { level: string; text?: string; json?: string; parent?: string },
    ) => {
      let level: ReturnType<typeof RefinementLevelSchema.parse>;
      try {
        level = RefinementLevelSchema.parse(opts.level);
      } catch {
        console.error(`refine add: invalid --level ${opts.level}`);
        process.exitCode = 1;
        return;
      }
      let content: string | Record<string, unknown>;
      if (opts.json) {
        try {
          const parsed = JSON.parse(opts.json) as unknown;
          if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
            throw new Error("content must be a JSON object");
          }
          content = parsed as Record<string, unknown>;
        } catch (err) {
          console.error(err instanceof Error ? err.message : String(err));
          process.exitCode = 1;
          return;
        }
      } else if (opts.text !== undefined) {
        content = opts.text;
      } else {
        console.error("refine add: provide --text or --json");
        process.exitCode = 1;
        return;
      }
      const path = resolve(ledgerPath);
      let ledger;
      try {
        ledger = loadLedger(path);
      } catch (err) {
        console.error(err instanceof Error ? err.message : String(err));
        process.exitCode = 1;
        return;
      }
      const parentId = opts.parent !== undefined ? opts.parent : undefined;
      const updated = addLedgerEntry(ledger, {
        level,
        content,
        parentId: parentId === undefined ? undefined : parentId,
      });
      saveLedger(path, updated);
      const last = updated.entries[updated.entries.length - 1]!;
      console.log(
        JSON.stringify(
          { entryId: last.id, level: last.level, hash: last.hash, chainHash: updated.chainHash },
          null,
          2,
        ),
      );
    },
  );

refine
  .command("show <ledger.json>")
  .description("Print ledger JSON (validated)")
  .action((ledgerPath: string) => {
    try {
      const ledger = loadLedger(resolve(ledgerPath));
      console.log(JSON.stringify(ledger, null, 2));
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  });

refine
  .command("narrow <ledger.json>")
  .description("Validate steps do not widen capabilities/effects vs L3 anchor")
  .action((ledgerPath: string) => {
    try {
      const ledger = loadLedger(resolve(ledgerPath));
      const result = validateMonotonicNarrowing(ledger);
      console.log(JSON.stringify(result, null, 2));
      if (!result.ok) process.exitCode = 1;
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  });

program.parseAsync(process.argv);