import { isPermissionGranted as granted } from "@tauri-apps/plugin-notification";

export * from "@tauri-apps/plugin-notification";

/**
 * The notification plugin as the shared code sees it (`build/redirects.ts`). It
 * asks the system for permission when the first mail arrives and remembers a no
 * for as long as it runs. Failing instead leaves it unanswered: nothing is shown
 * now, and it looks again next time, after the person allowed it with a tap.
 */
export async function isPermissionGranted(): Promise<boolean> {
  if (await granted()) return true;
  throw new Error("Notifications are not allowed yet");
}
