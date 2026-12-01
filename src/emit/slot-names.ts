export function slotToFunctionName(slotId: string): string {
  return slotId.replace(/[^a-zA-Z0-9_]/g, "_");
}

export function sanitizeModuleName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_]/g, "_");
}