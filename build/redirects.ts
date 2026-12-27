import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { invented } from "../src/demo/brands.ts";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
// The real place: files are named by it even when the folder is a link.
const core = `${realpathSync(path("../vendor/comail/src"))}/`;

/**
 * Where the shared code asks for one of these, it gets this app's version. The
 * version itself still reaches the original. That is how one place can stand in
 * front of every call without changing the shared code.
 */
const STAND_INS: { asks: RegExp; original: string; ours: string }[] = [
  // The sample data: on in the demo too, and loaded only then.
  { asks: /(^|\/)mock(\.ts)?$/, original: `${core}ipc/mock.ts`, ours: path("../src/demo/backend.ts") },
  // Every command: nothing goes to an AI provider before the person agreed.
  { asks: /(^|\/)commands(\.ts)?$/, original: `${core}ipc/commands.ts`, ours: path("../src/ai/gate.ts") },
];
const NOTIFICATIONS = "@tauri-apps/plugin-notification";

export function redirects(): Plugin {
  return {
    name: "slim-email-redirects",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (!importer) return null;
      // The shared code asks for permission by itself when the first mail arrives. Here only a tap may ask.
      if (source === NOTIFICATIONS && importer.startsWith(core)) return path("../src/native/quietNotifications.ts");
      const hit = STAND_INS.find((x) => x.asks.test(source));
      if (!hit) return null;
      const found = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (found?.id.split("?")[0] !== hit.original) return found;
      return importer.split("?")[0] === hit.ours ? found : hit.ours;
    },
    transform(code, id) {
      const file = id.split("?")[0];
      return file.startsWith(`${core}ipc/mock`) && !file.includes(".test.") ? { code: invented(code), map: null } : null;
    },
  };
}
