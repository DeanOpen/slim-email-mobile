import type { Settings } from "@core/ipc/types";
import { applyAccent } from "@core/lib/accent";
import { applyFont } from "@core/lib/font";
import { zoomPercent } from "@core/lib/zoom";
import { applyColors } from "./colors";

export const isDark = (theme: Settings["theme"]) =>
  theme === "carbon" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);

/** Puts accent, own colours, font, contrast and text size on the page. The app calls this once
 *  settings load and whenever the light or dark theme changes. */
export function applyAppearance(s: Settings) {
  const root = document.documentElement;
  applyAccent(s.accentColor, isDark(s.theme) ? "carbon" : "snow");
  applyColors();
  applyFont(s.fontFamily);
  root.toggleAttribute("data-higher-dark-contrast", s.higherDarkContrast);
  const zoom = zoomPercent(s.zoomPercent);
  // Every size is in rem, so this scales text and what holds it together.
  root.style.fontSize = zoom === 100 ? "" : `${zoom}%`;
}
