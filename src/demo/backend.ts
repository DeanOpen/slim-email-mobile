import type { Commands } from "@core/ipc/types";
import { DEMO } from "./mode";

/**
 * Stands where the shared code expects its sample data (`build/redirects.ts`
 * sends every import of `ipc/mock` here). Same two exports, two differences:
 * the demo can switch it on in a normal build, and the sample data is a file of
 * its own that is only loaded once something asks for it.
 */
export const MOCK_MODE =
  typeof window !== "undefined" && (DEMO || !("__TAURI_INTERNALS__" in window) || import.meta.env.VITE_MOCK === "1");

type Sample = [typeof import("@core/ipc/mock"), typeof import("./answers")];
let sample: Promise<Sample> | null = null;

export async function mockInvoke(cmd: keyof Commands, args: unknown): Promise<unknown> {
  sample ??= Promise.all([import("@core/ipc/mock"), import("./answers")]);
  sample.catch(() => (sample = null));
  const [{ mockInvoke: run }, { ANSWERS }] = await sample;
  const own = ANSWERS[cmd];
  return own ? own((args ?? {}) as Record<string, unknown>, run) : run(cmd, args);
}
