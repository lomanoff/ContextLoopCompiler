import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { islToVcir } from "../compile/isl-to-vcir.js";
import { emitRustSkeleton } from "../emit/rust.js";
import { parseAndValidateIsl } from "../parser/index.js";
import {
  fillRustModules,
  fillRustSlotStubsInSource,
  resolveRustSlotBody,
} from "./rust.js";
import { isCargoAvailable, runCargoOracle } from "./cargo-oracle.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");

function helloVcir() {
  const isl = readFileSync(join(repoRoot, "examples/hello-module.isl"), "utf8");
  const { document, errors } = parseAndValidateIsl(isl);
  assert.equal(errors.length, 0);
  return islToVcir(document);
}

test("resolveRustSlotBody uses shared TS greet template", () => {
  const templateDir = join(repoRoot, "examples/slots");
  const body = resolveRustSlotBody(
    { id: "greetImpl", typeSig: "(name: string) => void", fillStrategy: "llm" },
    templateDir,
  );
  assert.equal(body.source, "template");
  assert.match(body.body, /println!\("Hello, \{\}",/);
});

test("fillRustSlotStubsInSource replaces unimplemented stubs", () => {
  const files = emitRustSkeleton(helloVcir());
  const modRs = files.find((f) => f.path === "src/hello/mod.rs")!.content;
  const slots = helloVcir().modules[0].slots;
  const { content, filled } = fillRustSlotStubsInSource(
    modRs,
    slots,
    join(repoRoot, "examples/slots"),
  );
  assert.equal(filled.length, 1);
  assert.doesNotMatch(content, /unimplemented!\("CLC slot not filled: greetImpl"\)/);
  assert.match(content, /SLOT greetImpl — filled \(template\)/);
  assert.match(content, /println!\("Hello, \{\}", _name\)/);
});

test("fillRustModules writes filled crate", () => {
  const dir = mkdtempSync(join(tmpdir(), "clc-fill-rust-"));
  try {
    for (const f of emitRustSkeleton(helloVcir())) {
      const full = join(dir, f.path);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, f.content, "utf8");
    }
    const result = fillRustModules(helloVcir(), dir, {
      templateDir: join(repoRoot, "examples/slots"),
    });
    assert.equal(result.paths.length, 1);
    assert.match(
      readFileSync(result.paths[0], "utf8"),
      /println!\("Hello, \{\}", _name\)/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("runCargoOracle after fill", { skip: !isCargoAvailable() }, () => {
  const dir = mkdtempSync(join(tmpdir(), "clc-cargo-"));
  try {
    for (const f of emitRustSkeleton(helloVcir())) {
      const full = join(dir, f.path);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, f.content, "utf8");
    }
    fillRustModules(helloVcir(), dir, {
      templateDir: join(repoRoot, "examples/slots"),
    });
    const cargo = runCargoOracle(dir);
    assert.equal(cargo.skipped, false);
    assert.equal(cargo.ok, true, cargo.stderr || cargo.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});