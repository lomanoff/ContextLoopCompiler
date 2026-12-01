import { isDangerousEffect } from "./policy.js";

export type GovernDecision =
  | { allowed: true }
  | { allowed: false; code: string; reason: string };

export interface GovernContext {
  deny: string[];
  shields: string[];
  module?: string;
  stepId?: string;
}

function effectDenied(effect: string, deny: string[]): boolean {
  if (deny.includes(effect)) return true;
  const domain = effect.split(":")[0];
  return deny.some((d) => d === domain || d.split(":")[0] === domain);
}

function capabilityCovers(effect: string, capabilities: string[]): boolean {
  if (capabilities.includes(effect)) return true;
  const domain = effect.split(":")[0];
  return capabilities.some((c) => c === effect || c === domain || c.startsWith(`${domain}:`));
}

/**
 * SHIELD ids of the form `allow-<effect>` (e.g. allow-net) grant a dangerous effect
 * when CAPABILITY also lists it — used with DENY to document staged exceptions.
 */
export function shieldPermitsEffect(shieldId: string, effect: string): boolean {
  const prefix = "allow-";
  if (!shieldId.startsWith(prefix)) return false;
  const granted = shieldId.slice(prefix.length);
  if (granted === effect) return true;
  const domain = effect.split(":")[0];
  return granted === domain || effect.startsWith(`${granted}:`);
}

function loc(ctx: GovernContext): string {
  if (ctx.module && ctx.stepId) return `[${ctx.module}] step ${ctx.stepId}`;
  if (ctx.stepId) return `step ${ctx.stepId}`;
  return "step";
}

/**
 * Deterministic gate before irreversible / dangerous STEP effects.
 * Non-dangerous effects always pass the governor (verifier v0 still checks CAPABILITY).
 */
export function governStep(
  effect: string,
  capabilities: string[],
  context: GovernContext,
): GovernDecision {
  if (!isDangerousEffect(effect)) {
    return { allowed: true };
  }

  const shieldOverride =
    context.shields.length > 0 && context.shields.some((s) => shieldPermitsEffect(s, effect));

  if (effectDenied(effect, context.deny) && !shieldOverride) {
    return {
      allowed: false,
      code: "governor.deny",
      reason: `${loc(context)} dangerous effect ${effect} blocked by DENY (semantic governor)`,
    };
  }

  if (!capabilityCovers(effect, capabilities)) {
    return {
      allowed: false,
      code: "governor.capability",
      reason: `${loc(context)} dangerous effect ${effect} requires explicit CAPABILITY (semantic governor)`,
    };
  }

  return { allowed: true };
}