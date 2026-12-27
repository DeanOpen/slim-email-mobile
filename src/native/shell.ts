import { DEMO } from "../demo/mode";
import { MOCK_MODE } from "../demo/backend";

/** Whether the real mail engine runs behind this page: not in the demo, a browser or a build with sample mail. */
export const REAL = !DEMO && !MOCK_MODE;

/** What only the phone app's own Rust side has (`src-tauri/src/lib.rs`), next to the engine's commands. */
interface ShellCommands {
  /** Answers once the engine runs, or why it doesn't. */
  app_state: [Record<string, never>, StartState];
  app_retry: [Record<string, never>, StartState];
  /** Sign out if the server answers, and leave nothing on the device. The engine starts again as new. */
  app_erase: [Record<string, never>, null];
  /** The app is in front again: look for changes at once. */
  app_resumed: [Record<string, never>, null];
  share_attachment: [{ attachmentId: number; filename: string; mimeType: string | null }, null];
  local_network: [Record<string, never>, { allowed: boolean }];
  ask_local_network: [Record<string, never>, { allowed: boolean }];
  /** The certificate a server shows, when no authority vouches for it. Nothing is sent. */
  server_look: [{ url: string }, string | null];
  server_prove: [Record<string, never>, boolean];
  server_request: [{ method: string; path: string; body?: unknown }, unknown];
}
export type StartState = "ready" | "key_lost" | "keys_silent" | "start_failed";

export async function shell<K extends keyof ShellCommands>(command: K, args: ShellCommands[K][0]): Promise<ShellCommands[K][1]> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke(command, args as Record<string, unknown>);
}

/** After a pause the old connection may be dead without a sign of it. */
export function wakeOnReturn(): () => void {
  if (!REAL) return () => {};
  const back = () => {
    if (document.visibilityState === "visible") void shell("app_resumed", {}).catch(() => {});
  };
  document.addEventListener("visibilitychange", back);
  window.addEventListener("online", back);
  return () => {
    document.removeEventListener("visibilitychange", back);
    window.removeEventListener("online", back);
  };
}
