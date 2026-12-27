import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({ order: [] as string[], server: null as Record<string, unknown> | null, client: null as unknown, battery: false }));
// Whichever connection the app has: only its shape matters here.
vi.mock("../src/state/server", () => ({ STAND_IN: false, serverClient: () => native.client }));
vi.mock("../src/native/notifications", () => ({
  HOLDS: true,
  notify: {
    setServer: async (s: Record<string, unknown>) => { native.order.push("phone"); native.server = s; },
    removeServer: async () => void native.order.push("phone stops"),
    status: async () => {
      native.order.push("status");
      const servers = native.server ? [{ ...native.server, state: "connected", lastContact: 0 }] : [];
      return { allowed: true, stay: true, running: true, battery: native.battery, servers };
    },
  },
}));
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
const { due, subscribe, unsubscribe, keepSubscribed, startNotifying, useUnable } = await import("../src/state/subscription");
type Status = Parameters<typeof due>[0];

const client = (proven = true, fail = false) => ({
  id: "s1", name: "Home", url: "https://mail.example", certificate: "ab",
  prove: async () => { native.order.push("prove"); return proven; },
  request: vi.fn(async (method: string) => {
    native.order.push(method);
    if (fail) throw new Error("gone");
    return { id: "x", token: "n_1", cursor: 5, pingSeconds: 90 };
  }) as never,
});

beforeEach(() => {
  native.order = [];
  native.server = null;
  native.client = null;
  native.battery = false;
  useUnable.setState({ ids: [] });
});

describe("the subscription of this device", () => {
  it("proves the server before the sign-in goes there, then tells the phone", async () => {
    await subscribe(client(), { show: "sender", announced: [2] }, [{ id: 2, email: "a@b.example" }]);
    expect(native.order).toEqual(["prove", "PUT", "phone"]);
    expect(native.server).toEqual({
      id: "s1", name: "Home", url: "https://mail.example", certificate: "ab", token: "n_1", cursor: 5, pingSeconds: 90,
      show: "sender", announced: [2], accounts: [{ id: 2, name: "a@b.example" }],
    });
  });

  it("gives another server at the address nothing", async () => {
    await expect(subscribe(client(false), { show: "full", announced: null }, [])).rejects.toThrow();
    expect(native.order).toEqual(["prove"]);
  });

  it("doesn't start for a server that can't send any", async () => {
    const asked = vi.fn(() => Promise.reject(new Error('{"code":"wrong_state","message":"no"}')));
    await subscribe({ ...client(), request: asked as never }, { show: "full", announced: null }, []);
    expect(native.order).toEqual(["prove", "phone stops"]);
    expect(native.server).toBeNull();
    expect(useUnable.getState().ids).toEqual(["s1"]);
  });

  it("doesn't ask such a server again until the app is opened anew", async () => {
    native.client = client();
    useUnable.setState({ ids: ["s1"] });
    await keepSubscribed([]);
    expect(native.order).toEqual([]);
  });

  it("asks about sleep only where it helps", async () => {
    await expect(startNotifying([])).resolves.toBe(false);
    native.client = client();
    await expect(startNotifying([])).resolves.toBe(true);
    native.battery = true;
    await expect(startNotifying([])).resolves.toBe(false);
    native.server = null;
    native.client = { ...client(), request: () => Promise.reject(new Error('{"code":"wrong_state","message":"no"}')) };
    await expect(startNotifying([])).resolves.toBe(false);
  });

  it("says so when anything else goes wrong", async () => {
    await expect(subscribe(client(true, true), { show: "full", announced: null }, [])).rejects.toThrow("gone");
    expect(native.server).toBeNull();
  });

  it("stops on the phone first, also when the server can't be reached", async () => {
    await unsubscribe(client(true, true));
    expect(native.order).toEqual(["phone stops", "DELETE"]);
  });

  const status = (state: string | null, allowed = true) => ({
    allowed, stay: true, running: true, battery: true,
    servers: state ? [{ id: "s1", name: "Home", state, lastContact: 0, show: "full", announced: null }] : [],
  }) as Status;
  const hour = 3_600_000, now = 100 * hour;

  it("is made when it is missing, ended, old, or something changed", () => {
    expect(due(status(null), "s1", "a", null, now)).toBe(true);
    for (const x of ["subscribe", "other", "replaced"]) expect(due(status(x), "s1", "a", { mark: "a", at: now }, now), x).toBe(true);
    expect(due(status("connected"), "s1", "a", { mark: "a", at: now - 25 * hour }, now)).toBe(true);
    expect(due(status("connected"), "s1", "b", { mark: "a", at: now }, now)).toBe(true);
    expect(due(status("connected"), "s1", "a", { mark: "a", at: now + hour }, now)).toBe(true);
  });

  it("is left alone otherwise, and never made while notifications aren't allowed", () => {
    for (const x of ["connected", "offline", "retrying", "resting"]) expect(due(status(x), "s1", "a", { mark: "a", at: now - hour }, now), x).toBe(false);
    expect(due(status(null, false), "s1", "a", null, now)).toBe(false);
  });
});

describe("the native side", () => {
  const read = (file: string) => readFileSync(file, "utf8");
  it("has every command the app calls, and the app may call it", () => {
    const called = [...read("src/native/notifications.ts").matchAll(/run<.+?>\("(\w+)"/g)].map((m) => m[1]);
    const kotlin = read("plugins/notifications/android/src/main/java/NotificationsPlugin.kt");
    const camel = (s: string) => s.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());
    expect(called.length).toBeGreaterThan(6);
    for (const c of called) {
      expect(kotlin, c).toMatch(new RegExp(`@Command\\s+fun ${camel(c)}\\(`));
      expect(read("plugins/notifications/build.rs"), c).toContain(`"${c}"`);
      expect(read("plugins/notifications/permissions/default.toml"), c).toContain(`"allow-${c.replaceAll("_", "-")}"`);
    }
  });

  it("says everything in all five languages", () => {
    const res = "plugins/notifications/android/src/main/res";
    const keys = (dir: string) => [...read(`${res}/${dir}/strings.xml`).matchAll(/name="(\w+)"/g)].map((m) => m[1]).sort();
    const dirs = readdirSync(res).filter((d) => d.startsWith("values"));
    expect(dirs.length).toBe(5);
    for (const d of dirs) {
      expect(keys(d), d).toEqual(keys("values"));
      expect(read(`${res}/${d}/strings.xml`), d).not.toMatch(/[\u2013\u2014]/);
    }
  });
});

describe("the demo", () => {
  it("never reaches the native side", async () => {
    native.client = client();
    vi.resetModules();
    vi.doUnmock("../src/native/notifications");
    vi.doMock("../src/demo/mode", () => ({ DEMO: true, startDemo: () => {}, leaveDemo: () => {} }));
    const { notify } = await import("../src/native/notifications");
    for (const [name, run] of Object.entries(notify)) await expect((run as () => Promise<unknown>)(), name).rejects.toThrow("demo");
    const again = await import("../src/state/subscription");
    await again.keepSubscribed([]);
    await expect(again.startNotifying([])).resolves.toBe(false);
    expect(native.order).toEqual([]);
  });
});
