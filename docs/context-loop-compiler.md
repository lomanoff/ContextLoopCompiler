# Context Loop Compiler (CLC)

**Product goal:** a pipeline where a **context loop** feeds a **verifying compiler**, and the **sealed output** lets an LLM **assemble correct code in any target language** — without probabilistic execution of business logic.

This is AI-VCI as tooling, not a single sample workflow.

## Output contract

The pipeline does **not** ship “raw LLM code”. It ships a **Sealed Build Packet (SBP)**:

| Artifact | Role |
|----------|------|
| **Context Bundle** (hashed) | Frozen world: repo graph, types, APIs, policies, conventions |
| **Approved ISL** | What must be true (goals, invariants, capabilities) |
| **Verified Codegen IR (VCIR)** | Language-neutral modules, interfaces, control flow, effect types, **synthesis slots** |
| **Seal** | Content hash over bundle + ISL + VCIR + verifier version |

**Assembly phase:** LLM (or hybrid) maps VCIR → target language using **backends** (deterministic lowering + filling **only** marked slots). Slot fill must **typecheck** against VCIR. LLM does not choose architecture or control flow; it completes authorized holes.

## Pipeline stages

```
┌─────────────┐    ┌──────────────────┐    ┌─────────────┐    ┌──────────────┐
│ Context     │───▶│ Refinement       │───▶│ Compiler    │───▶│ Verification │
│ Loop        │    │ Ledger (ISL)     │    │ (ISL→VCIR)  │    │ Gate         │
└─────────────┘    └──────────────────┘    └─────────────┘    └──────┬───────┘
       ▲                                                              │
       │         counterexample / missing context                   ▼
       └──────────────────────────────────────────────────  Seal SBP
                                                                    │
                                                                    ▼
                                                          ┌─────────────────┐
                                                          │ Polyglot        │
                                                          │ Assembly        │
                                                          │ (LLM + backends)│
                                                          └─────────────────┘
```

### Stage A — Context Loop

**Purpose:** close the world until the compiler can prove against a stable model.

Each iteration:

1. **Plan** — deterministic gap analysis: unresolved symbols, missing types, unknown call targets (from partial ISL or prior VCIR candidate).
2. **Ingest** — fetch only planned slices (files, schema, OpenAPI, lockfiles); no unbounded repo dump.
3. **Normalize** — AST summaries, symbol table, dependency graph, capability footprint.
4. **Freeze** — append to Context Bundle with incremental hash.
5. **Closure check** — if gaps remain, loop with structured “need X” to LLM/human; if closed, exit loop.

LLM in this stage: propose **what to fetch** or **disambiguate names** — not write product code.

### Stage B — Refinement Ledger → ISL

NL → L1 cases → L2 control sketch → L3 **ISL**. Each step must **narrow** behavior (deterministic diff). Human approves L3 before compile.

Aligns with project priority **1**: provable business logic starts here.

### Stage C — Compiler (ISL + Context → VCIR)

LLM acts as **compiler frontend**: emit VCIR candidate (modules, functions as CFG nodes, pre/post, effects).

VCIR primitives (language-agnostic):

- `module`, `interface`, `type`, `fn` with **CFG** (not free text)
- `effect` tags on edges (`io`, `db`, `net`, …) bounded by ISL `CAPABILITY`
- `slot` — hole for implementation (`slot id`, type signature, allowed imports from bundle)
- `ref` — links to Context Bundle symbols

Deterministic lowering rules live in backends, not in the LLM.

### Stage D — Verification Gate

On full VCIR + ISL + bundle:

1. Reachability / dead-end check on CFG
2. Invariants (SMT or simplified predicates v0)
3. Effect ⊆ capabilities
4. Slot signatures consistent; all `ref` resolve in bundle

Fail → counterexample → Stage C (or Stage A if missing context).

Modular proofs (priority **2**): seal subgraphs; compose at interfaces.

### Stage E — Polyglot Assembly

Per target language `L`:

1. Backend emits **skeleton** from VCIR (types, stubs, control structures) — deterministic.
2. LLM fills **slots** with local context from bundle snippets.
3. **Toolchain verify** — compiler/typechecker on output; mismatch → slot-level counterexample, not full regen.

Priority **3**: Semantic Governor on irreversible effects only at slot boundaries (e.g. before emitting `net.prod` calls).

## What “any language” means

Backends are plugins: `VCIR → Rust | TypeScript | Swift | …`

Same sealed VCIR → multiple SBP outputs differing only by backend version. Logic proof is **once** on VCIR; language work is lowering + slot fill.

## MVP build order (implementation)

1. **Context Bundle schema** + one closure loop (TypeScript CLI)
2. **Minimal ISL** + **VCIR JSON schema**
3. **Verifier v0** (graph + refs + effects)
4. **One backend** (TypeScript or Rust) — skeleton only, no LLM
5. **Slot fill loop** with LLM + `tsc`/`cargo check` as oracle
6. Second backend to prove polyglot

## Non-goals for MVP

- Proving arbitrary external APIs behave as modeled
- Full SMT for all invariants (start with executable predicates)

## Relation to VIC

VIC is the **verification philosophy** (compile intent, prove, run/emit deterministically). CLC is the **product pipeline**: context loop + VCIR + polyglot assembly. EIC in `vic-pattern.md` is the runtime-facing slice of VCIR when the artifact is an agent workflow, not an app repo.