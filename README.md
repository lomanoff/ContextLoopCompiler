# Context Loop Compiler (CLC) — MVP

TypeScript CLI for **AI-VCI**: parse **ISL** intent specs, lower to **VCIR**, run **verifier v0/v1** (modular compose), and emit deterministic **TypeScript** and **Rust** skeletons with typed slots (same sealed VCIR).

## Concept

This package implements the first milestones of the [Context Loop Compiler](https://github.com/lomanoff/sourcetree-) pipeline:

1. **Context Bundle** — frozen symbols/types (JSON schema via Zod)
2. **Refinement Ledger** — structured NL → cases → sketch → approved ISL with deterministic content hashes (`clc refine`)
3. **ISL** — line-oriented command language (`*.isl`)
4. **VCIR** — verified codegen IR (CFG, effects, slots)
5. **Verifier v0.3/v1** — CFG reachability, effects ⊆ capabilities, bundle ref resolution, **GOAL** / **INVARIANT** predicate checks (executable mini-lang); **v1** on composed VCIR (`IMPORT_MODULE`, `module:` refs)
6. **Semantic Governor** — dangerous effects (`net`, `exec`, `db`, `io:write`) gated via `CAPABILITY` / `DENY` / `SHIELD`
7. **Modular compose** — seal submodules, merge VCIR at interface boundaries (`clc compose`)
8. **SBP seal** — content hash over bundle + ISL + VCIR + verifier version (`clc seal`)
9. **TypeScript backend** — skeleton `.ts` files; slots throw until filled
10. **Slot fill** — deterministic placeholders or `examples/slots/*.template`, then `tsc --noEmit` oracle
11. **Rust backend** — skeleton crate (`Cargo.toml`, module tree); slots `unimplemented!` until filled (`clc emit-rust`)

## Documentation

- [docs/isl-command-reference.md](docs/isl-command-reference.md) — ISL command reference (ISL 0.1)
- [docs/context-loop-compiler.md](docs/context-loop-compiler.md) — CLC pipeline and SBP contract
- [docs/vic-pattern.md](docs/vic-pattern.md) — Verified Intent Compilation (VIC) architecture

## Install

```bash
cd clc
npm install
npm run build
```

## GUI playground (local)

After `npm install` and `npm run build`, start the **Cursor Dark** workbench UI (localhost only):

```bash
npm run gui
```

The server prints a URL (default `http://127.0.0.1:3847/`). Pick an example from the sidebar and use the pipeline toolbar (**Verify**, **Seal**, **Emit TS**, **Fill TS**) with bundle paths matching the README chains (`hello-module` → `examples/bundle.json`, `order-cancel` → `examples/bundle-order.json`, `context-closure` → `examples/closure-bundle.json`). The right-hand tabs fetch **VCIR**, **Seal**, **Governor** (`governor check`), and **Closure** (`context closure` on `context-closure.isl`, showing `closed` / `remainingNeeds`). The **Ledger** tab loads `examples/refinement/hello.ledger.json`; enable **--ledger** (hello-module only) to pass the compile gate. Verifier and governor messages appear in the red **error banner** above the terminal panel, not only as exit codes. Use **Closure demo** or **Run closure** for the context-loop example. Optional env: `CLC_GUI_PORT`, `CLC_GUI_HOST`.

Run via `node dist/cli.js` or `npx` with `bin` linked locally:

```bash
node dist/cli.js verify examples/hello-module.isl --bundle examples/bundle.json
node dist/cli.js emit-ts examples/hello-module.isl --bundle examples/bundle.json -o examples/generated
node dist/cli.js fill-ts examples/hello-module.isl --bundle examples/bundle.json -o examples/generated
node dist/cli.js seal examples/hello-module.isl --bundle examples/bundle.json
node dist/cli.js verify examples/compose.isl
node dist/cli.js compose examples/compose.isl
```

Modular sealed VCIR (verify → seal submodules → compose root → emit/fill TS on leaf modules):

```bash
npm run compose-chain
```

Or compose only:

```bash
npm run compose-example
```

```bash
node dist/cli.js verify examples/order-cancel.isl --bundle examples/bundle-order.json
```

Order cancel/refund e2e (verify → seal → emit-ts → fill-ts + tsc):

```bash
npm run order-chain
```

Or run the full hello example chain (includes seal after verify):

```bash
npm run hello-chain
```

Seal only:

```bash
npm run seal-example
node dist/cli.js context ingest examples/context-ingest.isl --bundle /tmp/ingested-bundle.json --root examples
```

Or:

```bash
npm run ingest-example
npm run closure-example
```

Context closure (plan → ingest loop, writes `examples/closure-bundle.json`):

```bash
npm run closure-example
node dist/cli.js verify examples/context-closure.isl --bundle examples/closure-bundle.json
```

Paired `CONTEXT need` refs: `file:types/<file>.ts#Name` plus `bundle:types/Name` let ingest resolve bundle types from `examples/types/` under `--root` without pre-seeding `bundle.json`. See `docs/isl-command-reference.md` (Context Loop).

Rust skeleton and slot fill from the same VCIR (requires `rustc`/`cargo` for `cargo check`):

```bash
npm run rust-hello-chain
```

Or step by step:

```bash
npm run emit-rust-example
node dist/cli.js fill-rust examples/hello-module.isl --bundle examples/bundle.json -o examples/generated-rust
npm run rust-check-example
```

Refinement ledger (bootstrap from approved ISL, append NL steps, check monotonic narrowing):

```bash
node dist/cli.js refine init examples/refinement/hello.ledger.json --isl examples/hello-module.isl
node dist/cli.js refine show examples/refinement/hello.ledger.json
node dist/cli.js refine narrow examples/refinement/hello.ledger.json
node dist/cli.js refine add examples/refinement/hello.ledger.json --level L0_nl --text "Greet user safely" --parent e2
```

The committed `examples/refinement/hello.ledger.json` traces `L0_nl` → `L1_cases` → `L2_sketch` → anchored `L3_isl` (`examples/hello-module.isl`).

Opt-in **compile gate**: pass `--ledger` to `verify`, `seal`, `emit-ts`, `emit-rust`, or `fill-ts` to run `refine narrow` first. The ledger `anchor.islPath` (resolved from the cwd) must match the ISL being compiled; failures exit with code `refine.narrow`.

```bash
node dist/cli.js verify examples/hello-module.isl --bundle examples/bundle.json \
  --ledger examples/refinement/hello.ledger.json
npm run refined-hello-chain
```

## CLI (MVP)

| Command | Description |
|---------|-------------|
| `clc parse <file.isl>` | Syntax check |
| `clc verify <file.isl> [--bundle path] [--ledger path]` | Verifier v0.3/v1 (CFG, refs, GOAL/INVARIANT predicates) + semantic governor; optional refinement narrow gate |
| `clc compose <file.isl> [--bundle path]` | Merge `IMPORT_MODULE` sealed VCIR + boundary checks |
| `clc seal <file.isl> [--bundle path] [--ledger path]` | Verify then emit SBP seal JSON |
| `clc governor check <file.isl> [--bundle path]` | JSON report for dangerous STEP effects |
| `clc emit-ts <file.isl> [-o dir] [--bundle path] [--ledger path]` | TypeScript skeleton |
| `clc emit-rust <file.isl> [-o dir] [--bundle path] [--ledger path]` | Rust skeleton + minimal `Cargo.toml` |
| `clc fill-ts <file.isl> [-o dir] [--bundle path] [--ledger path] [--templates dir] [--llm dry-run\|openai]` | Fill slots + `tsc --noEmit` |
| `clc fill-rust <file.isl> [-o dir] [--bundle path] [--templates dir] [--skip-cargo]` | Fill `unimplemented!` slots + `cargo check` |
| `clc vcir <file.isl>` | Print VCIR JSON |
| `clc context plan <file.isl>` | JSON list of `CONTEXT need` refs |
| `clc context ingest <file.isl> --bundle path --root dir` | Merge `file:` slices and paired `bundle:types/...` from `types/*.ts` under `--root` (idempotent `meta.ingest` hashes) |
| `clc context closure <file.isl> [--bundle path] [--root dir] [--max-rounds N]` | Loop plan → ingest until ISL bundle refs resolve (JSON `closed`, `remainingNeeds`) |
| `clc context help` | Context loop subcommands |
| `clc refine init <ledger.json> --isl path` | Bootstrap ledger with `L3_isl` anchor from ISL source |
| `clc refine add <ledger.json> --level L* [--text \| --json] [--parent id]` | Append step; recompute entry + chain hash |
| `clc refine show <ledger.json>` | Validated ledger JSON |
| `clc refine narrow <ledger.json>` | Reject steps that widen effects vs L3 anchor (heuristic) |

## LLM slot fill (hook)

Slot fill for `fill: llm` slots goes through the `LlmSlotFiller` hook (`src/fill/llm-provider.ts`). The default path is **offline** — no network calls.

| Variable | Values | Default | Purpose |
|----------|--------|---------|---------|
| `CLC_LLM_PROVIDER` | `dry-run`, `openai` | `dry-run` | Select LLM slot-fill provider for `clc fill-ts` |
| `OPENAI_API_KEY` | (secret, not in repo) | — | Required only when using `--llm openai` or `CLC_LLM_PROVIDER=openai` (hook throws if missing; OpenAI calls are not wired in MVP) |

CLI flag `--llm` overrides `CLC_LLM_PROVIDER` for that run:

```bash
node dist/cli.js fill-ts examples/hello-module.isl --bundle examples/bundle.json -o examples/generated --llm dry-run
```

`dry-run` uses `examples/slots/<slotId>.template` when present, otherwise deterministic placeholders from the slot type signature.

## Layout

```
clc/
  src/schemas/    # Zod: Context Bundle, ISL document, VCIR, Refinement Ledger
  src/refinement/ # Ledger hashes, narrow heuristics
  src/parser/     # ISL tokenizer + AST
  src/compile/    # ISL → VCIR
  src/governor/   # Semantic Governor (policy + governStep)
  src/verify/     # Verifier v0.3/v1 (+ predicate mini-lang, governor hook)
  src/compose/    # Sealed submodule merge + boundary checks
  src/seal/       # SBP content hashes
  src/emit/       # TypeScript + Rust backends
  src/fill/       # Slot fill, llm-provider hook, tsc oracle
  src/context/    # plan + ingest
  gui/            # playground static + local HTTP server (`npm run gui`)
  examples/       # hello-module, refinement/hello.ledger.json, order-cancel, compose chain, slots/*.template
```

## Dogfooding

New behavior should be specified in ISL where logic matters; `examples/hello-module.isl` should keep passing **verify → seal → emit-ts → fill-ts** (includes `tsc --noEmit` on the output dir).

**ISL 0.1** · **VCIR vcir/0.1** · **CLC 0.0.1**