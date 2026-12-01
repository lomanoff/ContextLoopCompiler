import { governStep } from "../governor/govern.js";
import { isDangerousEffect } from "../governor/policy.js";
import type { ContextBundle } from "../schemas/bundle.js";
import type { IslDocument } from "../schemas/isl.js";
import type { Vcir } from "../schemas/vcir.js";
import type { SealedModuleImport } from "../compose/types.js";
import { checkGoalAndInvariantPredicates, parsePredicate, evalPredicate } from "./predicate.js";

export interface VerifyIssue {
  code: string;
  message: string;
  module?: string;
  hint?: string;
}

export interface VerifyResult {
  ok: boolean;
  issues: VerifyIssue[];
}

function effectAllowed(
  effect: string,
  capabilities: string[],
  deny: string[],
): boolean {
  if (deny.includes(effect)) return false;
  if (effect === "pure") return capabilities.includes("pure");
  if (capabilities.includes(effect)) return true;
  // Allow prefix match for custom domain:action if parent capability listed
  const domain = effect.split(":")[0];
  return capabilities.some((c) => c === effect || c.startsWith(`${domain}:`));
}

function checkCfgReachability(
  moduleName: string,
  nodes: Vcir["modules"][0]["cfg"]["nodes"],
  edges: Vcir["modules"][0]["cfg"]["edges"],
): VerifyIssue[] {
  const issues: VerifyIssue[] = [];
  const starts = nodes.filter((n) => n.kind === "start");
  const ends = nodes.filter((n) => n.kind === "end");
  if (starts.length !== 1) {
    issues.push({
      code: "cfg.start",
      module: moduleName,
      message: `expected exactly one start node, found ${starts.length}`,
    });
  }
  if (ends.length < 1) {
    issues.push({
      code: "cfg.end",
      module: moduleName,
      message: "expected at least one end node",
    });
  }

  const adj = new Map<string, string[]>();
  for (const e of edges) {
    if (!adj.has(e.from)) adj.set(e.from, []);
    adj.get(e.from)!.push(e.to);
  }

  const nodeIds = new Set(nodes.map((n) => n.id));
  for (const e of edges) {
    if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) {
      issues.push({
        code: "cfg.edge",
        module: moduleName,
        message: `edge references unknown node: ${e.from} -> ${e.to}`,
      });
    }
  }

  if (starts.length !== 1) return issues;
  const startId = starts[0].id;
  const reachable = new Set<string>();
  const stack = [startId];
  while (stack.length) {
    const id = stack.pop()!;
    if (reachable.has(id)) continue;
    reachable.add(id);
    for (const next of adj.get(id) ?? []) stack.push(next);
  }

  for (const n of nodes) {
    if (!reachable.has(n.id)) {
      issues.push({
        code: "cfg.unreachable",
        module: moduleName,
        message: `node ${n.id} is not reachable from start`,
      });
    }
  }

  // Dead ends: non-end nodes with no outgoing edges
  for (const n of nodes) {
    if (n.kind === "end") continue;
    const outs = adj.get(n.id) ?? [];
    if (outs.length === 0) {
      issues.push({
        code: "cfg.dead_end",
        module: moduleName,
        message: `node ${n.id} (${n.kind}) has no outgoing edges`,
      });
    }
  }

  // Can we reach an end from start?
  const canReachEnd = ends.some((end) => reachable.has(end.id));
  if (!canReachEnd && ends.length > 0) {
    issues.push({
      code: "cfg.no_path_to_end",
      module: moduleName,
      message: "no path from start to any end node",
    });
  }

  return issues;
}

function resolveModuleRef(
  ref: string,
  composedFrom: NonNullable<Vcir["composedFrom"]>,
  sealedImports: SealedModuleImport[],
): boolean {
  if (!ref.startsWith("module:")) return false;
  const rest = ref.slice("module:".length);
  const [alias, symbol] = rest.split("/");
  if (!alias || !symbol) return false;
  const imp = sealedImports.find((i) => i.alias === alias);
  if (!imp) return false;
  for (const mod of imp.vcir.modules) {
    if (mod.exports.includes(symbol)) return true;
    const qualified = `${alias}.${mod.name.split(".").pop() ?? mod.name}.${symbol}`;
    if (mod.exports.some((e) => e === symbol || e.endsWith(`.${symbol}`) || e === qualified)) {
      return true;
    }
  }
  return composedFrom.some((c) => c.alias === alias);
}

export function resolveRefInBundle(ref: string, bundle: ContextBundle): boolean {
  if (ref.startsWith("slot:")) return true;
  const normalized = ref.replace(/^bundle:/, "");
  if (bundle.symbols[normalized]) return true;
  if (bundle.types?.[normalized]) return true;
  // pkg.Type style
  const sym = normalized.split(".").pop()!;
  if (bundle.symbols[sym] || bundle.symbols[normalized]) return true;
  if (normalized.includes("/")) {
    const short = normalized.split("/").pop()!;
    if (bundle.symbols[short]) return true;
  }
  if (normalized.startsWith("file:")) {
    const afterHash = normalized.split("#")[1];
    if (afterHash && bundle.symbols[afterHash]) return true;
  }
  return false;
}

export function verifyVcir(
  vcir: Vcir,
  isl: IslDocument,
  bundle?: ContextBundle,
  sealedImports?: SealedModuleImport[],
): VerifyResult {
  const issues: VerifyIssue[] = [];
  const caps = vcir.capabilities;
  const deny = vcir.deny;

  for (const mod of vcir.modules) {
    issues.push(...checkCfgReachability(mod.name, mod.cfg.nodes, mod.cfg.edges));

    for (const step of mod.steps) {
      const gov = governStep(step.effect, caps, {
        deny,
        shields: isl.shields,
        module: mod.name,
        stepId: step.id,
      });
      if (!gov.allowed) {
        issues.push({
          code: gov.code,
          module: mod.name,
          message: gov.reason,
        });
      } else if (!isDangerousEffect(step.effect) && !effectAllowed(step.effect, caps, deny)) {
        issues.push({
          code: "effect.capability",
          module: mod.name,
          message: `step ${step.id} effect ${step.effect} not allowed by CAPABILITY/DENY`,
        });
      }
      if (bundle && step.ref.startsWith("slot:")) {
        const slotId = step.ref.slice("slot:".length);
        if (!mod.slots.some((s) => s.id === slotId)) {
          issues.push({
            code: "ref.slot",
            module: mod.name,
            message: `step ${step.id} references missing slot ${slotId}`,
          });
        }
      } else if (step.ref.startsWith("module:")) {
        const composed = vcir.composedFrom ?? [];
        if (sealedImports && !resolveModuleRef(step.ref, composed, sealedImports)) {
          issues.push({
            code: "ref.module",
            module: mod.name,
            message: `step ${step.id} ref ${step.ref} not found in composed imports`,
          });
        } else if (!sealedImports && composed.length === 0) {
          issues.push({
            code: "ref.module",
            module: mod.name,
            message: `step ${step.id} ref ${step.ref} requires composed VCIR`,
          });
        }
      } else if (bundle && !step.ref.startsWith("slot:")) {
        if (!resolveRefInBundle(step.ref, bundle)) {
          issues.push({
            code: "ref.unresolved",
            module: mod.name,
            message: `step ${step.id} ref ${step.ref} not found in bundle`,
          });
        }
      }
    }

    for (const imp of mod.imports) {
      if (imp.ref.startsWith("module:")) {
        const composed = vcir.composedFrom ?? [];
        if (sealedImports && !resolveModuleRef(imp.ref, composed, sealedImports)) {
          issues.push({
            code: "ref.import",
            module: mod.name,
            message: `IMPORT ${imp.ref} not found in composed imports`,
          });
        }
      } else if (bundle && !resolveRefInBundle(imp.ref, bundle)) {
        issues.push({
          code: "ref.import",
          module: mod.name,
          message: `IMPORT ${imp.ref} not found in bundle`,
        });
      }
      if (imp.moduleSeal && sealedImports) {
        const alias = imp.ref.startsWith("module:") ? imp.ref.slice("module:".length).split("/")[0] : undefined;
        const found = sealedImports.find((s) => s.alias === alias);
        if (found && imp.moduleSeal !== found.seal.seal) {
          issues.push({
            code: "ref.seal",
            module: mod.name,
            message: `IMPORT ${imp.ref} seal mismatch (expected ${imp.moduleSeal}, got ${found.seal.seal})`,
          });
        }
      }
    }

    for (const slot of mod.slots) {
      for (const r of slot.allowImports ?? []) {
        if (bundle && !resolveRefInBundle(r, bundle)) {
          issues.push({
            code: "ref.allow_import",
            module: mod.name,
            message: `ALLOW_IMPORT ${r} for slot ${slot.id} not in bundle`,
          });
        }
      }
    }
  }

  if (isl.verify !== false) {
    issues.push(
      ...checkGoalAndInvariantPredicates(vcir, vcir.goals, vcir.invariants, bundle),
    );
  }

  for (const pred of isl.assertCtx) {
    const parsed = parsePredicate(pred);
    if (parsed.ast) {
      const result = evalPredicate(parsed.ast, {
        vcir,
        bundle,
        site: "goal",
        abstractState: "Done",
      });
      if (!result.ok) {
        issues.push({
          code: "assert_ctx",
          message: `ASSERT_CTX ${pred} failed`,
          hint: result.hint,
        });
      }
      continue;
    }
    if (bundle && pred.includes("has(")) {
      const m = pred.match(/has\(([^)]+)\)/);
      if (m && !resolveRefInBundle(m[1], bundle)) {
        issues.push({
          code: "assert_ctx",
          message: `ASSERT_CTX ${pred} failed: symbol missing in bundle`,
        });
      }
    } else if (parsed.error) {
      issues.push({
        code: "assert_ctx",
        message: `ASSERT_CTX ${pred}: ${parsed.error}`,
      });
    }
  }

  return { ok: issues.length === 0, issues };
}

/** Verifier v1: full-graph reachability and ref resolution on merged modular VCIR. */
export function verifyComposedVcir(
  vcir: Vcir,
  isl: IslDocument,
  bundle: ContextBundle | undefined,
  sealedImports: SealedModuleImport[],
): VerifyResult {
  if (!vcir.composedFrom?.length) {
    return {
      ok: false,
      issues: [{ code: "compose.missing", message: "composed VCIR missing composedFrom metadata" }],
    };
  }
  return verifyVcir(vcir, isl, bundle, sealedImports);
}