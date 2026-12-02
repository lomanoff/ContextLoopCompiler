import { readFileSync } from "node:fs";
import { parseAndValidateIsl } from "../parser/index.js";
import type { LedgerEntryContentSchema } from "../schemas/ledger.js";
import type { z } from "zod";

type LedgerContent = z.infer<typeof LedgerEntryContentSchema>;

const CAPABILITY_LINE = /^\s*CAPABILITY\s+(.+)$/gim;
const STEP_LINE = /^\s*STEP\s+\S+\s+(\S+)/gim;

function tokenizeEffectList(raw: string): Set<string> {
  const out = new Set<string>();
  for (const part of raw.split(/\s+/)) {
    const t = part.trim();
    if (t) out.add(t);
  }
  return out;
}

/** Explicit ISL-like lines and optional structured `effects` (no NL keyword guessing). */
function effectsFromText(text: string): Set<string> {
  const out = new Set<string>();
  let m: RegExpExecArray | null;
  CAPABILITY_LINE.lastIndex = 0;
  while ((m = CAPABILITY_LINE.exec(text)) !== null) {
    for (const e of tokenizeEffectList(m[1] ?? "")) out.add(e);
  }
  STEP_LINE.lastIndex = 0;
  while ((m = STEP_LINE.exec(text)) !== null) {
    const eff = m[1]?.trim();
    if (eff && !eff.startsWith("slot:")) out.add(eff);
  }
  return out;
}

function effectsFromStructured(content: Record<string, unknown>): Set<string> {
  const out = new Set<string>();
  const raw = content.effects;
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string" && item.trim()) out.add(item.trim());
    }
  }
  return out;
}

export function effectsFromLedgerContent(content: LedgerContent): Set<string> {
  if (typeof content === "string") return effectsFromText(content);
  const out = effectsFromText(JSON.stringify(content));
  for (const e of effectsFromStructured(content)) out.add(e);
  return out;
}

export function effectsFromIslSource(source: string): Set<string> {
  const fromText = effectsFromText(source);
  const { document, errors } = parseAndValidateIsl(source);
  if (errors.length === 0) {
    for (const c of document.capabilities) fromText.add(c);
    for (const mod of document.modules) {
      for (const step of mod.steps) {
        if (!step.effect.startsWith("slot:")) fromText.add(step.effect);
      }
    }
  }
  return fromText;
}

export function effectsFromIslFile(islPath: string): Set<string> {
  const source = readFileSync(islPath, "utf8");
  return effectsFromIslSource(source);
}

export function isSubset(child: Set<string>, parent: Set<string>): boolean {
  for (const e of child) {
    if (!parent.has(e)) return false;
  }
  return true;
}

export function setDiff(child: Set<string>, parent: Set<string>): string[] {
  const extra: string[] = [];
  for (const e of child) {
    if (!parent.has(e)) extra.push(e);
  }
  return extra.sort();
}