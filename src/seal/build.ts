import type { ContextBundle } from "../schemas/bundle.js";
import type { Vcir } from "../schemas/vcir.js";
import { sha256Tagged, stableStringify } from "./hash.js";
import { VERIFIER_VERSION } from "./version.js";

export interface SbpSeal {
  bundleHash: string;
  islPathHash: string;
  vcirHash: string;
  verifierVersion: string;
  seal: string;
}

export function hashBundle(bundle: ContextBundle | undefined): string {
  if (!bundle) return sha256Tagged("");
  if (bundle.hash) return bundle.hash;
  return sha256Tagged(stableStringify(bundle));
}

/** Content-addressed ISL source with normalized relative path for reproducible seals. */
export function hashIslPath(islPath: string, source: string): string {
  const normalized = islPath.replace(/\\/g, "/");
  return sha256Tagged(`${normalized}\n${source}`);
}

export function hashVcir(vcir: Vcir): string {
  return sha256Tagged(stableStringify(vcir));
}

export function combineSeal(parts: {
  bundleHash: string;
  islPathHash: string;
  vcirHash: string;
  verifierVersion: string;
}): string {
  const payload = [parts.bundleHash, parts.islPathHash, parts.vcirHash, parts.verifierVersion].join(
    "\n",
  );
  return sha256Tagged(payload);
}

export function buildSbpSeal(
  islPath: string,
  islSource: string,
  vcir: Vcir,
  bundle?: ContextBundle,
): SbpSeal {
  const bundleHash = hashBundle(bundle);
  const islPathHash = hashIslPath(islPath, islSource);
  const vcirHash = hashVcir(vcir);
  const verifierVersion = VERIFIER_VERSION;
  const seal = combineSeal({ bundleHash, islPathHash, vcirHash, verifierVersion });
  return { bundleHash, islPathHash, vcirHash, verifierVersion, seal };
}