import { isNative } from ".";

/** The native half is `plugins/code-scanner`: it shows the camera and gives back the text of one code, nothing else. */
export type Camera = "allowed" | "ask" | "denied" | "none";
export type Scan = { end: "read"; text: string } | { end: "closed" | "denied" | "none" };

const run = async <T>(command: string, args?: Record<string, string>) =>
  (await import("@tauri-apps/api/core")).invoke<T>(`plugin:code-scanner|${command}`, args);

/** Without asking for anything. */
export async function cameraState(): Promise<Camera> {
  if (!isNative) return "none";
  return run<{ state: Camera }>("camera").then((r) => r.state, () => "none");
}

/** Asks the system for the camera when it has to, so only call this after saying why. */
export const scanCode = (words: { hint: string; close: string; light: string }): Promise<Scan> =>
  run<Scan>("scan", words).catch(() => ({ end: "none" }));

export const openAppSettings = () => run<void>("settings").catch(() => {});
