import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { Vcir } from "../schemas/vcir.js";
import type { z } from "zod";
import type { VcirSlotSchema } from "../schemas/vcir.js";
import { sanitizeModuleName, slotToRustFnName } from "../emit/rust.js";
import {
  placeholderRustCallArgs,
  placeholderRustSlotBody,
  rustBodyFromSharedTemplate,
} from "./rust-placeholder.js";

type VcirSlot = z.infer<typeof VcirSlotSchema>;

export interface FillRustOptions {
  /** Directory with `<slotId>.template` (shared with TS) or `<slotId>.rust.template` */
  templateDir?: string;
}

const SLOT_STUB_RE =
  /\/\/\/ SLOT ([^ \n]+) — fill: [^\n]+\n\/\/\/ VCIR type: [^\n]+\npub fn (\w+)\([^)]*\)(?: -> [^\n]+)? \{\n    unimplemented!\("CLC slot not filled: ([^"]+)"\);\n\}/g;

function resolveTemplatePath(slotId: string, templateDir: string): string | undefined {
  const rustPath = join(templateDir, `${slotId}.rust.template`);
  if (existsSync(rustPath)) return rustPath;
  const sharedPath = join(templateDir, `${slotId}.template`);
  if (existsSync(sharedPath)) return sharedPath;
  return undefined;
}

export function resolveRustSlotBody(
  slot: VcirSlot,
  templateDir: string,
): { body: string; source: "template" | "placeholder" } {
  const templatePath = resolveTemplatePath(slot.id, templateDir);
  if (templatePath) {
    const raw = readFileSync(templatePath, "utf8").trim();
    const body = templatePath.endsWith(".rust.template")
      ? raw
      : rustBodyFromSharedTemplate(raw, slot);
    return { body, source: "template" };
  }
  return {
    body: placeholderRustSlotBody(slot.typeSig, slot.id),
    source: "placeholder",
  };
}

export function fillRustSlotStubsInSource(
  source: string,
  slots: VcirSlot[],
  templateDir: string,
): { content: string; filled: string[] } {
  const byId = new Map(slots.map((s) => [s.id, s]));
  const filled: string[] = [];
  let content = source.replace(SLOT_STUB_RE, (full, id, fn, id2) => {
      const slot = byId.get(id) ?? byId.get(id2);
      if (!slot) return full;
      const { body, source: src } = resolveRustSlotBody(slot, templateDir);
      filled.push(`${id} (${src})`);
      const retMatch = full.match(/pub fn \w+\([^)]*\)( -> [^\n]+)? \{/);
      const retClause = retMatch?.[1] ?? "";
      const lines = body.split("\n");
      const indentedBody = lines.map((l) => (l ? `    ${l}` : "    ")).join("\n");
      return `/// SLOT ${id} — filled (${src})\n/// VCIR type: ${slot.typeSig}\npub fn ${fn}(${paramListFromStub(full)})${retClause} {\n${indentedBody}\n}`;
    },
  );

  for (const slot of slots) {
    const fn = slotToRustFnName(slot.id);
    const callRe = new RegExp(
      `${fn}\\(/\\* slot args per ${slot.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\*/\\)`,
      "g",
    );
    const args = placeholderRustCallArgs(slot.typeSig);
    content = content.replace(callRe, `${fn}(${args})`);
    const bareRe = new RegExp(
      `${fn}\\(/\\* arg \\*/\\)`,
      "g",
    );
    content = content.replace(bareRe, `${fn}(${args})`);
  }

  return { content, filled };
}

function paramListFromStub(full: string): string {
  const m = full.match(/pub fn \w+\(([^)]*)\)/);
  return m?.[1] ?? "";
}

export function fillRustModules(
  vcir: Vcir,
  outDir: string,
  options: FillRustOptions = {},
): { paths: string[]; filled: string[] } {
  const templateDir = options.templateDir ?? join(process.cwd(), "examples/slots");
  const paths: string[] = [];
  const filled: string[] = [];

  for (const mod of vcir.modules) {
    const rel = join("src", sanitizeModuleName(mod.name), "mod.rs");
    const full = join(outDir, rel);
    if (!existsSync(full)) {
      throw new Error(`missing emitted file ${full} (run emit-rust first)`);
    }
    const source = readFileSync(full, "utf8");
    const result = fillRustSlotStubsInSource(source, mod.slots, templateDir);
    if (result.filled.length === 0 && mod.slots.length > 0) {
      throw new Error(`no slot stubs filled in ${full}`);
    }
    writeFileSync(full, result.content, "utf8");
    paths.push(full);
    filled.push(...result.filled);
  }

  return { paths, filled };
}