import { create } from "zustand";

/**
 * How this device gets its mail. MOCK: no server exists yet, so `findServer`,
 * `signIn` and the device list are stand-ins that never touch the network.
 * The real client replaces this file and keeps its shape.
 */
export interface ServerInfo {
  url: string;
  name: string;
}
export interface Device {
  id: string;
  kind: "desktop" | "tablet";
}
interface ConnectionState {
  /** null until the person has chosen. */
  mode: "direct" | "server" | null;
  server: (ServerInfo & { user: string }) | null;
  devices: Device[];
  /** Days of full messages kept here. Older ones load when opened. */
  offlineDays: number;
  set: (patch: Partial<Omit<ConnectionState, "set">>) => void;
}

const KEY = "slimmail.connection";
const DEVICES: Device[] = [{ id: "mac", kind: "desktop" }, { id: "tab", kind: "tablet" }];

function saved(): Partial<ConnectionState> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<ConnectionState>;
  } catch {
    return {};
  }
}

export const useConnection = create<ConnectionState>((set, get) => ({
  mode: null,
  server: null,
  devices: DEVICES,
  offlineDays: 90,
  ...saved(),
  set: (patch) => {
    set(patch);
    try {
      const { mode, server, devices, offlineDays } = get();
      localStorage.setItem(KEY, JSON.stringify({ mode, server, devices, offlineDays }));
    } catch {
      /* the choice just doesn't stick */
    }
  },
}));

export type AddressProblem = "empty" | "invalid" | "insecure" | "notFound";

const LOCAL = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.local$/;

/** "mail.example.com" to a full address. Plain http only inside a home network. */
export function parseAddress(raw: string): { url: string; host: string } | AddressProblem {
  const text = raw.trim();
  if (!text) return "empty";
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    const local = LOCAL.test(url.hostname);
    if (!/^https?:$/.test(url.protocol) || (!local && !url.hostname.includes("."))) return "invalid";
    if (url.protocol === "http:" && !local) return "insecure";
    return { url: url.origin, host: url.host };
  } catch {
    return "invalid";
  }
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export async function findServer(raw: string): Promise<ServerInfo | AddressProblem> {
  const parsed = parseAddress(raw);
  if (typeof parsed === "string") return parsed;
  await wait(700);
  // "fail" anywhere in the address shows the error state.
  return parsed.host.includes("fail") ? "notFound" : { url: parsed.url, name: parsed.host };
}

export async function signIn(_server: ServerInfo, _user: string, password: string): Promise<boolean> {
  await wait(700);
  return password !== "fail";
}

/** What a pairing code from the desktop app would carry. */
export const SAMPLE_CODE = { url: "https://mail.example.com", name: "mail.example.com", user: "you@example.com" };
