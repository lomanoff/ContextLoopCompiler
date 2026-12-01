export type IslToken =
  | { kind: "word"; value: string; line: number }
  | { kind: "string"; value: string; line: number };

/** Split one ISL line into arguments (words and quoted strings). */
export function tokenizeLine(line: string, lineNumber: number): IslToken[] {
  const tokens: IslToken[] = [];
  let i = 0;
  const s = line.trim();
  while (i < s.length) {
    while (i < s.length && s[i] === " ") i++;
    if (i >= s.length) break;
    if (s[i] === '"') {
      i++;
      let buf = "";
      while (i < s.length && s[i] !== '"') {
        if (s[i] === "\\" && i + 1 < s.length) {
          buf += s[i + 1];
          i += 2;
        } else {
          buf += s[i];
          i++;
        }
      }
      if (i >= s.length || s[i] !== '"') {
        throw new SyntaxError(`Unterminated string at line ${lineNumber}`);
      }
      i++;
      tokens.push({ kind: "string", value: buf, line: lineNumber });
    } else {
      let buf = "";
      while (i < s.length && s[i] !== " " && s[i] !== '"') {
        buf += s[i];
        i++;
      }
      tokens.push({ kind: "word", value: buf, line: lineNumber });
    }
  }
  return tokens;
}

export interface IslCommand {
  command: string;
  args: string[];
  line: number;
}

/** Strip `#` comments; `#` inside double-quoted strings is preserved (e.g. `file:path#Symbol`). */
function stripLineComment(raw: string): string {
  let inString = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '"') {
      inString = !inString;
    } else if (ch === "#" && !inString) {
      const prev = i > 0 ? raw[i - 1]! : " ";
      if (i === 0 || /\s/.test(prev)) {
        return raw.slice(0, i);
      }
    }
  }
  return raw;
}

export function parseIslSource(source: string): IslCommand[] {
  const lines = source.split(/\r?\n/);
  const commands: IslCommand[] = [];
  for (let ln = 0; ln < lines.length; ln++) {
    const raw = lines[ln];
    const line = stripLineComment(raw);
    const trimmed = line.trim();
    if (!trimmed) continue;
    const tokens = tokenizeLine(trimmed, ln + 1);
    if (tokens.length === 0) continue;
    const command = tokens[0].kind === "word" ? tokens[0].value : "";
    if (!command) {
      throw new SyntaxError(`Expected command at line ${ln + 1}`);
    }
    const args = tokens.slice(1).map((t) => t.value);
    commands.push({ command: command.toUpperCase(), args, line: ln + 1 });
  }
  return commands;
}

const KNOWN_COMMANDS = new Set([
  "MANIFEST",
  "REQUIRE",
  "TARGET",
  "VERIFY",
  "GOAL",
  "INVARIANT",
  "FALLBACK",
  "CAPABILITY",
  "DENY",
  "SHIELD",
  "MODULE",
  "END",
  "INTERFACE",
  "IMPORT",
  "IMPORT_MODULE",
  "INTERFACE_BIND",
  "EXPORT",
  "NODE",
  "EDGE",
  "STEP",
  "PRE",
  "POST",
  "SLOT",
  "FILL",
  "ALLOW_IMPORT",
  "CONTEXT",
  "ASSERT_CTX",
  "EMIT",
  "SEAL",
]);

export function validateCommandSyntax(commands: IslCommand[]): string[] {
  const errors: string[] = [];
  let moduleOpen = false;
  for (const cmd of commands) {
    if (!KNOWN_COMMANDS.has(cmd.command)) {
      errors.push(`line ${cmd.line}: unknown command ${cmd.command}`);
      continue;
    }
    if (cmd.command === "MODULE") {
      if (moduleOpen) {
        errors.push(`line ${cmd.line}: MODULE without closing prior module (use END)`);
      }
      if (cmd.args.length !== 1) {
        errors.push(`line ${cmd.line}: MODULE requires exactly one name argument`);
      }
      moduleOpen = true;
    }
    if (cmd.command === "END") {
      if (!moduleOpen) errors.push(`line ${cmd.line}: END without open MODULE`);
      moduleOpen = false;
    }
    if (cmd.command === "MANIFEST" && cmd.args.length !== 2) {
      errors.push(`line ${cmd.line}: MANIFEST requires id and version`);
    }
    if (cmd.command === "NODE" && cmd.args.length !== 2) {
      errors.push(`line ${cmd.line}: NODE requires id and kind`);
    }
    if (cmd.command === "EDGE" && (cmd.args.length < 2 || cmd.args.length > 4)) {
      errors.push(`line ${cmd.line}: EDGE requires from to [when pred]`);
    }
    if (cmd.command === "STEP" && cmd.args.length !== 3) {
      errors.push(`line ${cmd.line}: STEP requires id effect ref`);
    }
    if (cmd.command === "SLOT" && cmd.args.length !== 2) {
      errors.push(`line ${cmd.line}: SLOT requires id and type signature`);
    }
    if (cmd.command === "IMPORT_MODULE") {
      const hasSeal = cmd.args.some((a) => a.startsWith("seal@"));
      if (cmd.args.length < 2 || !hasSeal) {
        errors.push(`line ${cmd.line}: IMPORT_MODULE requires path and seal@hash`);
      }
    }
    if (cmd.command === "INTERFACE_BIND" && cmd.args.length < 2) {
      errors.push(`line ${cmd.line}: INTERFACE_BIND requires importAlias and interfaceName`);
    }
  }
  if (moduleOpen) {
    errors.push("unclosed MODULE (missing END)");
  }
  return errors;
}