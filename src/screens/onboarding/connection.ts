import { create } from "zustand";
import { call } from "@core/ipc/commands";
import type { ServerStatus } from "@core/ipc/types";
import { queryClient } from "@core/queries/client";
import { useServerStatus } from "@core/queries/server";
import { MOCK_MODE } from "../../demo/backend";
import { shell } from "../../native/shell";

/**
 * How this device gets its mail, read from the engine's own status: nothing is
 * remembered here, so the screens can't say something else than what is true.
 */
export interface Connection {
  mode: "server" | null;
  server: {
    id: string;
    /** Its public key, 64 lowercase hex digits. */
    key?: string;
    url: string;
    /** Its host, as people know it. */
    name: string;
    user: string;
    /** SHA-256 of its certificate where that one is pinned: only this certificate is accepted then. */
    fingerprint?: string;
  } | null;
}

const NONE: Connection = { mode: null, server: null };
const known = new WeakMap<ServerStatus, Connection>();

export function connectionOf(status: ServerStatus | undefined): Connection {
  if (!status?.url || status.state === "off") return NONE;
  const before = known.get(status);
  if (before) return before;
  const server = {
    id: status.serverId ?? "", url: status.url, name: hostOf(status.url), user: status.login ?? "",
    ...(status.serverKey && { key: status.serverKey }),
    ...(status.fingerprint && { fingerprint: status.fingerprint }),
  };
  const now: Connection = { mode: "server", server };
  known.set(status, now);
  return now;
}

export function useConnection(): Connection;
export function useConnection<T>(select: (c: Connection) => T): T;
export function useConnection<T>(select?: (c: Connection) => T) {
  const connection = connectionOf(useServerStatus().data);
  return select ? select(connection) : connection;
}
useConnection.getState = () => connectionOf(queryClient.getQueryData<ServerStatus>(["server", "status"]));

export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** Addresses in the person's own network. Android asks before an app may reach those. */
export function isHome(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, "");
  } catch {
    return false;
  }
  const ip = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(host);
  if (ip) {
    const [a, b] = [Number(ip[1]), Number(ip[2])];
    return a === 10 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b < 128);
  }
  if (host.includes(":")) return /^(f[cd]|fe[89ab])/.test(host);
  return !host.includes(".") || /\.(local|lan|home|internal|home\.arpa)$/.test(host);
}

/** False: ask first. Only Android 17 and later ever say so. */
export async function mayReach(url: string): Promise<boolean> {
  if (MOCK_MODE || !isHome(url)) return true;
  return (await shell("local_network", {})).allowed;
}
export const askToReach = async () => (await shell("ask_local_network", {})).allowed;

/** The certificate a server made itself, to compare by eye. */
export const lookAt = (url: string) => (MOCK_MODE ? Promise.resolve("ab12".repeat(16)) : shell("server_look", { url }));

/** A connection the person is about to make: everything read, nothing sent yet. */
export interface Found {
  url: string;
  name: string;
  fingerprint: string | null;
  /** How it is entered: a one-time code, a new owner, or a login. */
  way: "pair" | "setup" | "login";
  /** The whole link, for "pair". */
  link?: string;
  setupCode?: string;
}

/** Looks at the server behind an address or a link. No code or password leaves the device. */
export async function find(text: string, fingerprint: string | null = null): Promise<Found> {
  const check = await call("server_check", { url: text.trim() });
  const way = check.link === "pair" ? "pair" : check.link === "setup" || check.needsSetup ? "setup" : "login";
  return {
    url: check.url,
    name: hostOf(check.url),
    fingerprint: check.fingerprint ?? fingerprint,
    way,
    ...(way === "pair" && { link: text.trim() }),
    ...(check.setupCode && { setupCode: check.setupCode }),
  };
}

/** A `slimemail://pair` or `setup` link another app opened. It waits here until its screen shows it: a link never connects by itself. */
export const useOpenedLink = create<{ link: string | null; set: (link: string | null) => void }>((set) => ({
  link: null,
  set: (link) => set({ link }),
}));
export const isServerLink = (address: string) => /^slimemail:\/\/(pair|setup)\/?\?/i.test(address);
