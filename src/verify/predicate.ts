import type { ContextBundle } from "../schemas/bundle.js";
import type { Vcir } from "../schemas/vcir.js";
import type { VerifyIssue } from "./verifier.js";

/** Verifier v0.3 predicate AST (executable subset, not SMT). */
export type PredAst =
  | { kind: "lit"; value: string | number | boolean }
  | { kind: "ident"; name: string }
  | { kind: "reachable" }
  | { kind: "step"; id: string }
  | { kind: "effect"; name: string }
  | { kind: "has"; symbol: string }
  | { kind: "step_effect"; stepId: string }
  | { kind: "not"; expr: PredAst }
  | { kind: "bin"; op: "and" | "or" | "eq" | "neq"; left: PredAst; right: PredAst };

export type PredSite = "goal" | "invariant";

export interface PredEvalContext {
  vcir: Vcir;
  bundle?: ContextBundle;
  site: PredSite;
  /** Terminal abstract state for GOAL comparisons on `state`. */
  abstractState: string;
}

type Tok =
  | { k: "ident"; v: string; pos: number }
  | { k: "num"; v: string; pos: number }
  | { k: "str"; v: string; pos: number }
  | { k: "op"; v: string; pos: number }
  | { k: "lp" | "rp" | "comma"; pos: number }
  | { k: "eof"; pos: number };

function lex(input: string): { tokens: Tok[]; error?: string } {
  const tokens: Tok[] = [];
  let i = 0;
  const ws = () => {
    while (i < input.length && /\s/.test(input[i]!)) i++;
  };
  while (i < input.length) {
    ws();
    if (i >= input.length) break;
    const pos = i;
    const c = input[i]!;
    if (c === "(") {
      tokens.push({ k: "lp", pos });
      i++;
      continue;
    }
    if (c === ")") {
      tokens.push({ k: "rp", pos });
      i++;
      continue;
    }
    if (c === ",") {
      tokens.push({ k: "comma", pos });
      i++;
      continue;
    }
    if (c === '"' || c === "'") {
      const q = c;
      i++;
      let v = "";
      while (i < input.length && input[i] !== q) {
        if (input[i] === "\\" && i + 1 < input.length) {
          v += input[i + 1];
          i += 2;
          continue;
        }
        v += input[i];
        i++;
      }
      if (i >= input.length || input[i] !== q) {
        return { tokens, error: `unterminated string at ${pos}` };
      }
      i++;
      tokens.push({ k: "str", v, pos });
      continue;
    }
    if (/[0-9]/.test(c)) {
      let v = "";
      while (i < input.length && /[0-9.]/.test(input[i]!)) {
        v += input[i];
        i++;
      }
      tokens.push({ k: "num", v, pos });
      continue;
    }
    if (c === "!" && i + 1 < input.length && input[i + 1] === "=") {
      tokens.push({ k: "op", v: "!=", pos });
      i += 2;
      continue;
    }
    if (c === "=" && i + 1 < input.length && input[i + 1] === "=") {
      tokens.push({ k: "op", v: "==", pos });
      i += 2;
      continue;
    }
    if (c === "&" && i + 1 < input.length && input[i + 1] === "&") {
      tokens.push({ k: "op", v: "&&", pos });
      i += 2;
      continue;
    }
    if (c === "|" && i + 1 < input.length && input[i + 1] === "|") {
      tokens.push({ k: "op", v: "||", pos });
      i += 2;
      continue;
    }
    if (c === "!") {
      tokens.push({ k: "op", v: "!", pos });
      i++;
      continue;
    }
  if (/[a-zA-Z_]/.test(c)) {
      let v = "";
      while (i < input.length && /[a-zA-Z0-9_:/.-]/.test(input[i]!)) {
        const ch = input[i]!;
        if (ch === ":" && v.includes(":")) break;
        v += ch;
        i++;
      }
      tokens.push({ k: "ident", v, pos });
      continue;
    }
    return { tokens, error: `unexpected character ${JSON.stringify(c)} at ${pos}` };
  }
  tokens.push({ k: "eof", pos: i });
  return { tokens };
}

class Parser {
  private idx = 0;
  constructor(
    private readonly tokens: Tok[],
    private readonly source: string,
  ) {}

  private cur(): Tok {
    return this.tokens[this.idx] ?? { k: "eof", pos: this.source.length };
  }

  private eat(): Tok {
    return this.tokens[this.idx++] ?? { k: "eof", pos: this.source.length };
  }

  private isOp(op: string): boolean {
    const t = this.cur();
    return t.k === "op" && t.v === op;
  }

  private expectOp(op: string, msg: string): void {
    const t = this.cur();
    if (t.k !== "op" || t.v !== op) throw new Error(`${msg} at ${t.pos}`);
    this.eat();
  }

  parse(): PredAst {
    const ast = this.parseOr();
    if (this.cur().k !== "eof") {
      const t = this.cur();
      throw new Error(`trailing input at ${t.pos}`);
    }
    return ast;
  }

  private parseOr(): PredAst {
    let left = this.parseAnd();
    while (this.isOp("||")) {
      this.eat();
      left = { kind: "bin", op: "or", left, right: this.parseAnd() };
    }
    return left;
  }

  private parseAnd(): PredAst {
    let left = this.parseEq();
    while (this.isOp("&&")) {
      this.eat();
      left = { kind: "bin", op: "and", left, right: this.parseEq() };
    }
    return left;
  }

  private parseEq(): PredAst {
    let left = this.parseUnary();
    for (;;) {
      const t = this.cur();
      if (t.k === "op" && (t.v === "==" || t.v === "!=")) {
        this.eat();
        left = { kind: "bin", op: t.v === "==" ? "eq" : "neq", left, right: this.parseUnary() };
      } else break;
    }
    return left;
  }

  private parseUnary(): PredAst {
    if (this.isOp("!")) {
      this.eat();
      return { kind: "not", expr: this.parseUnary() };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): PredAst {
    const t = this.cur();
    if (t.k === "lp") {
      this.eat();
      const inner = this.parseOr();
      if (this.cur().k !== "rp") throw new Error(`expected ) at ${this.cur().pos}`);
      this.eat();
      return inner;
    }
    if (t.k === "str") {
      this.eat();
      return { kind: "lit", value: t.v };
    }
    if (t.k === "num") {
      this.eat();
      const n = Number(t.v);
      return { kind: "lit", value: Number.isFinite(n) ? n : t.v };
    }
    if (t.k === "ident") {
      const v = t.v;
      this.eat();
      if (v === "true") return { kind: "lit", value: true };
      if (v === "false") return { kind: "lit", value: false };
      if (v === "reachable") return { kind: "reachable" };
      if (v.startsWith("step:")) {
        const id = v.slice("step:".length);
        if (!id) throw new Error(`step: requires id at ${t.pos}`);
        return { kind: "step", id };
      }
      if (v.startsWith("effect:")) {
        const name = v.slice("effect:".length);
        if (!name) throw new Error(`effect: requires name at ${t.pos}`);
        return { kind: "effect", name };
      }
      if (v === "has" && this.cur().k === "lp") {
        this.eat();
        const sym = this.parseIdentArg();
        if (this.cur().k !== "rp") throw new Error(`expected ) after has() at ${this.cur().pos}`);
        this.eat();
        return { kind: "has", symbol: sym };
      }
      if (v === "effect" && this.cur().k === "lp") {
        this.eat();
        const stepId = this.parseIdentArg();
        if (this.cur().k !== "rp") throw new Error(`expected ) after effect() at ${this.cur().pos}`);
        this.eat();
        return { kind: "step_effect", stepId };
      }
      return { kind: "ident", name: v };
    }
    throw new Error(`expected expression at ${t.pos}`);
  }

  private parseIdentArg(): string {
    const t = this.cur();
    if (t.k === "str") {
      this.eat();
      return t.v;
    }
    if (t.k === "ident") {
      this.eat();
      return t.v;
    }
    throw new Error(`expected identifier at ${t.pos}`);
  }
}

export function parsePredicate(source: string): { ast?: PredAst; error?: string } {
  const trimmed = source.trim();
  if (!trimmed) return { error: "empty predicate" };
  const { tokens, error: lexErr } = lex(trimmed);
  if (lexErr) return { error: lexErr };
  try {
    const ast = new Parser(tokens, trimmed).parse();
    return { ast };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

function resolveRefInBundle(ref: string, bundle: ContextBundle): boolean {
  const normalized = ref.replace(/^bundle:/, "");
  if (bundle.symbols[normalized]) return true;
  if (bundle.types?.[normalized]) return true;
  const sym = normalized.split(".").pop()!;
  if (bundle.symbols[sym] || bundle.symbols[normalized]) return true;
  if (normalized.includes("/")) {
    const short = normalized.split("/").pop()!;
    if (bundle.symbols[short]) return true;
  }
  return false;
}

function cfgReachability(mod: Vcir["modules"][0]): {
  reachableNodes: Set<string>;
  canReachEnd: boolean;
} {
  const nodes = mod.cfg.nodes;
  const edges = mod.cfg.edges;
  const starts = nodes.filter((n) => n.kind === "start");
  const ends = nodes.filter((n) => n.kind === "end");
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    if (!adj.has(e.from)) adj.set(e.from, []);
    adj.get(e.from)!.push(e.to);
  }
  const reachable = new Set<string>();
  if (starts.length !== 1) return { reachableNodes: reachable, canReachEnd: false };
  const stack = [starts[0]!.id];
  while (stack.length) {
    const id = stack.pop()!;
    if (reachable.has(id)) continue;
    reachable.add(id);
    for (const next of adj.get(id) ?? []) stack.push(next);
  }
  const canReachEnd = ends.some((end) => reachable.has(end.id));
  return { reachableNodes: reachable, canReachEnd };
}

function reachableStepIds(vcir: Vcir): Set<string> {
  const out = new Set<string>();
  for (const mod of vcir.modules) {
    const { reachableNodes } = cfgReachability(mod);
    for (const step of mod.steps) {
      if (reachableNodes.has(step.id)) out.add(step.id);
    }
  }
  return out;
}

function findStep(vcir: Vcir, stepId: string): { module: string; effect: string } | undefined {
  for (const mod of vcir.modules) {
    const step = mod.steps.find((s) => s.id === stepId);
    if (step) return { module: mod.name, effect: step.effect };
  }
  return undefined;
}

function hasReachableEffect(vcir: Vcir, effectName: string): string | undefined {
  const reached = reachableStepIds(vcir);
  for (const mod of vcir.modules) {
    for (const step of mod.steps) {
      if (reached.has(step.id) && step.effect === effectName) {
        return step.id;
      }
    }
  }
  return undefined;
}

function identValue(name: string, ctx: PredEvalContext): string | number | boolean | undefined {
  if (name === "state") return ctx.abstractState;
  if (name.startsWith("state.")) {
    if (ctx.abstractState !== "Done") return undefined;
    return name.slice("state.".length);
  }
  return undefined;
}

function coerceValue(
  ast: PredAst,
  ctx: PredEvalContext,
): string | number | boolean | undefined {
  if (ast.kind === "lit") return ast.value;
  if (ast.kind === "ident") return identValue(ast.name, ctx);
  if (ast.kind === "step_effect") {
    return findStep(ctx.vcir, ast.stepId)?.effect;
  }
  return undefined;
}

/** Comparison operands: bare idents (e.g. Done) are symbolic string literals. */
function coerceCompareValue(
  ast: PredAst,
  ctx: PredEvalContext,
): string | number | boolean | undefined {
  if (ast.kind === "ident" && ast.name !== "state" && !ast.name.startsWith("state.")) {
    return ast.name;
  }
  return coerceValue(ast, ctx);
}

export function evalPredicate(
  ast: PredAst,
  ctx: PredEvalContext,
): { ok: boolean; hint?: string } {
  switch (ast.kind) {
    case "lit":
      return { ok: Boolean(ast.value) };
    case "reachable": {
      const ok = ctx.vcir.modules.every((m) => cfgReachability(m).canReachEnd);
      return ok
        ? { ok: true }
        : {
            ok: false,
            hint: "counterexample: at least one module has no path from start to end",
          };
    }
    case "step": {
      const info = findStep(ctx.vcir, ast.id);
      if (!info) {
        return { ok: false, hint: `counterexample: step ${ast.id} not found in VCIR` };
      }
      const reached = reachableStepIds(ctx.vcir);
      if (!reached.has(ast.id)) {
        return { ok: false, hint: `counterexample: step ${ast.id} is not reachable from start` };
      }
      return { ok: true };
    }
    case "effect": {
      const stepId = hasReachableEffect(ctx.vcir, ast.name);
      if (stepId) {
        return {
          ok: true,
          hint: ctx.site === "invariant" ? undefined : `witness: step ${stepId} has effect ${ast.name}`,
        };
      }
      return { ok: false, hint: `counterexample: no reachable step with effect ${ast.name}` };
    }
    case "has": {
      if (!ctx.bundle) {
        return { ok: false, hint: `counterexample: bundle required to evaluate has(${ast.symbol})` };
      }
      const ok = resolveRefInBundle(ast.symbol, ctx.bundle);
      return ok
        ? { ok: true }
        : { ok: false, hint: `counterexample: bundle missing symbol ${ast.symbol}` };
    }
    case "step_effect": {
      if (!findStep(ctx.vcir, ast.stepId)) {
        return { ok: false, hint: `counterexample: unknown step ${ast.stepId}` };
      }
      return { ok: true };
    }
    case "not": {
      const inner = evalPredicate(ast.expr, ctx);
      if (!inner.ok) return { ok: true };
      return {
        ok: false,
        hint: inner.hint ?? `counterexample: negated sub-predicate held`,
      };
    }
    case "bin": {
      if (ast.op === "and") {
        const l = evalPredicate(ast.left, ctx);
        if (!l.ok) return l;
        return evalPredicate(ast.right, ctx);
      }
      if (ast.op === "or") {
        const l = evalPredicate(ast.left, ctx);
        if (l.ok) return l;
        return evalPredicate(ast.right, ctx);
      }
      const lv = coerceCompareValue(ast.left, ctx);
      const rv = coerceCompareValue(ast.right, ctx);
      if (ast.left.kind === "effect") {
        const holds = hasReachableEffect(ctx.vcir, ast.left.name) !== undefined;
        const want =
          rv === true || rv === "true" ? true : rv === false || rv === "false" ? false : null;
        if (want === null) {
          return {
            ok: false,
            hint: `counterexample: effect:${ast.left.name} compared to non-boolean ${String(rv)}`,
          };
        }
        const ok = ast.op === "eq" ? holds === want : holds !== want;
        return ok
          ? { ok: true }
          : {
              ok: false,
              hint: holds
                ? `counterexample: reachable step bears effect ${ast.left.name}`
                : `counterexample: no reachable step has effect ${ast.left.name}`,
            };
      }
      if (ast.right.kind === "effect") {
        const holds = hasReachableEffect(ctx.vcir, ast.right.name) !== undefined;
        if (ast.op === "eq") {
          const ok = holds === (lv === true || lv === "true");
          return ok ? { ok: true } : { ok: false, hint: `counterexample: effect presence mismatch` };
        }
      }
      if (ast.left.kind === "step_effect" || ast.right.kind === "step_effect") {
        const l =
          ast.left.kind === "step_effect"
            ? findStep(ctx.vcir, ast.left.stepId)?.effect
            : lv;
        const r =
          ast.right.kind === "step_effect"
            ? findStep(ctx.vcir, ast.right.stepId)?.effect
            : rv;
        if (l === undefined || r === undefined) {
          return { ok: false, hint: "counterexample: effect(step) undefined for comparison" };
        }
        const ok = ast.op === "eq" ? l === r : l !== r;
        return ok
          ? { ok: true }
          : {
              ok: false,
              hint: `counterexample: effect(${ast.left.kind === "step_effect" ? ast.left.stepId : "?"}) is ${String(l)}, expected ${String(r)}`,
            };
      }
      if (lv === undefined || rv === undefined) {
        return {
          ok: false,
          hint: `counterexample: undefined comparison ${ast.op} between ${String(lv)} and ${String(rv)}`,
        };
      }
      const ok = ast.op === "eq" ? lv === rv : lv !== rv;
      return ok
        ? { ok: true }
        : {
            ok: false,
            hint: `counterexample: ${String(lv)} ${ast.op === "eq" ? "!=" : "=="} ${String(rv)}`,
          };
    }
    case "ident":
      return { ok: false, hint: `counterexample: bare identifier ${ast.name} is not a truth value` };
    default:
      return { ok: false, hint: "counterexample: unsupported predicate form" };
  }
}

/** Evaluate `!effect:x` style invariants: fail when a reachable step bears the effect. */
function evalInvariantSpecial(ast: PredAst, ctx: PredEvalContext): { ok: boolean; hint?: string } | null {
  if (ast.kind === "not" && ast.expr.kind === "effect") {
    const stepId = hasReachableEffect(ctx.vcir, ast.expr.name);
    if (stepId) {
      return {
        ok: false,
        hint: `counterexample: reachable step '${stepId}' has forbidden effect ${ast.expr.name}`,
      };
    }
    return { ok: true };
  }
  return null;
}

export function buildGoalEvalContext(vcir: Vcir, bundle?: ContextBundle): PredEvalContext {
  const allReachEnd = vcir.modules.every((m) => cfgReachability(m).canReachEnd);
  return {
    vcir,
    bundle,
    site: "goal",
    abstractState: allReachEnd ? "Done" : "Init",
  };
}

export function checkGoalAndInvariantPredicates(
  vcir: Vcir,
  goals: { id: string; predicate: string }[],
  invariants: { id: string; predicate: string }[],
  bundle?: ContextBundle,
): VerifyIssue[] {
  const issues: VerifyIssue[] = [];
  const goalCtx = buildGoalEvalContext(vcir, bundle);
  const invCtx: PredEvalContext = { ...goalCtx, site: "invariant" };

  for (const goal of goals) {
    const parsed = parsePredicate(goal.predicate);
    if (!parsed.ast) {
      issues.push({
        code: "pred.parse",
        message: `GOAL ${goal.id}: ${parsed.error}`,
        hint: goal.predicate,
      });
      continue;
    }
    const result = evalPredicate(parsed.ast, goalCtx);
    if (!result.ok) {
      issues.push({
        code: "pred.goal",
        message: `GOAL ${goal.id} failed: ${goal.predicate}`,
        hint: result.hint,
      });
    }
  }

  for (const inv of invariants) {
    const parsed = parsePredicate(inv.predicate);
    if (!parsed.ast) {
      issues.push({
        code: "pred.parse",
        message: `INVARIANT ${inv.id}: ${parsed.error}`,
        hint: inv.predicate,
      });
      continue;
    }
    const special = evalInvariantSpecial(parsed.ast, invCtx);
    const result = special ?? evalPredicate(parsed.ast, invCtx);
    if (!result.ok) {
      issues.push({
        code: "pred.invariant",
        message: `[${inv.id}] ${inv.predicate}`,
        hint: result.hint,
      });
    }
  }

  return issues;
}