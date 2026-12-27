import type { ServerStatus } from "@core/ipc/types";
import { queryClient } from "@core/queries/client";
import { REAL, shell } from "../native/shell";
import { connectionOf } from "../screens/onboarding/connection";

/**
 * The connected server, for the parts that talk to it themselves. Every request
 * runs in the app's Rust side, which holds the sign-in and checks the
 * certificate; the page never sees the token.
 */
export interface ServerClient {
  /** The server's own id. It stays when the address changes. */
  id: string;
  /** Its public key, 64 lowercase hex digits. Not a secret. */
  key?: string;
  name: string;
  url: string;
  /** SHA-256 of its certificate, 64 lowercase hex digits, only where it is pinned. */
  certificate?: string;
  /** Whether the server at this address still proves to be the known one. Throws when it doesn't answer. */
  prove(): Promise<boolean>;
  /** Only paths under /v1/notifications. Fails with `{ code, message }` as JSON text; an empty reply is null. */
  request<T>(method: "GET" | "PUT" | "POST" | "DELETE", path: string, body?: unknown): Promise<T>;
}

/** null in the demo, before connecting and after disconnecting. */
export function serverClient(): ServerClient | null {
  if (!REAL) return null;
  const { server } = connectionOf(queryClient.getQueryData<ServerStatus>(["server", "status"]));
  if (!server) return null;
  return {
    id: server.id,
    ...(server.key && { key: server.key }),
    name: server.name,
    url: server.url,
    ...(server.fingerprint && { certificate: server.fingerprint }),
    prove: () => shell("server_prove", {}),
    request: <T,>(method: string, path: string, body?: unknown) => shell("server_request", { method, path, body }) as Promise<T>,
  };
}
