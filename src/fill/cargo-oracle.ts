import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

export interface CargoOracleResult {
  ok: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  skipped: boolean;
  skipReason?: string;
}

export function isCargoAvailable(): boolean {
  const result = spawnSync("cargo", ["--version"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return result.status === 0;
}

export function resolveCargoManifest(outDir: string): string {
  const path = join(outDir, "Cargo.toml");
  if (!existsSync(path)) {
    throw new Error(`missing Cargo.toml in ${outDir} (run emit-rust first)`);
  }
  return resolve(path);
}

export function runCargoOracle(outDir: string): CargoOracleResult {
  if (!isCargoAvailable()) {
    return {
      ok: true,
      exitCode: null,
      stdout: "",
      stderr: "",
      skipped: true,
      skipReason: "cargo not found in PATH",
    };
  }
  const manifest = resolveCargoManifest(outDir);
  const result = spawnSync("cargo", ["check", "--manifest-path", manifest], {
    cwd: process.cwd(),
    encoding: "utf8",
  });
  const stdout = result.stdout ?? "";
  const stderr = result.stderr ?? "";
  const exitCode = result.status;
  return {
    ok: exitCode === 0,
    exitCode,
    stdout,
    stderr,
    skipped: false,
  };
}