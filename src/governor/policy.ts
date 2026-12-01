/**
 * Semantic Governor — effects treated as irreversible or security-sensitive.
 * Override via setDangerousEffects() in tests or future policy bundles.
 */

let dangerousEffects: readonly string[] = ["net", "exec", "db", "io:write"];

export function getDangerousEffects(): readonly string[] {
  return dangerousEffects;
}

export function setDangerousEffects(effects: readonly string[]): void {
  dangerousEffects = [...effects];
}

export function resetDangerousEffects(): void {
  dangerousEffects = ["net", "exec", "db", "io:write"];
}

/** Exact match; domain-only entries (e.g. net) match net:prod; action-qualified (io:write) do not match io:read. */
export function isDangerousEffect(effect: string): boolean {
  return dangerousEffects.some((d) => {
    if (d === effect) return true;
    if (!d.includes(":")) {
      return effect === d || effect.startsWith(`${d}:`);
    }
    return effect === d || effect.startsWith(`${d}:`);
  });
}