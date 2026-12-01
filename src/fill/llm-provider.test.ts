import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, beforeEach, afterEach } from "node:test";
import {
  createLlmSlotFiller,
  defaultLlmProviderFromEnv,
  DryRunLlmSlotFiller,
  OpenAiLlmSlotFiller,
  parseLlmProviderId,
} from "./llm-provider.js";

const sampleSlot = {
  id: "greetImpl",
  typeSig: "(name: string) => void",
  fillStrategy: "llm",
} as const;

describe("llm-provider", () => {
  describe("parseLlmProviderId", () => {
    it("accepts dry-run and openai", () => {
      assert.equal(parseLlmProviderId("dry-run"), "dry-run");
      assert.equal(parseLlmProviderId("OPENAI"), "openai");
    });

    it("rejects unknown values", () => {
      assert.throws(() => parseLlmProviderId("anthropic"), /invalid/);
    });
  });

  describe("defaultLlmProviderFromEnv", () => {
    const prev = process.env.CLC_LLM_PROVIDER;

    afterEach(() => {
      if (prev === undefined) delete process.env.CLC_LLM_PROVIDER;
      else process.env.CLC_LLM_PROVIDER = prev;
    });

    it("defaults to dry-run when unset", () => {
      delete process.env.CLC_LLM_PROVIDER;
      assert.equal(defaultLlmProviderFromEnv(), "dry-run");
    });

    it("reads CLC_LLM_PROVIDER", () => {
      process.env.CLC_LLM_PROVIDER = "openai";
      assert.equal(defaultLlmProviderFromEnv(), "openai");
    });
  });

  describe("DryRunLlmSlotFiller", () => {
    let templateDir: string;

    beforeEach(() => {
      templateDir = mkdtempSync(join(tmpdir(), "clc-llm-"));
    });

    it("uses template file when present", () => {
      writeFileSync(
        join(templateDir, "greetImpl.template"),
        '(name: string) => { console.log("tmpl", name); }',
      );
      const filler = new DryRunLlmSlotFiller();
      const result = filler.fillSlot(sampleSlot, { templateDir });
      assert.equal(result.source, "template");
      assert.match(result.body, /console\.log\("tmpl"/);
    });

    it("falls back to deterministic placeholder without template", () => {
      const filler = new DryRunLlmSlotFiller();
      const result = filler.fillSlot(sampleSlot, { templateDir });
      assert.equal(result.source, "placeholder");
      assert.match(result.body, /clc-placeholder greetImpl/);
    });

    it("createLlmSlotFiller dry-run matches DryRunLlmSlotFiller", () => {
      const filler = createLlmSlotFiller("dry-run");
      assert.equal(filler.id, "dry-run");
      const result = filler.fillSlot(sampleSlot, { templateDir });
      assert.equal(result.source, "placeholder");
    });
  });

  describe("OpenAiLlmSlotFiller", () => {
    const prevKey = process.env.OPENAI_API_KEY;

    afterEach(() => {
      if (prevKey === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = prevKey;
    });

    it("throws instructive error when OPENAI_API_KEY is missing", () => {
      delete process.env.OPENAI_API_KEY;
      const filler = new OpenAiLlmSlotFiller();
      assert.throws(
        () => filler.fillSlot(sampleSlot, { templateDir: "." }),
        /OPENAI_API_KEY/,
      );
      assert.throws(
        () => filler.fillSlot(sampleSlot, { templateDir: "." }),
        /dry-run/,
      );
    });

    it("throws not-wired when key is present (no network)", () => {
      process.env.OPENAI_API_KEY = "test-key-not-used";
      const filler = new OpenAiLlmSlotFiller();
      assert.throws(
        () => filler.fillSlot(sampleSlot, { templateDir: "." }),
        /not wired yet/,
      );
    });
  });
});