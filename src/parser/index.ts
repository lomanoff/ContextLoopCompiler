import { validateIslDocument } from "../schemas/isl.js";
import { commandsToDocument } from "./compile-ast.js";
import {
  parseIslSource,
  validateCommandSyntax,
  type IslCommand,
} from "./tokenize.js";

export interface ParseResult {
  commands: IslCommand[];
  document: ReturnType<typeof validateIslDocument>;
  errors: string[];
}

export function parseAndValidateIsl(source: string): ParseResult {
  const commands = parseIslSource(source);
  const errors = validateCommandSyntax(commands);
  if (errors.length > 0) {
    return {
      commands,
      document: commandsToDocument(commands),
      errors,
    };
  }
  const rawDoc = commandsToDocument(commands);
  try {
    const document = validateIslDocument(rawDoc);
    return { commands, document, errors: [] };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { commands, document: rawDoc, errors: [msg] };
  }
}

export { parseIslSource, validateCommandSyntax } from "./tokenize.js";