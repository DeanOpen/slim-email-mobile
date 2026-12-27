import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@kit/button/button";
import { parseThemePalette, themeColors, themePaletteCss, type ThemePalette } from "@core/lib/themeColors";
import { css, PaneSheet } from "./parts";

const KEY = "comail.customColors";
const read = () => parseThemePalette(localStorage.getItem(KEY));

/** Puts someone's own colours over the theme. Kept on this device. */
export function applyColors(palette: ThemePalette = read()) {
  let style = document.getElementById("comail-custom-colors");
  if (!style) {
    style = document.createElement("style");
    style.id = "comail-custom-colors";
    document.head.append(style);
  }
  style.textContent = themePaletteCss(palette);
}

export const changedColors = () => Object.values(read()).reduce((n, mode) => n + Object.keys(mode).length, 0);

export function ColorsSheet({ dark, onClose }: { dark: boolean; onClose: () => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const [palette, setPalette] = useState(read);
  const mode = dark ? "carbon" : "snow";
  useEffect(() => {
    applyColors(palette);
    localStorage.setItem(KEY, JSON.stringify(palette));
  }, [palette]);
  const mine = palette[mode];
  return (
    <PaneSheet title={t("settings:customColors.title")} onClose={onClose}>
      <p className={css.note} style={{ padding: 0 }}>{t(dark ? "settings:customColors.darkHint" : "settings:customColors.lightHint")}</p>
      <div className={css.group}>
        {themeColors.map((c) => {
          const name = t(`settings:customColors.roles.${c.id}`);
          const value = mine[c.id] ?? (dark ? c.dark : c.light);
          return (
            <div key={c.id} className={css.fact}>
              <label className={css.colorPick}>
                <span className={css.swatch}>
                  <span style={{ background: value, border: "1px solid var(--border-strong)" }} />
                  <input type="color" value={value} onChange={(e) => setPalette((p) => ({ ...p, [mode]: { ...p[mode], [c.id]: e.target.value.toLowerCase() } }))} />
                </span>
                {name}
              </label>
              {mine[c.id] && (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t("settings:customColors.resetOne", { color: name })}
                  onClick={() => setPalette((p) => {
                    const { [c.id]: _gone, ...rest } = p[mode];
                    return { ...p, [mode]: rest };
                  })}
                >
                  {t("settings:customColors.reset")}
                </Button>
              )}
            </div>
          );
        })}
      </div>
      {Object.keys(mine).length > 0 && <Button variant="secondary" onClick={() => setPalette((p) => ({ ...p, [mode]: {} }))}>{t("settings:customColors.resetAll")}</Button>}
    </PaneSheet>
  );
}
