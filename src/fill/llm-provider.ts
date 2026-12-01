import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { z } from "zod";
import type { VcirSlotSchema } from "../schemas/vcir.js";
import { placeholderSlotBody } from "./placeholder.js";

type VcirSlot = z.infer<typeof VcirSlotSchema>;

export type LlmProviderId = "dry-run" | "openai";

const PROVIDER_ENV = "CLC_LLM_PROVIDER";

export interface LlmSlotFillContext {
  templateDir: string;
}

export interface LlmSlotFillResult {
  body: string;
  source: "template" | "placeholder" | "llm";
}

/** Hook for LLM slot fill (assembly phase). Implementations must not embed API keys. */
export interface LlmSlotFiller {
  readonly id: LlmProviderId;
  fillSlot(slot: VcirSlot, ctx: LlmSlotFillContext): LlmSlotFillResult;
}

export function parseLlmProviderId(
  raw: string | undefined,
): LlmProviderId | undefined {
  if (!raw) return undefined;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "dry-run" || normalized === "openai") {
    return normalized;
  }
  throw new Error(
    `invalid ${PROVIDER_ENV} or --llm value "${raw}" (expected dry-run or openai)`,
  );
}

export function defaultLlmProviderFromEnv(): LlmProviderId {
  return parseLlmProviderId(process.env[PROVIDER_ENV]) ?? "dry-run";
}

export function createLlmSlotFiller(id: LlmProviderId): LlmSlotFiller {
  if (id === "dry-run") return new DryRunLlmSlotFiller();
  return new OpenAiLlmSlotFiller();
}

function bodyFromTemplate(
  slot: VcirSlot,
  templateDir: string,
): LlmSlotFillResult | undefined {
  const templatePath = join(templateDir, `${slot.id}.template`);
  if (!existsSync(templatePath)) return undefined;
  return {
    body: readFileSync(templatePath, "utf8").trim(),
    source: "template",
  };
}

/** No network: template file, else deterministic type-signature placeholder. */
export class DryRunLlmSlotFiller implements LlmSlotFiller {
  readonly id = "dry-run" as const;

  fillSlot(slot: VcirSlot, ctx: LlmSlotFillContext): LlmSlotFillResult {
    const fromTemplate = bodyFromTemplate(slot, ctx.templateDir);
    if (fromTemplate) return fromTemplate;
    return {
      body: placeholderSlotBody(slot.typeSig, slot.id),
      source: "placeholder",
    };
  }
}

/**
 * OpenAI provider stub (hook only). Requires `OPENAI_API_KEY`; does not call the network in this release.
 */
export class OpenAiLlmSlotFiller implements LlmSlotFiller {
  readonly id = "openai" as const;

  fillSlot(slot: VcirSlot, ctx: LlmSlotFillContext): LlmSlotFillResult {
    void slot;
    void ctx;
    const key = process.env.OPENAI_API_KEY?.trim();
    if (!key) {
      throw new Error(
        "CLC openai LLM slot fill requires OPENAI_API_KEY (set the env var locally; never commit keys). " +
          `Use --llm dry-run or ${PROVIDER_ENV}=dry-run for offline fill.`,
      );
    }
    throw new Error(
      "CLC openai LLM slot fill is not wired yet (hook only). Use --llm dry-run for deterministic fill.",
    );
  }
}