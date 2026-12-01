/** Deterministic placeholder bodies and call args from a TS type signature string (no LLM). */

function paramNames(params: string): string[] {
  if (!params.trim()) return [];
  return params.split(",").map((p) => {
    const m = p.trim().match(/^(\w+)\s*(\?)?\s*:/);
    return m ? m[1] : "_";
  });
}

function defaultArgForParam(param: string): string {
  const p = param.trim();
  if (/\?\s*:/.test(p) || p.endsWith("?")) return "undefined";
  if (/: string\b/.test(p)) return '""';
  if (/: number\b/.test(p)) return "0";
  if (/: boolean\b/.test(p)) return "false";
  if (/: void\b/.test(p)) return "undefined";
  if (/Promise</.test(p)) return "undefined as never";
  if (/\[\]/.test(p) || /Array</.test(p)) return "[]";
  return "{} as never";
}

export function placeholderCallArgs(typeSig: string): string {
  const fnMatch = typeSig.trim().match(/^\(([^)]*)\)\s*=>/);
  if (!fnMatch) return "";
  const parts = fnMatch[1].split(",").map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return "";
  return parts.map(defaultArgForParam).join(", ");
}

export function placeholderSlotBody(typeSig: string, slotId: string): string {
  const trimmed = typeSig.trim();
  const fnMatch = trimmed.match(/^\(([^)]*)\)\s*=>\s*(.+)$/);
  if (!fnMatch) {
    return `(() => {
  throw new Error("CLC placeholder: unsupported slot signature for ${slotId}");
})`;
  }
  const params = fnMatch[1];
  const ret = fnMatch[2].trim();
  const names = paramNames(params);
  const paramList = params.trim() ? names.join(", ") : "";
  const voidBody = `{ /* clc-placeholder ${slotId} */ void 0; }`;
  const promiseVoid = ret === "Promise<void>" ? "Promise.resolve()" : null;
  const promiseMatch = ret.match(/^Promise<(.+)>$/);
  let body: string;
  if (ret === "void") body = voidBody;
  else if (promiseVoid) body = `{ return Promise.resolve(); }`;
  else if (promiseMatch) body = `{ return Promise.resolve(${defaultReturnForType(promiseMatch[1])}); }`;
  else body = `{ return ${defaultReturnForType(ret)}; }`;
  return `(${paramList}) => ${body}`;
}

function defaultReturnForType(type: string): string {
  const t = type.trim();
  if (t === "void") return "undefined";
  if (t === "string") return '""';
  if (t === "number") return "0";
  if (t === "boolean") return "false";
  if (t.startsWith("Promise<")) return "undefined as never";
  return "{} as never";
}