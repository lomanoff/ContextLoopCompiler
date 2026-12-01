import type { IslDocument } from "../schemas/isl.js";
import type { Vcir } from "../schemas/vcir.js";
import { validateVcir } from "../schemas/vcir.js";

export function islToVcir(doc: IslDocument): Vcir {
  const modules = doc.modules.map((m) => {
    const stepById = new Map(m.steps.map((s) => [s.id, s]));
    const edges = m.edges.map((e) => {
      const stepFrom = stepById.get(e.from);
      const stepTo = stepById.get(e.to);
      const effect = stepFrom?.effect ?? stepTo?.effect;
      return {
        from: e.from,
        to: e.to,
        when: e.when,
        effect,
      };
    });

    return {
      name: m.name,
      interfaceName: m.interfaceName,
      imports: m.imports.map((i) => ({
        ref: i.ref,
        alias: i.alias,
        moduleSeal: i.moduleSeal,
      })),
      exports: m.exports,
      cfg: {
        nodes: m.nodes,
        edges,
      },
      steps: m.steps,
      pre: Object.keys(m.pre ?? {}).length ? m.pre : undefined,
      post: Object.keys(m.post ?? {}).length ? m.post : undefined,
      slots: m.slots.map((s) => ({
        id: s.id,
        typeSig: s.typeSig,
        fillStrategy: s.fill,
        allowImports: s.allowImports,
      })),
    };
  });

  const vcir: Vcir = {
    schemaVersion: "vcir/0.1",
    manifest: doc.manifest,
    target: doc.target,
    capabilities: doc.capabilities,
    deny: doc.deny,
    goals: doc.goals,
    invariants: doc.invariants,
    modules,
  };

  return validateVcir(vcir);
}