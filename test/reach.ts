import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import ts from "typescript";

/**
 * Which backend commands the app can really reach. Importing a shared file
 * proves nothing, so this follows declarations: from everything in src/, into
 * only those functions of the shared code that something on the way uses.
 */
const root = resolve(import.meta.dirname, "..");
const core = join(root, "vendor/comail/src");
/** The palette's list is data: its entries count on their own, not as calls the app makes. */
const STOP = [join(core, "keyboard/commands.tsx"), join(core, "ipc/mock.ts")];

interface Part { names: Set<string>; calls: Set<string> }
interface Module { parts: Map<string, Part>; imports: Map<string, { file: string; name: string }>; stars: string[]; loose: Part }

function locate(from: string, spec: string): string | null {
  const base = spec.startsWith("@core/") ? join(core, spec.slice(6))
    : spec.startsWith("@kit/") ? join(core, "components/kit", spec.slice(5))
    : spec.startsWith(".") ? resolve(dirname(from), spec) : null;
  if (!base) return null;
  return [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]
    .find((f) => /\.tsx?$/.test(f) && existsSync(f) && statSync(f).isFile()) ?? null;
}

const modules = new Map<string, Module>();
function load(file: string): Module {
  const known = modules.get(file);
  if (known) return known;
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const mod: Module = { parts: new Map(), imports: new Map(), stars: [], loose: { names: new Set(), calls: new Set() } };
  modules.set(file, mod);
  const scan = (node: ts.Node, into: Part) => {
    if (ts.isTypeNode(node)) return;
    if (ts.isIdentifier(node)) into.names.add(node.text);
    if (ts.isCallExpression(node)) {
      const name = ts.isIdentifier(node.expression) ? node.expression.text : "";
      const first = node.arguments[0];
      if (/^(call|invoke)$/.test(name) && first) {
        const strings = (n: ts.Node) => {
          if (ts.isStringLiteralLike(n)) into.calls.add(n.text);
          else ts.forEachChild(n, strings);
        };
        strings(first);
      }
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword && first && ts.isStringLiteralLike(first)) {
        const target = locate(file, first.text);
        if (target) {
          const key = `import:${first.text}`;
          mod.imports.set(key, { file: target, name: "*" });
          into.names.add(key);
        }
      }
    }
    ts.forEachChild(node, (child) => scan(child, into));
  };
  for (const s of source.statements) {
    if (ts.isImportDeclaration(s) || (ts.isExportDeclaration(s) && s.moduleSpecifier)) {
      const target = locate(file, (s.moduleSpecifier as ts.StringLiteral).text);
      if (!target) continue;
      if (ts.isImportDeclaration(s)) {
        const clause = s.importClause;
        if (!clause || clause.isTypeOnly) continue;
        if (clause.name) mod.imports.set(clause.name.text, { file: target, name: "default" });
        const b = clause.namedBindings;
        if (b && ts.isNamespaceImport(b)) mod.imports.set(b.name.text, { file: target, name: "*" });
        else if (b) for (const e of b.elements) if (!e.isTypeOnly) mod.imports.set(e.name.text, { file: target, name: (e.propertyName ?? e.name).text });
      } else if (s.exportClause && ts.isNamedExports(s.exportClause)) {
        for (const e of s.exportClause.elements) mod.imports.set(e.name.text, { file: target, name: (e.propertyName ?? e.name).text });
      } else mod.stars.push(target);
      continue;
    }
    const part: Part = { names: new Set(), calls: new Set() };
    const named = (name: string) => mod.parts.set(name, part);
    if (ts.isVariableStatement(s)) {
      for (const d of s.declarationList.declarations) {
        const own: Part = { names: new Set(), calls: new Set() };
        scan(d, own);
        const add = (n: ts.BindingName) => {
          if (ts.isIdentifier(n)) mod.parts.set(n.text, own);
          else n.elements.forEach((e) => ts.isBindingElement(e) && add(e.name));
        };
        add(d.name);
      }
    } else if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s))) {
      scan(s, part);
      if (s.name) named(s.name.text);
      if (s.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) named("default");
    } else if (ts.isExportAssignment(s)) {
      scan(s, part);
      named("default");
    } else if (!ts.isInterfaceDeclaration(s) && !ts.isTypeAliasDeclaration(s)) scan(s, mod.loose);
  }
  return mod;
}

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : []);

export function reachedCommands(entry?: string): Map<string, Set<string>> {
  const calls = new Map<string, Set<string>>();
  const seen = new Set<string>();
  const visit = (file: string, name: string) => {
    if ((entry ? file === STOP[1] : STOP.includes(file)) || seen.has(`${file}#${name}`)) return;
    seen.add(`${file}#${name}`);
    const mod = load(file);
    const take = (part: Part) => {
      for (const c of part.calls) (calls.get(c) ?? calls.set(c, new Set()).get(c)!).add(file.slice(root.length + 1));
      for (const n of part.names) {
        const from = mod.imports.get(n);
        if (from) visit(from.file, from.name);
        else if (mod.parts.has(n)) visit(file, n);
      }
    };
    take(mod.loose);
    if (name === "*") {
      for (const n of [...mod.parts.keys()]) visit(file, n);
      return;
    }
    const part = mod.parts.get(name);
    const from = mod.imports.get(name);
    if (part) take(part);
    else if (from) visit(from.file, from.name);
    else for (const star of mod.stars) visit(star, name);
  };
  if (entry) visit(join(core, entry), "*");
  else for (const file of files(join(root, "src"))) visit(file, "*");
  return calls;
}

export function allCommands(): string[] {
  const source = ts.createSourceFile("types.ts", readFileSync(join(core, "ipc/types.ts"), "utf8"), ts.ScriptTarget.Latest, true);
  const list = source.statements.find((s): s is ts.InterfaceDeclaration => ts.isInterfaceDeclaration(s) && s.name.text === "Commands")!;
  return list.members.map((m) => (m.name as ts.Identifier).text);
}

/** Every `id: "…"` of an entry that also has a `run`, in the shared command list. */
export function paletteIds(): string[] {
  const source = ts.createSourceFile("commands.tsx", readFileSync(STOP[0], "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const ids: string[] = [];
  const walk = (n: ts.Node) => {
    if (ts.isObjectLiteralExpression(n)) {
      const prop = (k: string) => n.properties.find((p) => p.name && ts.isIdentifier(p.name) && p.name.text === k);
      const id = prop("id");
      if (id && prop("run") && ts.isPropertyAssignment(id)) ids.push(id.initializer.getText().replace(/^["'`]|["'`]$/g, ""));
    }
    ts.forEachChild(n, walk);
  };
  walk(source);
  return ids;
}
