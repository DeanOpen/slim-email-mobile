// Writes src/screens/settings/licences.json: everything that ends up in the app
// and the licence text it asks to be shown with. Run `pnpm licences` after
// changing a dependency, and licences-android.json first for an Android one. Reads what is installed; needs no network.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const parts = new Map();
const texts = new Map();

function add(name, version, licence, dir) {
  let found = readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice|ofl)/i.test(f)).sort();
  // Offered under several licences: MIT is the one taken, so its text is the one to show.
  const mit = /\bMIT\b/.test(licence ?? "") && !/\bAND\b/.test(licence) ? found.filter((f) => /mit/i.test(f)) : [];
  if (mit.length > 0) found = mit;
  const words = found.map((f) => join(dir, f)).filter((f) => !f.endsWith(".js")).flatMap((f) => { try { return [readFileSync(f, "utf8").trim()]; } catch { return []; } }).join("\n\n---\n\n");
  if (words && !texts.has(words)) texts.set(words, texts.size);
  parts.set(`${name} ${version}`, { name, version, licence: licence || "See the text", text: words ? texts.get(words) : null });
}

// JavaScript: from this app's dependencies down.
function find(name, from) {
  for (let dir = from; ; dir = dirname(dir)) {
    const there = join(dir, "node_modules", name);
    if (existsSync(join(there, "package.json"))) return realpathSync(there);
    if (dir === dirname(dir)) return null;
  }
}
const seen = new Set();
function walk(names, from) {
  for (const name of names) {
    const dir = find(name, from);
    if (!dir || seen.has(dir)) continue;
    seen.add(dir);
    const pkg = read(join(dir, "package.json"));
    if (!name.startsWith("@types/")) add(pkg.name, pkg.version, typeof pkg.license === "string" ? pkg.license : pkg.license?.type, dir);
    walk(Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies }), dir);
  }
}
walk(Object.keys(read(join(root, "package.json")).dependencies), root);
const js = parts.size;

// Rust: what the phone builds link, without what only runs while building.
for (const target of ["aarch64-linux-android", "aarch64-apple-ios"]) {
  const meta = JSON.parse(execFileSync("cargo", ["metadata", "--format-version", "1", "--offline", "--locked", "--filter-platform", target, "--manifest-path", join(root, "src-tauri/Cargo.toml")], { maxBuffer: 1 << 28 }));
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
  const packages = new Map(meta.packages.map((p) => [p.id, p]));
  const linked = new Set();
  const follow = (id) => {
    if (linked.has(id)) return;
    linked.add(id);
    for (const d of nodes.get(id).deps) if (d.dep_kinds.some((k) => k.kind === null)) follow(d.pkg);
  };
  follow(meta.resolve.root);
  for (const id of linked) {
    const p = packages.get(id);
    if (p.source) add(p.name, p.version, p.license, dirname(p.manifest_path));
  }
}

const rust = parts.size - js;
const android = read(join(root, "build/licences-android.json"));
const androidParts = android.parts.filter((p) => !p.google || process.argv.includes("--google"));
for (const { name, version, licence } of androidParts) {
  const words = android.texts[licence];
  if (!texts.has(words)) texts.set(words, texts.size);
  parts.set(`${name} ${version}`, { name, version, licence, text: texts.get(words) });
}

const list = [...parts.values()].sort((a, b) => a.name.localeCompare(b.name));
writeFileSync(join(root, "src/screens/settings/licences.json"), `${JSON.stringify({ parts: list, texts: [...texts.keys()] })}\n`);
console.log(`${js} JavaScript, ${rust} Rust and ${androidParts.length} Android parts, ${texts.size} texts; without a text: ${list.filter((p) => p.text == null).map((p) => p.name).join(", ")}`);
