import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Vcir } from "../schemas/vcir.js";
import { buildSbpSeal, combineSeal } from "./build.js";

const sampleVcir: Vcir = {
  schemaVersion: "vcir/0.1",
  capabilities: ["pure"],
  deny: [],
  goals: [],
  invariants: [],
  modules: [],
};

describe("buildSbpSeal", () => {
  it("produces stable vcir and combined seal", () => {
    const isl = "MANIFEST x 0.0.1\n";
    const a = buildSbpSeal("examples/a.isl", isl, sampleVcir, {
      version: "bundle/0.1",
      hash: "sha256:fixture-hello",
      symbols: {},
    });
    const b = buildSbpSeal("examples/a.isl", isl, sampleVcir, {
      version: "bundle/0.1",
      hash: "sha256:fixture-hello",
      symbols: {},
    });
    assert.equal(a.vcirHash, b.vcirHash);
    assert.equal(a.seal, b.seal);
    assert.equal(a.bundleHash, "sha256:fixture-hello");
    assert.match(a.islPathHash, /^sha256:[a-f0-9]{64}$/);
    assert.equal(a.verifierVersion, "verifier/0.1");
  });

  it("combines seal from ordered parts", () => {
    const isl = "MANIFEST x 0.0.1\n";
    const built = buildSbpSeal("x.isl", isl, sampleVcir, {
      version: "bundle/0.1",
      hash: "sha256:aa",
      symbols: {},
    });
    const expected = combineSeal({
      bundleHash: built.bundleHash,
      islPathHash: built.islPathHash,
      vcirHash: built.vcirHash,
      verifierVersion: built.verifierVersion,
    });
    assert.equal(built.seal, expected);
  });
});