import { spawn } from "node:child_process";
import { cliPath, resolveRepoPath } from "./repo-paths.js";

export type CliRunResult = {
  stdout: string;
  stderr: string;
  exitCode: number;
  json?: unknown;
  errorLines: string[];
};

export function subcommandArgv(subcommand: string | string[] | undefined): string[] {
  if (subcommand === undefined || subcommand === "") return ["verify"];
  if (Array.isArray(subcommand)) return subcommand.filter(Boolean);
  return subcommand.trim().split(/\s+/);
}

function tryParseStdoutJson(stdout: string): unknown | undefined {
  const trimmed = stdout.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return undefined;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return undefined;
  }
}

export function stderrToErrorLines(stderr: string): string[] {
  return stderr
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0);
}

export function runCli(
  subcommand: string | string[],
  islAbs: string,
  options: {
    bundleAbs?: string;
    extraArgs?: string[];
  } = {}
): Promise<CliRunResult> {
  const args = [cliPath(), ...subcommandArgv(subcommand), islAbs];
  if (options.bundleAbs) args.push("--bundle", options.bundleAbs);
  if (options.extraArgs?.length) args.push(...options.extraArgs);

  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, {
      cwd: resolveRepoPath("."),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr?.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("close", (code) => {
      const exitCode = code ?? 1;
      const json = tryParseStdoutJson(stdout);
      const errorLines = stderrToErrorLines(stderr);
      if (exitCode !== 0 && json && typeof json === "object" && json !== null) {
        const rec = json as Record<string, unknown>;
        if (Array.isArray(rec.parseErrors)) {
          for (const e of rec.parseErrors) errorLines.push(String(e));
        }
        if (rec.ok === false && typeof rec.message === "string") {
          errorLines.push(rec.message);
        }
      }
      resolve({ stdout, stderr, exitCode, json, errorLines });
    });
    child.on("error", (err) => {
      const msg = String(err);
      resolve({
        stdout,
        stderr: msg,
        exitCode: 1,
        errorLines: [msg],
      });
    });
  });
}