import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bundlePathForExample, exampleMeta } from "./example-meta.js";

describe("example-meta", () => {
  it("maps hello and order bundles", () => {
    assert.equal(bundlePathForExample("hello-module.isl"), "examples/bundle.json");
    assert.equal(bundlePathForExample("order-cancel.isl"), "examples/bundle-order.json");
  });

  it("flags ledger and closure support", () => {
    const hello = exampleMeta("hello-module.isl");
    assert.equal(hello.supportsLedger, true);
    assert.equal(hello.supportsClosure, false);
    const closure = exampleMeta("context-closure.isl");
    assert.equal(closure.supportsClosure, true);
    assert.equal(closure.bundlePath, "examples/closure-bundle.json");
  });
});