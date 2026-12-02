import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const moduleDir = dirname(fileURLToPath(import.meta.url));

/** Repo root when server runs from `dist/gui/` after build. */
export function repoRoot(): string {
  return resolve(moduleDir, "../..");
}

export function cliPath(): string {
  return join(repoRoot(), "dist", "cli.js");
}

export function examplesDir(): string {
  return join(repoRoot(), "examples");
}

export function guiStaticDir(): string {
  return join(repoRoot(), "gui");
}

export function resolveRepoPath(relativePath: string): string {
  const abs = resolve(repoRoot(), relativePath);
  const root = repoRoot() + "/";
  if (!abs.startsWith(root) && abs !== repoRoot()) {
    throw new Error("path escapes repository root");
  }
  return abs;
}