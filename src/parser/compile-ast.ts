import type { IslDocument } from "../schemas/isl.js";
import type { IslCommand } from "./tokenize.js";

function emptyModule(name: string) {
  return {
    name,
    interfaceName: undefined as string | undefined,
    imports: [] as { ref: string; alias?: string }[],
    exports: [] as string[],
    nodes: [] as { id: string; kind: "start" | "step" | "choice" | "merge" | "end" | "fallback" }[],
    edges: [] as { from: string; to: string; when?: string }[],
    steps: [] as { id: string; effect: string; ref: string }[],
    pre: {} as Record<string, string>,
    post: {} as Record<string, string>,
    slots: [] as {
      id: string;
      typeSig: string;
      fill?: string;
      allowImports?: string[];
    }[],
  };
}

export function commandsToDocument(commands: IslCommand[]): IslDocument {
  const doc: IslDocument = {
    goals: [],
    invariants: [],
    fallbacks: [],
    capabilities: [],
    deny: [],
    shields: [],
    modules: [],
    contextNeeds: [],
    assertCtx: [],
    verify: true,
    moduleImports: [],
    interfaceBinds: [],
  };

  let current = null as ReturnType<typeof emptyModule> | null;
  const slotFills = new Map<string, string>();

  for (const cmd of commands) {
    switch (cmd.command) {
      case "MANIFEST":
        doc.manifest = { id: cmd.args[0], version: cmd.args[1] };
        break;
      case "REQUIRE":
        doc.requireBundle = cmd.args[0];
        break;
      case "TARGET":
        doc.target = { lang: cmd.args[0], backend: cmd.args[1] };
        break;
      case "VERIFY":
        doc.verify = cmd.args[0]?.toLowerCase() !== "off";
        break;
      case "GOAL":
        doc.goals.push({ id: cmd.args[0], predicate: cmd.args[1] });
        break;
      case "INVARIANT":
        doc.invariants.push({ id: cmd.args[0], predicate: cmd.args[1] });
        break;
      case "FALLBACK":
        doc.fallbacks.push({ id: cmd.args[0], action: cmd.args[1] });
        break;
      case "CAPABILITY":
        doc.capabilities.push(...cmd.args);
        break;
      case "DENY":
        doc.deny.push(...cmd.args);
        break;
      case "SHIELD":
        doc.shields.push(cmd.args[0]);
        break;
      case "MODULE":
        current = emptyModule(cmd.args[0]);
        doc.modules.push(current);
        break;
      case "END":
        current = null;
        break;
      case "INTERFACE":
        if (!current) throw new Error(`INTERFACE at line ${cmd.line} outside MODULE`);
        current.interfaceName = cmd.args[0];
        break;
      case "IMPORT": {
        if (!current) throw new Error(`IMPORT at line ${cmd.line} outside MODULE`);
        const ref = cmd.args[0];
        const asIdx = cmd.args.indexOf("as");
        const alias = asIdx >= 0 ? cmd.args[asIdx + 1] : undefined;
        const moduleSeal = cmd.args.find((a) => a.startsWith("seal@"));
        current.imports.push({ ref, alias, ...(moduleSeal ? { moduleSeal } : {}) });
        break;
      }
      case "IMPORT_MODULE": {
        const path = cmd.args[0];
        const sealArg = cmd.args.find((a) => a.startsWith("seal@"));
        if (!path || !sealArg) {
          throw new Error(`IMPORT_MODULE at line ${cmd.line} requires path and seal@hash`);
        }
        let alias: string | undefined;
        let expectedInterface: string | undefined;
        const asIdx = cmd.args.indexOf("as");
        if (asIdx >= 0 && cmd.args[asIdx + 1]) alias = cmd.args[asIdx + 1];
        const ifaceIdx = cmd.args.indexOf("interface");
        if (ifaceIdx >= 0 && cmd.args[ifaceIdx + 1]) {
          expectedInterface = cmd.args[ifaceIdx + 1];
        }
        doc.moduleImports.push({ path, seal: sealArg, alias, expectedInterface });
        break;
      }
      case "INTERFACE_BIND": {
        const importAlias = cmd.args[0];
        const interfaceName = cmd.args[1];
        const effects: string[] = [];
        const exports: string[] = [];
        const effectsIdx = cmd.args.indexOf("effects");
        const exportsIdx = cmd.args.indexOf("exports");
        if (effectsIdx >= 0) {
          const end = exportsIdx >= 0 ? exportsIdx : cmd.args.length;
          effects.push(...cmd.args.slice(effectsIdx + 1, end));
        }
        if (exportsIdx >= 0) {
          exports.push(...cmd.args.slice(exportsIdx + 1));
        }
        doc.interfaceBinds.push({ importAlias, interfaceName, effects, exports });
        break;
      }
      case "EXPORT":
        if (!current) throw new Error(`EXPORT at line ${cmd.line} outside MODULE`);
        current.exports.push(...cmd.args);
        break;
      case "NODE": {
        if (!current) throw new Error(`NODE at line ${cmd.line} outside MODULE`);
        const kind = cmd.args[1] as (typeof current.nodes)[0]["kind"];
        current.nodes.push({ id: cmd.args[0], kind });
        break;
      }
      case "EDGE": {
        if (!current) throw new Error(`EDGE at line ${cmd.line} outside MODULE`);
        const whenIdx = cmd.args.indexOf("when");
        const edge: { from: string; to: string; when?: string } = {
          from: cmd.args[0],
          to: cmd.args[1],
        };
        if (whenIdx >= 0 && cmd.args[whenIdx + 1]) {
          edge.when = cmd.args[whenIdx + 1];
        }
        current.edges.push(edge);
        break;
      }
      case "STEP":
        if (!current) throw new Error(`STEP at line ${cmd.line} outside MODULE`);
        current.steps.push({
          id: cmd.args[0],
          effect: cmd.args[1],
          ref: cmd.args[2],
        });
        break;
      case "PRE":
        if (!current) throw new Error(`PRE at line ${cmd.line} outside MODULE`);
        current.pre[cmd.args[0]] = cmd.args[1];
        break;
      case "POST":
        if (!current) throw new Error(`POST at line ${cmd.line} outside MODULE`);
        current.post[cmd.args[0]] = cmd.args[1];
        break;
      case "SLOT":
        if (!current) throw new Error(`SLOT at line ${cmd.line} outside MODULE`);
        current.slots.push({ id: cmd.args[0], typeSig: cmd.args[1] });
        break;
      case "FILL":
        slotFills.set(cmd.args[0], cmd.args[1]);
        break;
      case "ALLOW_IMPORT": {
        const slotId = cmd.args[0];
        const refs = cmd.args.slice(1);
        if (!current) break;
        const slot = current.slots.find((s) => s.id === slotId);
        if (slot) slot.allowImports = refs;
        break;
      }
      case "CONTEXT":
        if (cmd.args[0] === "freeze") break;
        if (cmd.args[0] === "need") {
          doc.contextNeeds.push({ refs: cmd.args.slice(1) });
        }
        break;
      case "ASSERT_CTX":
        doc.assertCtx.push(cmd.args[0]);
        break;
      case "EMIT":
        doc.emit = cmd.args[0] as "vcir" | "skeleton" | "sbp";
        break;
      case "SEAL":
        doc.seal = true;
        break;
      default:
        break;
    }
  }

  for (const mod of doc.modules) {
    for (const slot of mod.slots) {
      const fill = slotFills.get(slot.id);
      if (fill) slot.fill = fill;
    }
  }

  return doc;
}