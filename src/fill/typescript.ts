import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { Vcir, VcirSlotSchema } from "../schemas/vcir.js";
import { sanitizeModuleName, slotToFunctionName } from "../emit/slot-names.js";
import { placeholderCallArgs, placeholderSlotBody } from "./placeholder.js";
import {
  createLlmSlotFiller,
  defaultLlmProviderFromEnv,
  type LlmProviderId,
  type LlmSlotFiller,
} from "./llm-provider.js";
import type { z } from "zod";

type VcirSlot = z.infer<typeof VcirSlotSchema>;

export interface FillTsOptions {
  /** Directory with `<slotId>.template` files (default `examples/slots`). */
  templateDir?: string;
  /** LLM slot-fill provider (`dry-run` default). Overrides `CLC_LLM_PROVIDER` when set. */
  llmProvider?: LlmProviderId;
}

function slotUsesLlmFiller(slot: VcirSlot): boolean {
  const strategy = slot.fillStrategy ?? "llm";
  return strategy === "llm";
}

function resolveSlotBodyForSlot(
  slot: VcirSlot,
  templateDir: string,
  llmFiller: LlmSlotFiller | undefined,
): { body: string; source: "template" | "placeholder" | "llm" } {
  if (slotUsesLlmFiller(slot)) {
    const filler = llmFiller ?? createLlmSlotFiller(defaultLlmProviderFromEnv());
    return filler.fillSlot(slot, { templateDir });
  }
  return resolveSlotBody(slot, templateDir);
}

const SLOT_STUB_RE =
  /\/\*\* SLOT ([^ ]+) — fill: [^*]+ \*\/\nexport const (\w+): ([^\n]+) = \(\(\) => \{\n  throw new Error\("CLC slot not filled: ([^"]+)"\);\n\}\) as ([^;]+);/g;

export function resolveSlotBody(
  slot: VcirSlot,
  templateDir: string,
): { body: string; source: "template" | "placeholder" } {
  const templatePath = join(templateDir, `${slot.id}.template`);
  if (existsSync(templatePath)) {
    return { body: readFileSync(templatePath, "utf8").trim(), source: "template" };
  }
  return {
    body: placeholderSlotBody(slot.typeSig, slot.id),
    source: "placeholder",
  };
}

export function fillSlotStubsInSource(
  source: string,
  slots: VcirSlot[],
  templateDir: string,
  fillOptions: Pick<FillTsOptions, "llmProvider"> = {},
): { content: string; filled: string[] } {
  const llmFiller = fillOptions.llmProvider
    ? createLlmSlotFiller(fillOptions.llmProvider)
    : undefined;
  const byId = new Map(slots.map((s) => [s.id, s]));
  const filled: string[] = [];
  let content = source.replace(SLOT_STUB_RE, (full, id, fn, typeSig, id2, typeSig2) => {
    const slot = byId.get(id) ?? byId.get(id2);
    if (!slot) return full;
    const { body, source: src } = resolveSlotBodyForSlot(slot, templateDir, llmFiller);
    filled.push(`${id} (${src})`);
    const tsBody =
      body.startsWith("(") || body.startsWith("async ")
        ? body
        : body.includes("=>")
          ? body
          : `(${paramNamesFromSig(slot.typeSig)}) => ${body.startsWith("{") ? body : `{\n${body}\n}`}`;
    return `/** SLOT ${id} — filled (${src}) */\nexport const ${fn}: ${typeSig} = ${tsBody};`;
  });

  for (const slot of slots) {
    const fn = slotToFunctionName(slot.id);
    const callRe = new RegExp(
      `await ${fn}\\(/\\* slot args per ${slot.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\*/\\);`,
      "g",
    );
    const args = placeholderCallArgs(slot.typeSig);
    content = content.replace(callRe, `${fn}(${args});`);
    const bareCallRe = new RegExp(
      `${fn}\\(/\\* slot args per ${slot.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\*/\\)`,
      "g",
    );
    content = content.replace(bareCallRe, `${fn}(${args})`);
  }

  return { content, filled };
}

function paramNamesFromSig(typeSig: string): string {
  const m = typeSig.trim().match(/^\(([^)]*)\)\s*=>/);
  if (!m || !m[1].trim()) return "";
  return m[1]
    .split(",")
    .map((p) => {
      const name = p.trim().match(/^(\w+)/);
      return name ? name[1] : "_";
    })
    .join(", ");
}

export function fillTypeScriptModules(
  vcir: Vcir,
  outDir: string,
  options: FillTsOptions = {},
): { paths: string[]; filled: string[] } {
  const templateDir = options.templateDir ?? join(process.cwd(), "examples/slots");
  const paths: string[] = [];
  const filled: string[] = [];

  for (const mod of vcir.modules) {
    const rel = join(sanitizeModuleName(mod.name), "index.ts");
    const full = join(outDir, rel);
    if (!existsSync(full)) {
      throw new Error(`missing emitted file ${full} (run emit-ts first)`);
    }
    const source = readFileSync(full, "utf8");
    const result = fillSlotStubsInSource(source, mod.slots, templateDir, {
      llmProvider: options.llmProvider,
    });
    if (result.filled.length === 0 && mod.slots.length > 0) {
      throw new Error(`no slot stubs filled in ${full}`);
    }
    writeFileSync(full, result.content, "utf8");
    paths.push(full);
    filled.push(...result.filled);
  }

  return { paths, filled };
}