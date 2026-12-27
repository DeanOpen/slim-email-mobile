import { SERVER_READY, useConnection } from "../screens/onboarding/connection";

/** The person's own server, signed in to: what the parts of the app that talk to it need. */
export interface ServerClient {
  /** The server's own, from connecting. It tells servers apart when an address changes hands. */
  id: string;
  name: string;
  url: string;
  /** SHA-256 of its certificate, when it was paired by code. */
  certificate?: string;
  /** Its public key, 64 hex digits. A relay binds this device's address to it; without it the relay isn't offered. */
  key?: string;
  /** Whether it is still the same server (`/v1/prove`). Before any secret goes there. */
  prove(): Promise<boolean>;
  /** Signed in as this device. Rejects with the server's own words. */
  request<T>(method: "GET" | "PUT" | "POST" | "DELETE", path: string, body?: unknown): Promise<T>;
}

/**
 * No real connection exists yet: `connection.ts` is a stand-in, so this one
 * is too, and nothing of it may reach the native side. Whoever writes the real
 * client returns it from `serverClient` and removes STAND_IN.
 */
export const STAND_IN = true;

export function serverClient(): ServerClient | null {
  const { mode, server } = useConnection.getState();
  if (!SERVER_READY || mode !== "server" || !server) return null;
  return {
    id: server.url, name: server.name, url: server.url, certificate: server.fingerprint, key: "0".repeat(64),
    prove: () => Promise.resolve(true),
    request: <T,>(_method: string, path: string) =>
      Promise.resolve((path.endsWith("/subscription") ? { id: "preview", token: "preview", cursor: Date.now(), pingSeconds: 240 } : undefined) as T),
  };
}
