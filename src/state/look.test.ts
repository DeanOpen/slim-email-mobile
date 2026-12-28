import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK, readLook, shownNav } from "./look";

describe("saved layout", () => {
  it("starts from the defaults when nothing or nonsense was stored", () => {
    for (const raw of [null, "", "not json", "null", "[]", '{"nav":5,"panes":"wide","density":"huge","size":400,"names":"yes"}']) expect(readLook(raw)).toEqual(DEFAULT_LOOK);
  });

  it("comes back as it was saved", () => {
    const look = {
      ...DEFAULT_LOOK, size: 90, names: true, widgetContent: false, density: "compact", lines: 2, pictures: false, labels: false, nav: ["calendar", "mail", "settings", "search"], hidden: ["search"],
      toolbar: ["archive", "forward"], composeWide: "rail", composePhone: "floating", sideBySide: false, swipeEmails: true, panes: { expanded: { list: 360, agenda: 300 }, "inner-medium": { list: 310 } },
    };
    expect(readLook(JSON.stringify(look))).toEqual(look);
  });

  it("shows labels for people who saved a layout before there was a choice", () => {
    expect(readLook('{"pictures":false}').labels).toBe(true);
  });

  it("never loses mail or settings, or an item added later", () => {
    const look = readLook('{"nav":["search","search","gone"],"hidden":["mail","settings","calendar"]}');
    expect(look.nav).toEqual(["search", "mail", "calendar", "settings"]);
    expect(shownNav(look)).toEqual(["search", "mail", "settings"]);
  });

  it("drops sizes that aren't widths", () => {
    expect(readLook('{"panes":{"medium":{"list":"wide","agenda":300,"other":1},"huge":{"list":1}}}').panes).toEqual({ medium: { agenda: 300 } });
  });

  it("keeps an empty toolbar empty", () => {
    expect(readLook('{"toolbar":[]}').toolbar).toEqual([]);
  });
});
