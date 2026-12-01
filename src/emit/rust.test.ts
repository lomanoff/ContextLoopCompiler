import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { islToVcir } from "../compile/isl-to-vcir.js";
import { parseAndValidateIsl } from "../parser/index.js";
import { emitRustSkeleton } from "./rust.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");

function vcirFromHello() {
  const isl = readFileSync(join(repoRoot, "examples/hello-module.isl"), "utf8");
  const { document, errors } = parseAndValidateIsl(isl);
  assert.equal(errors.length, 0);
  return islToVcir(document);
}

test("emitRustSkeleton produces crate layout and module skeleton", () => {
  const files = emitRustSkeleton(vcirFromHello());
  const paths = files.map((f) => f.path).sort();
  assert.deepEqual(paths, ["Cargo.toml", "src/hello/mod.rs", "src/lib.rs"]);

  const modRs = files.find((f) => f.path === "src/hello/mod.rs")!.content;
  assert.match(modRs, /pub trait Greeter/);
  assert.match(modRs, /fn greet_impl/);
  assert.match(modRs, /pub fn run_hello\(\)/);
  assert.match(modRs, /@clc-slot greetImpl/);
  assert.match(modRs, /unimplemented!\("CLC slot not filled: greetImpl"\)/);
  assert.match(modRs, /NODE start \(start\)/);
  assert.match(modRs, /EDGE start -> greet/);

  const cargo = files.find((f) => f.path === "Cargo.toml")!.content;
  assert.match(cargo, /name = "hello-clc"/);
  assert.match(cargo, /edition = "2021"/);

  const lib = files.find((f) => f.path === "src/lib.rs")!.content;
  assert.match(lib, /pub mod hello;/);
});

test("emitRustSkeleton is deterministic for same VCIR", () => {
  const vcir = vcirFromHello();
  const a = emitRustSkeleton(vcir).map((f) => f.content).join("\n---\n");
  const b = emitRustSkeleton(vcir).map((f) => f.content).join("\n---\n");
  assert.equal(a, b);
});