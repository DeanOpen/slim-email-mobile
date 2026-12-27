import { create } from "zustand";

export type CalendarMode = "agenda" | "day" | "week" | "month";

/** What the open calendar shows, while its tab in the bottom bar is where that is changed. */
export const useCalendarView = create<{ mode: CalendarMode; modes: CalendarMode[] } | { mode: null }>(() => ({ mode: null }));
