import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseIslSource } from "./tokenize.js";

describe("parseIslSource comments", () => {
  it("preserves # in file: refs on CONTEXT need", () => {
    const cmds = parseIslSource('CONTEXT need file:types/a.ts#Foo bundle:x\n');
    assert.equal(cmds.length, 1);
    assert.deepEqual(cmds[0]!.args, ["need", "file:types/a.ts#Foo", "bundle:x"]);
  });

  it("still strips trailing comments", () => {
    const cmds = parseIslSource("VERIFY on # off switch\n");
    assert.deepEqual(cmds[0]!.args, ["on"]);
  });
});