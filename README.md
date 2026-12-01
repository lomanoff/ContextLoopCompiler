# Context Loop Compiler (CLC) — MVP

TypeScript CLI for **AI-VCI**: parse **ISL** intent specs, lower to **VCIR**, run **verifier v0**, and emit deterministic **TypeScript skeletons** with typed slots.

## Concept

This package implements the first milestones of the [Context Loop Compiler](https://github.com/lomanoff/sourcetree-) pipeline:

1. **Context Bundle** — frozen symbols/types (JSON schema via Zod)
2. **ISL** — line-oriented command language (`*.isl`)
3. **VCIR** — verified codegen IR (CFG, effects, slots)
4. **Verifier v0** — CFG reachability, effects ⊆ capabilities, bundle ref resolution
5. **Semantic Governor** — deterministic gate on dangerous effects (`net`, `exec`, `db`, `io:write`) before verify fails
6. **TypeScript backend** — skeleton `.ts` files; slots throw until filled

Project docs (ISL command reference, pipeline stages, glossary) live in the AI-VCI **Context** store under `docs/` — see `context-loop-compiler.md`, `isl-command-reference.md`, and `project-context.md`.

## Install

```bash
cd clc
npm install
npm run build
```

Run via `node dist/cli.js` or `npx` with `bin` linked locally:

```bash
node dist/cli.js verify examples/hello-module.isl --bundle examples/bundle.json
node dist/cli.js emit-ts examples/hello-module.isl --bundle examples/bundle.json -o examples/generated
```

## CLI (MVP)

| Command | Description |
|---------|-------------|
| `clc parse <file.isl>` | Syntax check |
| `clc verify <file.isl> [--bundle path]` | Verifier v0 + semantic governor |
| `clc governor check <file.isl> [--bundle path]` | JSON report for dangerous STEP effects |
| `clc emit-ts <file.isl> [-o dir] [--bundle path]` | TypeScript skeleton |
| `clc vcir <file.isl>` | Print VCIR JSON |
| `clc context help` | Context loop stub |

## Layout

```
clc/
  src/schemas/    # Zod: Context Bundle, ISL document, VCIR
  src/parser/     # ISL tokenizer + AST
  src/compile/    # ISL → VCIR
  src/governor/   # Semantic Governor (policy + governStep)
  src/verify/     # Verifier v0 (+ governor hook)
  src/emit/       # TypeScript backend
  examples/       # hello-module.isl + bundle.json
```

## Dogfooding

New behavior should be specified in ISL where logic matters; examples under `examples/` should keep passing `clc verify`.

**ISL 0.1** · **VCIR vcir/0.1** · **CLC 0.0.1**