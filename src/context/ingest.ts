import { existsSync, readFileSync } from "node:fs";
import { resolve, relative, normalize, sep } from "node:path";
import type { ContextBundle, BundleSymbolSchema } from "../schemas/bundle.js";
import type { IslDocument } from "../schemas/isl.js";
import { sha256Tagged, stableStringify } from "../seal/hash.js";
import { z } from "zod";
import { contextPlanRefs } from "./plan.js";

type BundleSymbol = z.infer<typeof BundleSymbolSchema>;

export interface IngestOptions {
  rootDir: string;
  bundle: ContextBundle;
}

export interface IngestResult {
  bundle: ContextBundle;
  ingested: string[];
  skipped: string[];
  warnings: string[];
}

export function emptyBundle(): ContextBundle {
  return {
    version: "bundle/0.1",
    symbols: {},
    types: {},
    policies: {},
    meta: { ingest: [] },
  };
}

export function computeBundleContentHash(bundle: ContextBundle): string {
  const { hash: _omit, ...body } = bundle;
  return sha256Tagged(stableStringify(body));
}

export function parseFileRef(ref: string): { relativePath: string; symbol?: string } | undefined {
  const raw = ref.startsWith("file:") ? ref.slice("file:".length) : undefined;
  if (raw === undefined) return undefined;
  const hashIdx = raw.indexOf("#");
  if (hashIdx >= 0) {
    return { relativePath: raw.slice(0, hashIdx), symbol: raw.slice(hashIdx + 1) || undefined };
  }
  return { relativePath: raw };
}

function resolveUnderRoot(rootDir: string, relativePath: string): string | undefined {
  const root = resolve(rootDir);
  const candidate = resolve(root, relativePath);
  const rel = relative(root, candidate);
  if (rel.startsWith("..") || rel.split(sep).includes("..")) return undefined;
  return candidate;
}

function extractTypeScriptSymbol(source: string, name: string): string | undefined {
  const declRe = new RegExp(
    `(?:export\\s+)?(?:interface|type|class|function|const)\\s+${name}\\b`,
  );
  const match = declRe.exec(source);
  if (!match) return undefined;
  const start = match.index;
  let i = match.index + match[0].length;
  while (i < source.length && /\s/.test(source[i]!)) i++;
  if (source[i] === "{") {
    let depth = 0;
    const begin = start;
    for (; i < source.length; i++) {
      const ch = source[i]!;
      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) return source.slice(begin, i + 1).trim();
      }
    }
    return undefined;
  }
  const semi = source.indexOf(";", i);
  if (semi >= 0) return source.slice(start, semi + 1).trim();
  const lineEnd = source.indexOf("\n", i);
  return source.slice(start, lineEnd >= 0 ? lineEnd : undefined).trim();
}

function symbolKeysForFileRef(ref: string, relativePath: string, symbol?: string): string[] {
  const keys = new Set<string>();
  if (symbol) keys.add(symbol);
  const posixPath = relativePath.replace(/\\/g, "/");
  keys.add(ref);
  keys.add(`file:${posixPath}`);
  if (symbol) keys.add(`file:${posixPath}#${symbol}`);
  const slash = posixPath.lastIndexOf("/");
  const stem = slash >= 0 ? posixPath.slice(slash + 1) : posixPath;
  const base = stem.replace(/\.[^.]+$/, "");
  if (symbol) keys.add(`${base}/${symbol}`);
  return [...keys];
}

function mergeSymbol(
  bundle: ContextBundle,
  entry: BundleSymbol,
  keys: string[],
): void {
  for (const key of keys) {
    bundle.symbols[key] = entry;
  }
  const sig = entry.signature;
  if (sig && entry.kind === "type") {
    if (!bundle.types) bundle.types = {};
    for (const key of keys) {
      if (!key.includes("#") && !key.startsWith("file:")) bundle.types[key] = sig;
    }
  }
}

function ensureMeta(bundle: ContextBundle): void {
  if (!bundle.meta) bundle.meta = {};
  if (!bundle.meta.ingest) bundle.meta.ingest = [];
}

function findIngestRecord(bundle: ContextBundle, ref: string) {
  return bundle.meta?.ingest?.find((r) => r.ref === ref);
}

export function ingestFileRef(
  bundle: ContextBundle,
  ref: string,
  rootDir: string,
): { status: "ingested" | "skipped" | "error"; message?: string } {
  const parsed = parseFileRef(ref);
  if (!parsed) {
    return { status: "error", message: `not a file: ref: ${ref}` };
  }
  const abs = resolveUnderRoot(rootDir, parsed.relativePath);
  if (!abs || !existsSync(abs)) {
    return { status: "error", message: `file not found under root: ${parsed.relativePath}` };
  }
  const source = readFileSync(abs, "utf8");
  const contentHash = sha256Tagged(source);
  const existing = findIngestRecord(bundle, ref);
  if (existing?.contentHash === contentHash) {
    return { status: "skipped" };
  }

  const symbol = parsed.symbol;
  const signature =
    (symbol ? extractTypeScriptSymbol(source, symbol) : undefined) ??
    (symbol ? undefined : source.trim()) ??
    source.trim();

  const posixPath = parsed.relativePath.replace(/\\/g, "/");
  const entry: BundleSymbol = {
    kind: "type",
    path: posixPath,
    signature,
  };

  ensureMeta(bundle);
  const keys = symbolKeysForFileRef(ref, parsed.relativePath, symbol);
  mergeSymbol(bundle, entry, keys);

  if (existing) {
    existing.contentHash = contentHash;
  } else {
    bundle.meta!.ingest!.push({ ref, contentHash });
  }
  return { status: "ingested" };
}

export function ingestBundleRef(
  bundle: ContextBundle,
  ref: string,
): { status: "skipped" | "missing" } {
  const normalized = ref.replace(/^bundle:/, "");
  if (
    bundle.symbols[normalized] ||
    bundle.types?.[normalized] ||
    bundle.policies?.[normalized]
  ) {
    return { status: "skipped" };
  }
  return { status: "missing" };
}

export function ingestContextPlan(document: IslDocument, options: IngestOptions): IngestResult {
  const bundle: ContextBundle = structuredClone(options.bundle);
  ensureMeta(bundle);

  const refs = contextPlanRefs(document);
  const ingested: string[] = [];
  const skipped: string[] = [];
  const warnings: string[] = [];

  for (const ref of refs) {
    if (ref.startsWith("file:")) {
      const result = ingestFileRef(bundle, ref, options.rootDir);
      if (result.status === "ingested") ingested.push(ref);
      else if (result.status === "skipped") skipped.push(ref);
      else if (result.message) warnings.push(`${ref}: ${result.message}`);
    } else {
      const result = ingestBundleRef(bundle, ref);
      if (result.status === "skipped") skipped.push(ref);
      else warnings.push(`${ref}: not in bundle (non-file ingest not implemented)`);
    }
  }

  bundle.hash = computeBundleContentHash(bundle);
  return { bundle, ingested, skipped, warnings };
}