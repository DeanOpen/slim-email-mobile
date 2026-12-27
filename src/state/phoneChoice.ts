import type { Settings } from "@core/ipc/types";
import type { Scope } from "../native/notifications";

/** Which mail this phone announces. Only "shared" follows the setting of all devices. */
export interface PhoneChoice { scope: Scope; tabs: string[] }
type Shared = Pick<Settings, "notificationsEnabled" | "notificationScope" | "notificationTabs">;

/** All its chosen tabs were deleted. The server then follows the shared setting, and so does what is shown. */
export const tabsGone = (choice: PhoneChoice, all: string[]) => choice.scope === "tabs" && !choice.tabs.some((key) => all.includes(key));

/** The tabs whose mail this phone announces now, out of all there are. */
export function announcedTabs(choice: PhoneChoice, shared: Shared, all: string[]): string[] {
  const own = choice.scope !== "shared" && !tabsGone(choice, all);
  if (!own && !shared.notificationsEnabled) return [];
  const scope = own ? choice.scope : shared.notificationScope;
  if (scope === "all") return all;
  if (scope === "important") return all.filter((key) => key === "important");
  const tabs = own ? choice.tabs : shared.notificationTabs;
  return all.filter((key) => tabs.includes(key));
}

/** One tab switched on or off, from whatever was announced before. Null when that would leave none: silence is never made this way. */
export function withTab(choice: PhoneChoice, shared: Shared, all: string[], key: string, on: boolean): PhoneChoice | null {
  const now = announcedTabs(choice, shared, all);
  const tabs = all.filter((k) => (k === key ? on : now.includes(k)));
  return tabs.length ? { scope: "tabs", tabs } : null;
}
