import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { parseAndValidateIsl } from "../parser/index.js";
import { islToVcir } from "../compile/isl-to-vcir.js";
import { parseBundle } from "../schemas/bundle.js";
import {
  evalPredicate,
  parsePredicate,
  buildGoalEvalContext,
  checkGoalAndInvariantPredicates,
} from "./predicate.js";
import { verifyVcir } from "./verifier.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

describe("parsePredicate", () => {
  it("parses goal and invariant forms", () => {
    assert.ok(parsePredicate('state == Done').ast);
    assert.ok(parsePredicate("!has(uncommitted_net)").ast);
    assert.ok(parsePredicate("reachable").ast);
    assert.ok(parsePredicate("step:refund").ast);
    assert.ok(parsePredicate("!effect:net").ast);
    assert.ok(parsePredicate('effect(cancel) == "io:write"').ast);
    assert.ok(parsePredicate('effect:refund == false').ast);
  });

  it("rejects empty and trailing junk", () => {
    assert.equal(parsePredicate("").error, "empty predicate");
    assert.ok(parsePredicate("state == Done extra").error);
  });
});

describe("verifyVcir predicates", () => {
  it("hello-module goals and invariants pass with bundle", () => {
    const src = readFileSync(join(root, "examples/hello-module.isl"), "utf8");
    const bundle = parseBundle(JSON.parse(readFileSync(join(root, "examples/bundle.json"), "utf8")));
    const { document, errors } = parseAndValidateIsl(src);
    assert.equal(errors.length, 0);
    const vcir = islToVcir(document);
    const result = verifyVcir(vcir, document, bundle);
    assert.equal(result.ok, true, result.issues.map((i) => `${i.code}: ${i.message}`).join("; "));
  });

  it("fails INVARIANT when forbidden effect is reachable", () => {
    const isl = `
MANIFEST t 0.0.1
CAPABILITY pure net
GOAL g "reachable"
INVARIANT safe "!effect:net"
MODULE m
NODE start start
NODE leak step
NODE end end
EDGE start leak
EDGE leak end
STEP leak net slot:x
SLOT x "() => void"
END
VERIFY on
`;
    const { document, errors } = parseAndValidateIsl(isl);
    assert.equal(errors.length, 0);
    const vcir = islToVcir(document);
    const result = verifyVcir(vcir, document);
    assert.equal(result.ok, false);
    const inv = result.issues.find((i) => i.code === "pred.invariant");
    assert.ok(inv);
    assert.match(inv!.hint ?? "", /leak/);
  });

  it("fails GOAL when state cannot reach Done", () => {
    const isl = `
MANIFEST t 0.0.1
CAPABILITY pure
GOAL main "state == Done"
MODULE m
NODE start start
NODE stuck step
NODE start2 start
EDGE start stuck
STEP stuck pure slot:x
SLOT x "() => void"
END
VERIFY on
`;
    const { document, errors } = parseAndValidateIsl(isl);
    assert.equal(errors.length, 0);
    const vcir = islToVcir(document);
    const result = verifyVcir(vcir, document);
    assert.equal(result.ok, false);
    assert.ok(result.issues.some((i) => i.code === "pred.goal" || i.code === "cfg.start"));
  });

  it("order-cancel example predicates pass", () => {
    const src = readFileSync(join(root, "examples/order-cancel.isl"), "utf8");
    const bundle = parseBundle(
      JSON.parse(readFileSync(join(root, "examples/bundle-order.json"), "utf8")),
    );
    const { document, errors } = parseAndValidateIsl(src);
    assert.equal(errors.length, 0);
    const vcir = islToVcir(document);
    const issues = checkGoalAndInvariantPredicates(vcir, document.goals, document.invariants, bundle);
    assert.equal(issues.length, 0);
  });
});

describe("evalPredicate", () => {
  it("evaluates comparisons on literals", () => {
    const isl = `
MANIFEST t 0.0.1
CAPABILITY pure
MODULE m
NODE start start
NODE end end
EDGE start end
END
`;
    const { document } = parseAndValidateIsl(isl);
    const vcir = islToVcir(document);
    const ctx = buildGoalEvalContext(vcir);
    const ast = parsePredicate("1 == 1").ast!;
    assert.equal(evalPredicate(ast, ctx).ok, true);
  });
});