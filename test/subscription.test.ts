import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "../src/i18n/mobile";

const native = vi.hoisted(() => ({ order: [] as string[], server: null as Record<string, unknown> | null, client: null as unknown, battery: false }));
// Whichever connection the app has: only its shape matters here.
vi.mock("../src/state/server", () => ({ serverClient: () => native.client }));
vi.mock("../src/native/notifications", () => ({
  HOLDS: true,
  NATIVE: false,
  notify: {
    setServer: async (s: Record<string, unknown>) => { native.order.push("phone"); native.server = s; },
    joinRelay: async (_id: string, relay: string, key: string) => {
      native.order.push(`join ${relay} ${key}`);
      if (relay.includes("broken")) throw new Error('{"code":"relay_unreachable","message":"no"}');
      return { relay, relayAddress: "sealed", publicKey: "BPk" };
    },
    leaveRelay: async () => void native.order.push("leave"),
    removeServer: async () => void native.order.push("phone stops"),
    status: async () => {
      native.order.push("status");
      const servers = native.server ? [{ ...native.server, state: "connected", lastContact: 0 }] : [];
      return { allowed: true, stay: true, running: true, battery: native.battery, google: true, servers };
    },
  },
}));
// The version comes from the app around it, which a test doesn't have.
vi.mock("@tauri-apps/api/app", () => ({ getVersion: async () => "0.0.0" }));
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
const { due, subscribe, unsubscribe, keepSubscribed, relayLost, startNotifying, useRelay, useUnable } = await import("../src/state/subscription");
type Status = Parameters<typeof due>[0];

const client = (proven = true, fail = false) => ({
  id: "s1", name: "Home", url: "https://mail.example", certificate: "ab", key: "3b",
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
  useRelay.setState({ failingSince: null, error: null });
});

describe("the subscription of this device", () => {
  it("proves the server before the sign-in goes there, then tells the phone", async () => {
    await subscribe(client(), { show: "sender", announced: [2], relay: null, scope: "shared", tabs: [] }, [{ id: 2, email: "a@b.example" }]);
    expect(native.order).toEqual(["prove", "PUT", "phone"]);
    expect(native.server).toEqual({
      id: "s1", name: "Home", url: "https://mail.example", certificate: "ab", token: "n_1", cursor: 5, pingSeconds: 90,
      show: "sender", announced: [2], relay: null, scope: "shared", tabs: [], accounts: [{ id: 2, name: "a@b.example" }],
    });
  });

  it("gives another server at the address nothing", async () => {
    await expect(subscribe(client(false), { show: "full", announced: null, relay: null, scope: "shared", tabs: [] }, [])).rejects.toThrow();
    expect(native.order).toEqual(["prove"]);
  });

  it("doesn't start for a server that can't send any", async () => {
    const asked = vi.fn(() => Promise.reject(new Error('{"code":"wrong_state","message":"no"}')));
    await subscribe({ ...client(), request: asked as never }, { show: "full", announced: null, relay: null, scope: "shared", tabs: [] }, []);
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
    await expect(subscribe(client(true, true), { show: "full", announced: null, relay: null, scope: "shared", tabs: [] }, [])).rejects.toThrow("gone");
    expect(native.server).toBeNull();
  });

  it("stops on the phone first, also when the server can't be reached", async () => {
    await unsubscribe(client(true, true));
    expect(native.order).toEqual(["phone stops", "DELETE"]);
  });

  it("sends which mail this phone wants, and remembers it for the renewal", async () => {
    native.client = client();
    const own = { show: "full", announced: null, relay: null, scope: "tabs", tabs: ["split:3", "other"] } as const;
    await subscribe(native.client as never, { ...own, tabs: [...own.tabs] }, []);
    await keepSubscribed([]);
    const calls = (native.client as { request: ReturnType<typeof vi.fn> }).request.mock.calls;
    for (const [, , body] of calls) expect(body).toMatchObject({ scope: "tabs", tabs: ["split:3", "other"] });
    expect(calls.length).toBe(2);
    expect(native.server).toMatchObject({ scope: "tabs", tabs: ["split:3", "other"] });
  });

  describe("through a relay", () => {
    const relayed = { show: "full", announced: null, relay: "https://relay.example", scope: "shared", tabs: [] as string[] } as const;

    it("registers there, then tells the server in one request, then the phone", async () => {
      const c = client();
      await subscribe(c, relayed, []);
      expect(native.order).toEqual(["prove", "join https://relay.example 3b", "PUT", "phone"]);
      expect((c.request as unknown as ReturnType<typeof vi.fn>).mock.calls[0][2]).toEqual({
        transport: "relay", relay: "https://relay.example", relayAddress: "sealed", publicKey: "BPk", platform: "android", show: "full", accounts: null, scope: "shared", tabs: null,
      });
      expect(native.server?.relay).toBe("https://relay.example");
    });

    it("changes nothing when the relay doesn't work, and says why", async () => {
      await expect(subscribe(client(), { ...relayed, relay: "broken.example" }, [])).rejects.toThrow(/relay/i);
      expect(native.order).toEqual(["prove", "join https://broken.example 3b"]);
    });

    it("isn't used without the server's key", async () => {
      await expect(subscribe({ ...client(), key: undefined }, relayed, [])).rejects.toThrow();
      expect(native.order).toEqual(["prove"]);
    });

    it("signs off at the relay when the server didn't take it", async () => {
      await expect(subscribe(client(true, true), relayed, [])).rejects.toThrow("gone");
      expect(native.order.slice(-2)).toEqual(["PUT", "leave"]);
      expect(native.server).toBeNull();
    });

    it("stays the person's choice when it is renewed, also when that fails", async () => {
      native.client = client();
      await subscribe(native.client as never, relayed, []);
      await keepSubscribed([]);
      expect(native.server?.relay).toBe("https://relay.example");
      native.server = { ...native.server, relay: "https://broken.example" };
      await expect(keepSubscribed([])).rejects.toThrow();
      expect(native.server.relay).toBe("https://broken.example");
      expect(useRelay.getState().error).toMatch(/relay/i);
    });

    it("isn't undone by the app subscribing at the same time", async () => {
      native.client = client();
      await Promise.all([keepSubscribed([]), subscribe(native.client as never, relayed, [])]);
      expect(native.server?.relay).toBe("https://relay.example");
    });

    it("never leads to the question about the battery", async () => {
      native.client = client();
      await expect(startNotifying([], "https://relay.example")).resolves.toBe(false);
      expect(native.order).not.toContain("status");
    });

    it("asks the server how it goes", async () => {
      const says = (answer: () => Promise<unknown>) => ({ ...client(), request: answer as never });
      await expect(relayLost(says(async () => ({ failingSince: 5 })))).resolves.toBe(false);
      expect(useRelay.getState().failingSince).toBe(5);
      await relayLost(says(async () => ({ failingSince: 5, failingReason: "banned" })));
      expect(useRelay.getState().error).toMatch(/relay/i);
      await expect(relayLost(says(() => Promise.reject(new Error('{"code":"not_found","message":""}'))))).resolves.toBe(true);
      await expect(relayLost(says(() => Promise.reject(new Error('{"code":"unreachable","message":""}'))))).resolves.toBe(false);
    });
  });

  const status = (state: string | null, allowed = true) => ({
    allowed, stay: true, running: true, battery: true, google: true,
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
