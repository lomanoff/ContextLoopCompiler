import type { Vcir } from "../schemas/vcir.js";
import { governStep, type GovernContext } from "./govern.js";
import { getDangerousEffects, isDangerousEffect } from "./policy.js";

export interface GovernorStepVerdict {
  module: string;
  stepId: string;
  effect: string;
  dangerous: boolean;
  allowed: boolean;
  code?: string;
  reason?: string;
}

export interface GovernorReport {
  ok: boolean;
  dangerousEffects: readonly string[];
  steps: GovernorStepVerdict[];
}

export function checkVcirGovernor(
  vcir: Vcir,
  options?: { shields?: string[] },
): GovernorReport {
  const shields = options?.shields ?? [];
  const steps: GovernorStepVerdict[] = [];

  for (const mod of vcir.modules) {
    for (const step of mod.steps) {
      const ctx: GovernContext = {
        deny: vcir.deny,
        shields,
        module: mod.name,
        stepId: step.id,
      };
      const decision = governStep(step.effect, vcir.capabilities, ctx);
      const dangerous = isDangerousEffect(step.effect);
      steps.push({
        module: mod.name,
        stepId: step.id,
        effect: step.effect,
        dangerous,
        allowed: decision.allowed,
        code: decision.allowed ? undefined : decision.code,
        reason: decision.allowed ? undefined : decision.reason,
      });
    }
  }

  const ok = steps.every((s) => s.allowed);
  return { ok, dangerousEffects: [...getDangerousEffects()], steps };
}