import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { governStep, shieldPermitsEffect } from "./govern.js";
import { isDangerousEffect, resetDangerousEffects, setDangerousEffects } from "./policy.js";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseAndValidateIsl } from "../parser/index.js";
import { islToVcir } from "../compile/isl-to-vcir.js";
import { verifyVcir } from "../verify/verifier.js";
import { checkVcirGovernor } from "./check.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");

describe("governor policy", () => {
  it("marks configured dangerous effects", () => {
    assert.equal(isDangerousEffect("net"), true);
    assert.equal(isDangerousEffect("net:prod"), true);
    assert.equal(isDangerousEffect("pure"), false);
    assert.equal(isDangerousEffect("io:read"), false);
  });

  it("allows custom dangerous set", () => {
    setDangerousEffects(["custom"]);
    assert.equal(isDangerousEffect("custom:action"), true);
    resetDangerousEffects();
  });
});

describe("governStep", () => {
  it("allows non-dangerous effects without capability", () => {
    const d = governStep("pure", [], { deny: [], shields: [] });
    assert.equal(d.allowed, true);
  });

  it("denies dangerous effect missing from CAPABILITY", () => {
    const d = governStep("io:write", ["pure"], {
      deny: [],
      shields: [],
      stepId: "leak",
    });
    assert.equal(d.allowed, false);
    if (!d.allowed) assert.equal(d.code, "governor.capability");
  });

  it("denies dangerous effect on DENY list", () => {
    const d = governStep("net", ["net", "pure"], {
      deny: ["net"],
      shields: [],
      stepId: "ping",
    });
    assert.equal(d.allowed, false);
    if (!d.allowed) assert.equal(d.code, "governor.deny");
  });

  it("SHIELD allow-net overrides DENY when capability present", () => {
    assert.equal(shieldPermitsEffect("allow-net", "net"), true);
    const d = governStep("net", ["net", "pure"], {
      deny: ["net"],
      shields: ["allow-net"],
      stepId: "ping",
    });
    assert.equal(d.allowed, true);
  });
});

describe("examples", () => {
  it("governor-demo passes verify and governor check", () => {
    const src = readFileSync(join(root, "examples/governor-demo.isl"), "utf8");
    const { document, errors } = parseAndValidateIsl(src);
    assert.equal(errors.length, 0);
    const vcir = islToVcir(document);
    const verify = verifyVcir(vcir, document);
    assert.equal(verify.ok, true, verify.issues.map((i) => i.message).join("; "));
    const gov = checkVcirGovernor(vcir, { shields: document.shields });
    assert.equal(gov.ok, true);
  });

  it("governor-blocked fails governor and verify", () => {
    const src = readFileSync(join(root, "examples/governor-blocked.isl"), "utf8");
    const { document, errors } = parseAndValidateIsl(src);
    assert.equal(errors.length, 0);
    const vcir = islToVcir(document);
    const gov = checkVcirGovernor(vcir, { shields: document.shields });
    assert.equal(gov.ok, false);
    const verify = verifyVcir(vcir, document);
    assert.equal(verify.ok, false);
    assert.ok(verify.issues.some((i) => i.code === "governor.capability"));
  });
});