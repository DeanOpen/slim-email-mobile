import { DEMO, leaveDemo } from "../../demo/mode";
import { notify } from "../../native/notifications";
import { REAL, shell } from "../../native/shell";
import { serverClient } from "../../state/server";
import { unsubscribe } from "../../state/subscription";

/**
 * Signs this device out and removes everything the app keeps on it: mail,
 * files, keys and settings. Never through the commands that delete accounts or
 * labels, because those would delete them on the server as well.
 */
export async function eraseEverything() {
  if (DEMO) return leaveDemo();
  // While the server still knows this device, and before the engine forgets it.
  await unsubscribe(serverClient());
  await notify.removeServer();
  await notify.setReminders([]);
  if (REAL) {
    await shell("app_erase", {});
    const { invoke } = await import("@tauri-apps/api/core");
    // The home screen still shows subjects otherwise.
    await invoke("plugin:mail-widgets|update", { snapshot: "{}" }).catch(() => {});
  }
  localStorage.clear();
  sessionStorage.clear();
  location.reload();
}
