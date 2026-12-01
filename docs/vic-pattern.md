# Verified Intent Compilation (VIC)

**Status:** architectural reference for the AI-VCI project.  
**Claim:** VIC is not another ReAct variant; it removes the LLM from the execution decision loop.

## Problem

Classic agent patterns (ReAct, Plan-and-Execute, Reflexion) organize the same loop: probabilistic reasoning → action → observation. The LLM stays inside execution, so per-step error compounds and large logic drifts from original intent.

## Core idea

| Phase | Component | Role |
|--------|-----------|------|
| Specify | ISL (Intent Specification Language) | Formal-ish goals, invariants, capabilities, fallbacks |
| Compile | LLM + formal front-end | Propose **EIC** (Executable Intent Contract): graph/plan/AST |
| Verify | Verification gate | Model checking, SMT, capability typing — **no artifact without proof** |
| Run | Deterministic runtime | Interpret sealed EIC; no LLM in the decision path |

**Guarantee (honest):** 100% alignment between *verified EIC* and *approved ISL*, not between free-form natural language and reality. Wrong or incomplete ISL is the remaining failure mode.

## Four layers

### 1. ISL

Primitives (conceptual):

- `GOAL` — target state (checkable predicate)
- `INVARIANT` — always true
- `PRECONDITION` / `POSTCONDITION` per step
- `CAPABILITY` — typed effects/tools
- `FALLBACK` — deterministic behavior when goal unreachable or tool missing

Requirement: semantics definite enough for automated proof, expressive enough for business workflows.

### 2. Intent compiler

LLM disambiguates ISL and emits EIC **candidates**, not shipping code. Failed verification → counterexample → recompile. LLM has no veto over the verifier.

Optional radical mode: deterministic translator for core ISL; LLM only for ambiguity resolution.

### 3. Verification gate

- Model checking: reachability, deadlocks
- Theorem proving / SMT: invariants, Hoare-style steps
- Capability typing: disallowed effects = compile error (policy as types)

### 4. Deterministic runtime

Execute sealed (hashed) EIC. Uncovered situations → `FALLBACK` or halt with diagnosis — **no improvisation**. Repair = new compile iteration, not runtime LLM.

## Execution flow (one iteration)

1. Author `GOAL` + `INVARIANTS` + `CAPABILITIES` in ISL (human-approved after NL draft).
2. Compiler proposes EIC.
3. Verifier accepts or returns counterexample.
4. On success: seal EIC → runtime.
5. Runtime steps with executable invariant checks.
6. External fault → fallback/stop; never silent LLM recovery.

## vs existing patterns

| Approach | LLM role | Guarantee | Drift surface |
|----------|----------|-----------|---------------|
| ReAct / P&E | Executor each step | None | Any step |
| ContractAgent | Code + tests | Runtime contracts | Step internals |
| Artifact-driven | Artifacts + gates | Review/heuristics | No formal proof |
| **VIC** | Compiler only | Pre-execution proof | Wrong ISL only |

## Adjacent prior art (not duplicates)

VIC composes ideas from formal methods and software engineering rather than inventing them in isolation:

- **TLA+ / Alloy / SPIN** — model checking before run
- **Dafny / Why3 / F*** — verified programs from specs
- **Petri nets / statecharts** — executable structure
- **Capabilities / effects systems** — security as typing
- **BPMN + rules engines** — deterministic orchestration (usually without LLM compiler)

The novel **packaging for agents** is: LLM never owns the execution fork; EIC is the only runnable artifact; verification is mandatory, not optional guardrails.

## Limitations

- ISL discipline required; hybrid NL→ISL draft + human sign-off is realistic.
- External world (networks, flaky APIs) is modeled, not fully verified.
- Proof cost grows with spec size — need modular verification and bounded models.

## Suggested MVP (AI-VCI)

Smallest credible slice:

1. **Tiny ISL** — JSON/YAML: one `GOAL`, up to 3 steps, `CAPABILITY` enum, one `FALLBACK`.
2. **EIC** — finite state machine (JSON); steps map to registered tool adapters.
3. **Verifier v0** — graph reachability to goal + capability subset check + invariant syntax (no full SMT yet).
4. **Runtime** — single-process interpreter in TypeScript or Rust; structured audit log; seal = content hash.
5. **Compiler** — LLM emits FSM JSON; loop on verifier errors with counterexamples.

Success criterion: same ISL + same tool stubs → bit-identical execution traces across runs.

## Open design choices

- ISL surface: custom DSL vs embedded DSL (e.g. subset of Datalog/Temporal logic).
- EIC representation: explicit FSM vs Petri net vs typed plan IR shared with prover.
- Where humans sit: ISL approval gate vs diff-based review of compiled EIC vs both.

## Priority stack (project)

User order (1 = highest):

1. **Provable business logic end-to-end** — primary mechanism: **VIC + Refinement Ledger** (NL → approved ISL → verified EIC → deterministic runtime). LLM never in execution branching.
2. **Long workflows, rare errors** — **modular EIC**: subgraphs verified and sealed independently; composition proofs at boundaries; optional **witness-carrying** only for rare cross-module edges (not every step).
3. **Immutable security policies** — thin **Semantic Governor** on irreversible effects (cheap capability/policy gate); does not replace full logic proof.

Build order for MVP: ISL + whole-graph verifier v0 → modular seal/compose → governor on dangerous `CAPABILITY` only.