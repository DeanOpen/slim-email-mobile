import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Calendar } from "@kit/calendar/calendar";
import { startOfDayMs } from "@core/lib/calendarGrid";
import { dateLocale } from "@core/lib/dateLocale";
import type { Rect } from "../../layout/layout";
import { PaneSheet } from "./PaneSheet";
import c from "./calendar.module.css";

/** Jump to any day. */
export function DatePicker({ day, region, onPick, onClose }: { day: number; region: Rect; onPick: (day: number) => void; onClose: () => void }) {
  const { t } = useTranslation("mobile");
  const [value] = useState(() => new Date(day));
  return (
    <PaneSheet title={t("calendarScreen.chooseDate")} region={region} onClose={onClose}>
      {(close) => (
        <Calendar
          showToday
          value={value}
          locale={dateLocale()}
          className={c.picker}
          onChange={(date) => { onPick(startOfDayMs(date.getTime())); close(); }}
        />
      )}
    </PaneSheet>
  );
}
