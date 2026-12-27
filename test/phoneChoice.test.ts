import { describe, expect, it } from "vitest";
import { announcedTabs, tabsGone, withTab } from "../src/state/phoneChoice";

const all = ["important", "split:3", "label:7", "other"];
const shared = { notificationsEnabled: true, notificationScope: "tabs" as const, notificationTabs: ["label:7", "split:99"] };

describe("which mail this phone announces", () => {
  it("follows the other devices only while it is told to", () => {
    expect(announcedTabs({ scope: "shared", tabs: [] }, shared, all)).toEqual(["label:7"]);
    expect(announcedTabs({ scope: "shared", tabs: [] }, { ...shared, notificationsEnabled: false }, all)).toEqual([]);
    expect(announcedTabs({ scope: "all", tabs: [] }, { ...shared, notificationsEnabled: false }, all)).toEqual(all);
    expect(announcedTabs({ scope: "important", tabs: [] }, shared, all)).toEqual(["important"]);
  });
  it("starts from what it announced before when one tab is switched", () => {
    expect(withTab({ scope: "shared", tabs: [] }, shared, all, "split:3", true)).toEqual({ scope: "tabs", tabs: ["split:3", "label:7"] });
    expect(withTab({ scope: "all", tabs: [] }, shared, all, "other", false)).toEqual({ scope: "tabs", tabs: ["important", "split:3", "label:7"] });
  });
  it("follows the other devices when all its tabs were deleted", () => {
    const choice = { scope: "tabs" as const, tabs: ["split:99"] };
    expect(tabsGone(choice, all)).toBe(true);
    expect(announcedTabs(choice, shared, all)).toEqual(["label:7"]);
    expect(tabsGone({ scope: "tabs", tabs: ["split:99", "other"] }, all)).toBe(false);
  });
  it("never becomes silent that way", () => {
    expect(withTab({ scope: "tabs", tabs: ["other", "split:99"] }, shared, all, "other", false)).toBeNull();
  });
});
