import { create } from "zustand";

/**
 * The one switch for everything about your own server, in onboarding and in
 * Settings. Off in every build until the real connection is in: a store build
 * may not show something that only looks finished.
 */
export const SERVER_READY = import.meta.env.VITE_SERVER === "1";

/**
 * How this device gets its mail. MOCK: no server exists yet, so `findServer`,
 * `signIn` and the device list are stand-ins that never touch the network.
 * The real client replaces this file and keeps its shape.
 */
export interface ServerInfo {
  url: string;
  name: string;
  /** SHA-256 of the server's certificate, from the pairing code. The connection then accepts that certificate only. */
  fingerprint?: string;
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

const KEY = "slimemail.connection";
const DEVICES: Device[] = [{ id: "mac", kind: "desktop" }, { id: "tab", kind: "tablet" }];

function saved(): Partial<ConnectionState> {
  try {
    return SERVER_READY ? (JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<ConnectionState>) : {};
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

/** "mail.example.com" to a full address. Only https: a server without a trusted certificate is paired by code. */
export function parseAddress(raw: string): { url: string; host: string } | AddressProblem {
  const text = raw.trim();
  if (!text) return "empty";
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    if (url.protocol === "http:") return "insecure";
    if (url.protocol !== "https:" || !url.hostname.includes(".")) return "invalid";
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

export type Pairing = ServerInfo & { user: string; fingerprint: string };

/** Reads the desktop app's code. Without https and a certificate fingerprint it is refused. */
export function parseCode(raw: string): Pairing | null {
  try {
    const code = JSON.parse(raw) as { url?: unknown; user?: unknown; sha256?: unknown };
    const url = new URL(String(code.url));
    const fingerprint = String(code.sha256).replace(/:/g, "").toLowerCase();
    if (url.protocol !== "https:" || !/^[0-9a-f]{64}$/.test(fingerprint) || typeof code.user !== "string" || !code.user) return null;
    return { url: url.origin, name: url.host, user: code.user, fingerprint };
  } catch {
    return null;
  }
}

/** What the desktop app would show, for the preview. */
export const SAMPLE_CODE = JSON.stringify({ url: "https://192.168.1.20:8443", user: "you@example.com", sha256: "ab".repeat(32) });
