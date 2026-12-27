import { afterEach, expect, test } from "vitest";
import { setDateFormat } from "@core/lib/dateLocale";
import { clock12, dayAndTime, soonLabel } from "./when";

const now = new Date(2026, 11, 27, 10).getTime();
const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 5).getTime();

afterEach(() => void setDateFormat({}));

test("24-hour by default, even where the region writes AM and PM", () => {
  setDateFormat({ region: "en-US" });
  expect(clock12()).toBe(false);
  expect(soonLabel(at(27, 19), now)).toContain("19:05");
  expect(soonLabel(at(28, 0), now)).toContain("00:05");
  expect(dayAndTime(at(29, 19))).toContain("19:05");
});

test("12-hour when the setting asks for it", () => {
  setDateFormat({ region: "en-US", hourCycle: "h12" });
  expect(clock12()).toBe(true);
  expect(soonLabel(at(27, 19), now)).toMatch(/7:05\sPM/);
  expect(dayAndTime(at(29, 19))).toMatch(/7:05\sPM/);
});
