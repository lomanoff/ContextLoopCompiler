import { writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const require = createRequire(import.meta.url);
const tscBin = require.resolve("typescript/bin/tsc");

const TSCONFIG = {
  compilerOptions: {
    target: "ES2022",
    module: "Node16",
    moduleResolution: "Node16",
    strict: true,
    skipLibCheck: true,
    noEmit: true,
  },
  include: ["**/*.ts"],
} as const;

export function ensureFillTsconfig(outDir: string): string {
  const path = join(outDir, "tsconfig.json");
  if (!existsSync(path)) {
    writeFileSync(path, `${JSON.stringify(TSCONFIG, null, 2)}\n`, "utf8");
  }
  return path;
}

export interface TscOracleResult {
  ok: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
}

export function runTscOracle(outDir: string): TscOracleResult {
  const tsconfig = resolve(ensureFillTsconfig(outDir));
  const result = spawnSync(process.execPath, [tscBin, "--noEmit", "-p", tsconfig], {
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
  };
}