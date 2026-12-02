import { existsSync, readdirSync, readFileSync } from "node:fs";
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
  if (symbol && posixPath.replace(/\\/g, "/").startsWith("types/")) {
    keys.add(`types/${symbol}`);
  }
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

function parseBundleTypesRef(ref: string): string | undefined {
  if (!ref.startsWith("bundle:types/")) return undefined;
  const name = ref.slice("bundle:types/".length);
  return name.length > 0 ? name : undefined;
}

function bundleTypesKey(typeName: string): string {
  return `types/${typeName}`;
}

function findPairedFileRef(document: IslDocument, bundleTypesRef: string): string | undefined {
  const typeName = parseBundleTypesRef(bundleTypesRef);
  if (!typeName) return undefined;
  for (const need of document.contextNeeds) {
    if (!need.refs.includes(bundleTypesRef)) continue;
    for (const r of need.refs) {
      if (!r.startsWith("file:")) continue;
      const parsed = parseFileRef(r);
      if (parsed?.symbol === typeName) return r;
    }
  }
  return undefined;
}

function discoverTypesFileRef(rootDir: string, typeName: string): string | undefined {
  const typesDir = resolveUnderRoot(rootDir, "types");
  if (!typesDir || !existsSync(typesDir)) return undefined;
  for (const ent of readdirSync(typesDir)) {
    if (!ent.endsWith(".ts")) continue;
    const relativePath = `types/${ent}`;
    const abs = resolveUnderRoot(rootDir, relativePath);
    if (!abs) continue;
    const source = readFileSync(abs, "utf8");
    if (extractTypeScriptSymbol(source, typeName)) {
      return `file:${relativePath}#${typeName}`;
    }
  }
  return undefined;
}

/**
 * Resolve `bundle:types/<Name>` via paired `file:types/...#Name` in the same CONTEXT need,
 * or any `types/*.ts` under `rootDir` that exports `<Name>`.
 */
export function ingestBundleTypesRef(
  document: IslDocument,
  bundle: ContextBundle,
  ref: string,
  rootDir: string,
): { status: "ingested" | "skipped" | "error"; message?: string } {
  const typeName = parseBundleTypesRef(ref);
  if (!typeName) {
    return { status: "error", message: `not bundle:types ref: ${ref}` };
  }
  const key = bundleTypesKey(typeName);
  if (bundle.symbols[key] || bundle.types?.[key]) {
    return { status: "skipped" };
  }

  const fileRef =
    findPairedFileRef(document, ref) ?? discoverTypesFileRef(rootDir, typeName);
  if (!fileRef) {
    return { status: "error", message: `no file:types source for ${ref}` };
  }

  const fileResult = ingestFileRef(bundle, fileRef, rootDir);
  if (fileResult.status === "error") return fileResult;

  if (!bundle.symbols[key] && !bundle.types?.[key]) {
    const src =
      bundle.symbols[typeName] ??
      bundle.symbols[fileRef] ??
      bundle.symbols[`file:${parseFileRef(fileRef)!.relativePath}#${typeName}`];
    if (!src) {
      return { status: "error", message: `ingested file but missing types/${typeName}` };
    }
    mergeSymbol(bundle, src, [key]);
  }

  const warmed = Boolean(bundle.symbols[key] || bundle.types?.[key]);
  if (fileResult.status === "ingested" || warmed) return { status: "ingested" };
  return { status: "skipped" };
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
    } else if (ref.startsWith("bundle:types/")) {
      const result = ingestBundleTypesRef(document, bundle, ref, options.rootDir);
      if (result.status === "ingested") ingested.push(ref);
      else if (result.status === "skipped") skipped.push(ref);
      else if (result.message) warnings.push(`${ref}: ${result.message}`);
    } else if (ref.startsWith("bundle:")) {
      const result = ingestBundleRef(bundle, ref);
      if (result.status === "skipped") skipped.push(ref);
      else warnings.push(`${ref}: not in bundle (non-file ingest not implemented)`);
    }
  }

  bundle.hash = computeBundleContentHash(bundle);
  return { bundle, ingested, skipped, warnings };
}