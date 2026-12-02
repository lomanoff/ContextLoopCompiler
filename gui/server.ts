#!/usr/bin/env node
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readdir, readFile } from "node:fs/promises";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import { cliPath, examplesDir, guiStaticDir, resolveRepoPath } from "./repo-paths.js";
import { exampleMeta, LEDGER_HELLO_PATH } from "./example-meta.js";
import { runCli, subcommandArgv } from "./run-cli.js";

const PORT = Number(process.env.CLC_GUI_PORT ?? 3847);
const HOST = process.env.CLC_GUI_HOST ?? "127.0.0.1";

type RunBody = {
  subcommand?: string | string[];
  islPath?: string;
  bundlePath?: string;
  ledgerPath?: string;
  extraArgs?: string[];
  outDir?: string;
};

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

function contentType(filePath: string): string {
  const ext = extname(filePath).toLowerCase();
  switch (ext) {
    case ".html":
      return "text/html; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".js":
      return "text/javascript; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    default:
      return "application/octet-stream";
  }
}

async function listExamples(): Promise<{ name: string; path: string }[]> {
  const dir = examplesDir();
  const entries = await readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && e.name.endsWith(".isl"))
    .map((e) => ({ name: e.name, path: `examples/${e.name}` }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function handleApiExamples(res: ServerResponse): Promise<void> {
  sendJson(res, 200, await listExamples());
}

async function handleApiExampleFile(name: string, res: ServerResponse): Promise<void> {
  if (!/^[\w.-]+\.isl$/.test(name)) {
    sendJson(res, 400, { error: "invalid example name" });
    return;
  }
  const path = `examples/${name}`;
  try {
    const content = await readFile(resolveRepoPath(path), "utf8");
    sendJson(res, 200, { name, path, content, meta: exampleMeta(name) });
  } catch {
    sendJson(res, 404, { error: "not found" });
  }
}

async function handleApiExampleMeta(name: string, res: ServerResponse): Promise<void> {
  if (!/^[\w.-]+\.isl$/.test(name)) {
    sendJson(res, 400, { error: "invalid example name" });
    return;
  }
  sendJson(res, 200, exampleMeta(name));
}

async function handleApiLedger(res: ServerResponse): Promise<void> {
  try {
    const abs = resolveRepoPath(LEDGER_HELLO_PATH);
    const content = await readFile(abs, "utf8");
    const data = JSON.parse(content) as unknown;
    sendJson(res, 200, { path: LEDGER_HELLO_PATH, data });
  } catch {
    sendJson(res, 404, { error: "ledger not found" });
  }
}

function subcommandNeedsBundle(subcommand: string | string[] | undefined): boolean {
  const parts = subcommandArgv(subcommand);
  const head = parts[0] ?? "";
  if (head === "vcir" || head === "parse" || head === "compose") return false;
  if (head === "context" && parts[1] === "plan") return false;
  return true;
}

function buildExtraArgs(body: RunBody, exampleName: string): string[] {
  const extra = [...(body.extraArgs ?? [])];
  const sub = subcommandArgv(body.subcommand).join(" ");
  if ((sub === "emit-ts" || sub === "fill-ts" || sub === "emit-rust" || sub === "fill-rust") && !extra.some((a) => a === "-o" || a === "--out")) {
    const outDir = body.outDir ?? exampleMeta(exampleName).emitOutDir;
    extra.push("-o", resolveRepoPath(outDir));
  }
  if (sub === "fill-ts" && !extra.some((a) => a === "--templates")) {
    extra.push("--templates", resolveRepoPath("examples/slots"));
  }
  if (sub === "context closure" && !extra.some((a) => a === "--root")) {
    extra.push("--root", resolveRepoPath("examples"));
  }
  if (body.ledgerPath && !extra.some((a) => a === "--ledger")) {
    extra.push("--ledger", resolveRepoPath(body.ledgerPath));
  }
  return extra;
}

async function handleApiRun(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let body: RunBody;
  try {
    body = JSON.parse(await readBody(req)) as RunBody;
  } catch {
    sendJson(res, 400, { error: "invalid JSON" });
    return;
  }

  if (!body.islPath) {
    sendJson(res, 400, { error: "islPath required" });
    return;
  }

  const subcommand = body.subcommand ?? "verify";
  const exampleName = body.islPath.replace(/^examples\//, "");

  try {
    const islAbs = resolveRepoPath(body.islPath);
    const bundleRel = body.bundlePath ?? exampleMeta(exampleName).bundlePath;
    const bundleAbs =
      bundleRel && subcommandNeedsBundle(subcommand) ? resolveRepoPath(bundleRel) : undefined;
    const extraArgs = buildExtraArgs(body, exampleName);
    const result = await runCli(subcommand, islAbs, { bundleAbs, extraArgs });
    sendJson(res, 200, result);
  } catch (err) {
    sendJson(res, 400, { error: String(err) });
  }
}

async function serveStatic(urlPath: string, res: ServerResponse): Promise<boolean> {
  const safe = urlPath === "/" ? "/index.html" : urlPath;
  if (safe.includes("..")) {
    res.writeHead(400);
    res.end();
    return true;
  }
  const filePath = resolveRepoPath(`gui${safe}`);
  const staticRoot = guiStaticDir();
  if (!filePath.startsWith(staticRoot)) {
    res.writeHead(403);
    res.end();
    return true;
  }
  try {
    const data = await readFile(filePath);
    res.writeHead(200, { "Content-Type": contentType(filePath) });
    res.end(data);
    return true;
  } catch {
    return false;
  }
}

export async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  const { pathname } = url;

  if (pathname === "/api/examples" && req.method === "GET") {
    await handleApiExamples(res);
    return;
  }

  const exampleMatch = pathname.match(/^\/api\/examples\/([^/]+)$/);
  if (exampleMatch && req.method === "GET") {
    await handleApiExampleFile(decodeURIComponent(exampleMatch[1]!), res);
    return;
  }

  const metaMatch = pathname.match(/^\/api\/example-meta\/([^/]+)$/);
  if (metaMatch && req.method === "GET") {
    await handleApiExampleMeta(decodeURIComponent(metaMatch[1]!), res);
    return;
  }

  if (pathname === "/api/ledger" && req.method === "GET") {
    await handleApiLedger(res);
    return;
  }

  if (pathname === "/api/run" && req.method === "POST") {
    await handleApiRun(req, res);
    return;
  }

  if (req.method === "GET" && await serveStatic(pathname, res)) {
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain" });
  res.end("Not found");
}

export function startServer(): ReturnType<typeof createServer> {
  const server = createServer((req, res) => {
    void handleRequest(req, res).catch((err) => {
      sendJson(res, 500, { error: String(err) });
    });
  });
  server.listen(PORT, HOST, () => {
    const url = `http://${HOST}:${PORT}/`;
    console.log(`CLC playground listening at ${url}`);
  });
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startServer();
}