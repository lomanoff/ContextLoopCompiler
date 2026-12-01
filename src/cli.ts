#!/usr/bin/env node
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { Command } from "commander";
import { islToVcir } from "./compile/isl-to-vcir.js";
import { emitTypeScriptSkeleton } from "./emit/typescript.js";
import { parseAndValidateIsl } from "./parser/index.js";
import { parseBundle } from "./schemas/bundle.js";
import { contextPlanRefs } from "./context/plan.js";
import { verifyVcir } from "./verify/verifier.js";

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

program
  .command("verify <isl>")
  .description("Verify ISL (parse + v0 checks against optional Context Bundle)")
  .option("--bundle <path>", "Context Bundle JSON")
  .action((islPath: string, opts: { bundle?: string }) => {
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
      for (const issue of result.issues) {
        const loc = issue.module ? `[${issue.module}] ` : "";
        console.error(`${issue.code}: ${loc}${issue.message}`);
      }
      process.exitCode = 1;
      return;
    }
    console.log("verify: ok");
  });

program
  .command("emit-ts <isl>")
  .description("Emit TypeScript skeleton from verified ISL → VCIR")
  .option("-o, --out <dir>", "Output directory", "generated")
  .option("--bundle <path>", "Context Bundle JSON")
  .option("--skip-verify", "Emit even if verification fails")
  .action((islPath: string, opts: { out: string; bundle?: string; skipVerify?: boolean }) => {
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
        for (const issue of result.issues) {
          const loc = issue.module ? `[${issue.module}] ` : "";
          console.error(`${issue.code}: ${loc}${issue.message}`);
        }
        process.exitCode = 1;
        return;
      }
    }
    const files = emitTypeScriptSkeleton(vcir);
    const outDir = resolve(opts.out);
    for (const f of files) {
      const full = join(outDir, f.path);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, f.content, "utf8");
      console.log(`wrote ${full}`);
    }
  });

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
  .command("help")
  .description("Context loop subcommands")
  .action(() => {
    console.log(`clc context — Context Loop Compiler closure pipeline

Subcommands:
  plan <file.isl>   JSON list of refs from CONTEXT need lines
  help              This message

Planned (not in MVP):
  ingest <spec>     Fetch planned slices into bundle
  freeze            Append snapshot to bundle with incremental hash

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

program.parseAsync(process.argv);