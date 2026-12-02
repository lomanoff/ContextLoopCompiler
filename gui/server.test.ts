import assert from "node:assert/strict";
import { describe, it, before, after } from "node:test";
import type { AddressInfo } from "node:net";
import { get, createServer, type Server } from "node:http";
import { existsSync } from "node:fs";
import { handleRequest } from "./server.js";
import { cliPath } from "./repo-paths.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";

function httpGet(url: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    get(url, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () =>
        resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") })
      );
    }).on("error", reject);
  });
}

function mockReq(method: string, url: string, body?: string): IncomingMessage {
  const req = new Readable({ read() {} }) as IncomingMessage;
  req.method = method;
  req.url = url;
  req.headers = { host: "127.0.0.1" };
  if (body) {
    queueMicrotask(() => {
      req.push(body);
      req.push(null);
    });
  }
  return req;
}

function mockRes(): { res: ServerResponse; out: Promise<{ status: number; body: string }> } {
  let status = 0;
  const chunks: Buffer[] = [];
  let resolveOut!: (value: { status: number; body: string }) => void;
  const out = new Promise<{ status: number; body: string }>((resolve) => {
    resolveOut = resolve;
  });
  const res = {
    writeHead(s: number) {
      status = s;
    },
    end(chunk?: string | Buffer) {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      resolveOut({ status, body: Buffer.concat(chunks).toString("utf8") });
    },
  } as unknown as ServerResponse;
  return { res, out };
}

describe("gui server", () => {
  before(() => {
    assert.ok(existsSync(cliPath()), "run npm run build before gui tests");
  });

  it("GET /api/examples lists *.isl files", async () => {
    const { res, out } = mockRes();
    await handleRequest(mockReq("GET", "/api/examples"), res);
    const { status, body } = await out;
    assert.equal(status, 200);
    const items = JSON.parse(body) as { name: string }[];
    assert.ok(items.some((e) => e.name === "hello-module.isl"));
  });

  it("POST /api/run verify hello-module succeeds", async () => {
    const payload = JSON.stringify({
      subcommand: "verify",
      islPath: "examples/hello-module.isl",
      bundlePath: "examples/bundle.json",
    });
    const { res, out } = mockRes();
    await handleRequest(mockReq("POST", "/api/run", payload), res);
    const { status, body } = await out;
    assert.equal(status, 200);
    const data = JSON.parse(body) as { exitCode: number; stderr: string };
    assert.equal(data.exitCode, 0, data.stderr || body);
  });
});

describe("gui server smoke", () => {
  let port = 0;
  let server: Server;

  before(async () => {
    assert.ok(existsSync(cliPath()));
    const mod = await import("./server.js");
    const { createServer: createHttpServer } = await import("node:http");
    server = createHttpServer((req, res) => {
      void mod.handleRequest(req, res);
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    port = (server.address() as AddressInfo).port;
  });

  after(() => {
    server.close();
  });

  it("serves index.html", async () => {
    const { status, body } = await httpGet(`http://127.0.0.1:${port}/`);
    assert.equal(status, 200);
    assert.match(body, /CLC Playground/);
  });
});