/** Deterministic Rust slot bodies and call args from VCIR TS type signatures (no LLM). */

function rustDefaultArgForTsType(ty: string): string {
  const t = ty.trim();
  if (t === "string") return '""';
  if (t === "number") return "0.0";
  if (t === "boolean") return "false";
  if (t === "void" || t === "Promise<void>") return "()";
  return "Default::default()";
}

export function placeholderRustCallArgs(typeSig: string): string {
  const fnMatch = typeSig.trim().match(/^\(([^)]*)\)\s*=>/);
  if (!fnMatch) return "";
  const parts = fnMatch[1]
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return "";
  return parts
    .map((p) => {
      const colon = p.indexOf(":");
      const ty = colon === -1 ? p : p.slice(colon + 1).trim();
      return rustDefaultArgForTsType(ty);
    })
    .join(", ");
}

export function placeholderRustSlotBody(typeSig: string, slotId: string): string {
  const trimmed = typeSig.trim();
  const fnMatch = trimmed.match(/^\(([^)]*)\)\s*=>\s*(.+)$/);
  if (!fnMatch) {
    return `// clc-placeholder: unsupported signature for ${slotId}`;
  }
  const ret = fnMatch[2].trim();
  if (ret === "void" || ret === "Promise<void>") {
    return `// clc-placeholder ${slotId}`;
  }
  if (ret === "string") return '"".to_string()';
  if (ret === "number") return "0.0";
  if (ret === "boolean") return "false";
  const promiseMatch = ret.match(/^Promise<(.+)>$/);
  if (promiseMatch) {
    const inner = promiseMatch[1].trim();
    if (inner === "void") return "()";
    if (inner === "string") return '"".to_string()';
    if (inner === "number") return "0.0";
    if (inner === "boolean") return "false";
  }
  return "Default::default()";
}

function rustParamNameFromTs(tsName: string): string {
  return tsName.startsWith("_") ? tsName : `_${tsName}`;
}

/** Best-effort: reuse shared TS `.template` bodies for simple hello/log patterns. */
export function rustBodyFromSharedTemplate(templateBody: string, slot: { typeSig: string; id: string }): string {
  const trimmed = templateBody.trim();
  if (!trimmed.includes("=>") && !trimmed.includes("console.")) {
    return trimmed;
  }
  const arrow = trimmed.match(/^\([^)]*\)\s*=>\s*\{([\s\S]*)\}$/);
  if (arrow) {
    let inner = arrow[1].trim();
    inner = inner.replace(/console\.log\(`Hello, \$\{(\w+)\}`\);?/g, (_m, p: string) =>
      `println!("Hello, {}", ${rustParamNameFromTs(p)});`,
    );
    inner = inner.replace(/console\.log\(([^)]+)\);?/g, 'println!("{}", $1);');
    if (inner && !inner.includes("console.")) return inner;
  }
  return placeholderRustSlotBody(slot.typeSig, slot.id);
}