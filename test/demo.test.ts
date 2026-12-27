import { readdirSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import { invented, REAL } from "../src/demo/brands";
import { sentences, summarizeThread } from "../src/demo/summary";
import { translationOf } from "../src/demo/translations";

const folder = "vendor/comail/src/ipc";
const samples = readdirSync(folder).filter((f) => /^mock.*\.ts$/.test(f) && !f.includes(".test."));

describe("the demo's sample mail", () => {
  for (const file of samples) {
    const before = readFileSync(`${folder}/${file}`, "utf8");
    const after = invented(before);

    it(`names nobody real in ${file}`, () => {
      // A written-out line break would hide the start of the next word.
      const lines = after.replaceAll("\\n", " ").split("\n");
      expect(lines.flatMap((line) => REAL.flatMap((real) => real.exec(line)?.[0] ?? []))).toEqual([]);
    });

    it(`leaves ${file} working`, () => {
      expect(after.split("\n").length).toBe(before.split("\n").length);
      expect(ts.transpileModule(after, { reportDiagnostics: true }).diagnostics).toEqual([]);
    });
  }

  it("keeps the sample PDF the same size, so its index still fits", () => {
    const pdf = (code: string) => atob(/"(JVBERi[A-Za-z0-9+/=]+)"/.exec(code)![1]);
    const code = readFileSync(`${folder}/mock.ts`, "utf8");
    expect(pdf(invented(code)).length).toBe(pdf(code).length);
    expect(pdf(invented(code))).not.toContain("Comail");
  });

  it("has invented addresses in the outbox too", () => {
    const text = readFileSync("src/screens/outbox/demo.ts", "utf8");
    expect([...text.matchAll(/@[\w-]+\.[\w.-]+/g)].map((m) => m[0]).filter((a) => !a.endsWith(".example"))).toEqual([]);
  });
});

describe("the demo keeps to itself", () => {
  const script = /<script id="demo">([\s\S]*?)<\/script>/.exec(readFileSync("index.html", "utf8"))![1];
  function start(flag: string | null) {
    const real = { getItem: vi.fn(() => "kept by the app"), setItem: vi.fn() };
    const head: { httpEquiv?: string; content?: string }[] = [];
    const dataset: Record<string, string> = {};
    const window: { localStorage: Storage } = { localStorage: real as unknown as Storage };
    runInNewContext(script, {
      window, sessionStorage: { getItem: () => flag }, Map, Array, Object, String,
      document: { documentElement: { dataset }, createElement: () => ({}), head: { appendChild: (x: object) => head.push(x) } },
    });
    return { real, head, dataset, store: window.localStorage };
  }

  it("reads and writes storage of its own", () => {
    const { store, real, dataset } = start("1");
    expect(dataset.demo).toBe("");
    expect(store.getItem("comail:theme")).toBeNull();
    store.setItem("comail:theme", "carbon");
    expect([store.getItem("comail:theme"), store.length, store.key(0)]).toEqual(["carbon", 1, "comail:theme"]);
    store.clear();
    expect(store.length).toBe(0);
    expect(real.getItem).not.toHaveBeenCalled();
    expect(real.setItem).not.toHaveBeenCalled();
  });

  it("lets nothing load from outside the app", () => {
    const [{ httpEquiv, content }] = start("1").head;
    expect(httpEquiv).toBe("Content-Security-Policy");
    expect(content).not.toMatch(/https:|\*/);
  });

  it("changes nothing in the real app", () => {
    const { store, real, dataset, head } = start(null);
    expect(store).toBe(real);
    expect(dataset).toEqual({});
    expect(head).toEqual([]);
  });

  it("runs before anything else in the page", () => {
    const html = readFileSync("index.html", "utf8");
    expect(html.indexOf("<script")).toBe(html.indexOf('<script id="demo">'));
  });
});

describe("the switch to sample data", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  const mode = async (dataset: object, window: object) => {
    vi.stubEnv("VITE_MOCK", "");
    vi.stubGlobal("window", window);
    vi.stubGlobal("document", { documentElement: { dataset } });
    return (await import("../src/demo/backend")).MOCK_MODE;
  };

  it("is off in the app and on in its demo", async () => {
    expect(await mode({}, { __TAURI_INTERNALS__: {} })).toBe(false);
    vi.resetModules();
    expect(await mode({ demo: "" }, { __TAURI_INTERNALS__: {} })).toBe(true);
  });
});

describe("the demo's AI", () => {
  const mail = (textBody: string, name = "Tom", isOutgoing = false) => ({ from: { name, email: "tom@norrwick.example" }, textBody, isOutgoing, isDraft: false });

  it("only repeats what the emails say", () => {
    const thread = [mail("Hi B.D.,\n\nThe export has been stuck at 91% for two days. They have an audit on Friday.\n\nTom"), mail("Thanks, I found the cause this morning.", "B.D.", true), mail("Great news.\n\nCan you send me a short note for the customer?")];
    const { keyPoints, timeline, nextAction } = summarizeThread(thread);
    const all = thread.flatMap((m) => sentences(m.textBody));
    expect(keyPoints.length).toBeGreaterThan(0);
    expect(keyPoints.filter((x) => !all.includes(x))).toEqual([]);
    expect(timeline.map((x) => x.actor)).toEqual(["Tom", "You", "Tom"]);
    expect(nextAction).toContain("Can you send me a short note for the customer?");
  });

  it("asks nothing of someone who wrote last", () => {
    expect(summarizeThread([mail("Could you look at this today?"), mail("Yes, I will do it this afternoon.", "B.D.", true)]).nextAction).toBeNull();
  });

  it("translates the French message, and says so when it can't", () => {
    const french = /body: ("Bonjour B\.D\.,.*"),$/m.exec(invented(readFileSync(`${folder}/mock.ts`, "utf8")))![1];
    const text = JSON.parse(french) as string;
    for (const target of ["en", "es", "vi", "zh-Hans", "de"]) expect(translationOf(text, target), target).toContain("4.2");
    expect(translationOf(text, "fr")).toBe(text);
    expect(translationOf(text, "ja")).toBeNull();
    expect(translationOf("The export is stuck.", "en")).toBe("The export is stuck.");
    expect(translationOf("The export is stuck.", "vi")).toBeNull();
  });
});
