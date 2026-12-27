import { DEMO } from "../demo/mode";
import { STAND_IN } from "../state/server";
import { isNative } from ".";

/**
 * The native half is `plugins/notifications`: it holds the connection to the
 * person's own server while the app is closed. Android only so far.
 */
export type LinkState =
  | "connected" | "connecting" | "offline" | "retrying" | "certificate" | "local"
  /** Only a new subscription helps. */
  | "subscribe" | "other" | "replaced"
  /** No connection is held: it looks every 15 minutes, or not at all. */
  | "resting"
  /** Through a relay, so there is no connection to speak of. */
  | "relayed";
export type Show = "full" | "sender" | "none";

export interface Subscribed {
  id: string;
  name: string;
  url: string;
  certificate?: string;
  token: string;
  cursor: number;
  pingSeconds: number;
  show: Show;
  /** Accounts to announce; null for all of them. */
  announced: number[] | null;
  /** The relay it goes through; null for straight from the server. */
  relay: string | null;
  scope: Scope;
  /** With "tabs": keys as in `notificationTabs`. */
  tabs: string[];
  accounts: { id: number; name: string }[];
}
/** "shared": what the setting of all devices says. The others are this phone's own. */
export type Scope = "shared" | "important" | "all" | "tabs";
/** What the relay answered, for the person's server. */
export interface Joined { relay: string; relayAddress: string; publicKey: string }
export interface Reminder { key: string; title: string; place: string | null; start: number; end: number; at: number }
export interface NotifyStatus {
  /** The system lets the app notify. */
  allowed: boolean;
  /** Hold the connection, or only look every 15 minutes. */
  stay: boolean;
  running: boolean;
  /** Android lets it work while the phone sleeps. */
  battery: boolean;
  /** Google Play services are there, which a relay needs. */
  google: boolean;
  servers: { id: string; name: string; state: LinkState; lastContact: number; show: Show; announced: number[] | null; relay: string | null; scope: Scope; tabs: string[] }[];
}

const android = /Android/i.test(globalThis.navigator?.userAgent ?? "");
/** Whether there is something to subscribe for: not in the demo, and not on an iPhone, which has no native half yet. */
export const HOLDS = !DEMO && (!isNative || android);
/** The phone's side is really there. */
export const NATIVE = isNative && !STAND_IN && android && !DEMO;
/** For the browser and the stand-in server: how it looks when all is well. Never in the demo. */
const preview: NotifyStatus = { allowed: true, stay: true, running: true, battery: false, google: true, servers: [] };

async function run<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (DEMO) throw new Error("The demo has no notifications");
  if (NATIVE) {
    // The plugin's errors come as an object; everyone here expects the words.
    return (await import("@tauri-apps/api/core")).invoke<T>(`plugin:notifications|${command}`, args)
      .catch((err: unknown) => { throw new Error(typeof err === "string" ? err : (err as { message?: string } | null)?.message ?? String(err)); });
  }
  return pretend(command, args) as T;
}

function pretend(command: string, args: Record<string, unknown> = {}): unknown {
  const others = (id: unknown) => preview.servers.filter((x) => id != null && x.id !== id);
  if (command === "set_server") {
    const { id, name, show, announced, relay, scope, tabs } = args as unknown as Subscribed;
    preview.servers = [...others(id), { id, name, show, announced, relay, scope, tabs, state: relay ? "relayed" : "connected", lastContact: Date.now() }];
  } else if (command === "remove_server") preview.servers = others(args.id);
  else if (command === "set_options" && typeof args.stay === "boolean") preview.stay = args.stay;
  else if (command === "join_relay") return { relay: args.relay, relayAddress: "preview", publicKey: "preview" };
  else if (command === "ask_battery") return { battery: (preview.battery = true) };
  else if (command === "ask_local_network") return { allowed: true };
  else if (command === "status") {
    return { ...preview, servers: preview.servers.map((x) => ({ ...x, state: preview.stay || x.relay ? x.state : "resting" })) };
  }
  return undefined;
}

export const notify = {
  status: () => run<NotifyStatus>("status"),
  setServer: (server: Subscribed) => run<void>("set_server", { ...server }),
  /** Without an id: all of them. */
  removeServer: (id?: string) => run<void>("remove_server", { id: id ?? null }),
  /** Registers this device at a relay, with Google. Fails with one of the codes in `notify.relayErrors`. */
  joinRelay: (id: string, relay: string, serverKey: string) => run<Joined>("join_relay", { id, relay, serverKey }),
  /** After a registration that came to nothing. */
  leaveRelay: () => run<void>("leave_relay"),
  /** All coming meetings; what isn't among them is taken back. */
  setReminders: (all: Reminder[]) => run<void>("set_reminders", { all }),
  setOptions: (options: { stay?: boolean; language?: string }) => run<void>("set_options", options),
  /** What is on the screen isn't announced, and what was announced goes. */
  viewing: (server: string | null, thread: number | null) => run<void>("viewing", { server, thread }),
  // These show the system's own question, so only from a tap and after saying why.
  askBattery: () => run<{ battery: boolean }>("ask_battery").then((r) => r.battery),
  askLocalNetwork: () => run<{ allowed: boolean }>("ask_local_network").then((r) => r.allowed),
  openSettings: () => run<void>("open_settings"),
};
