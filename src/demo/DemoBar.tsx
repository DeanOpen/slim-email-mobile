import { useTranslation } from "react-i18next";
import { Button } from "@kit/button/button";
import { DEMO, leaveDemo } from "./mode";

/** Over every screen while the demo runs: what this is, and the way out. `app.css` gives it its room. */
export function DemoBar() {
  const { t } = useTranslation("mobile");
  if (!DEMO) return null;
  return (
    // An open sheet hides everything else from screen readers, except what has aria-live.
    <div role="region" aria-live="off" aria-label={t("demo.name")} className="demo-bar">
      <p><b>{t("demo.name")}</b> <span>{t("demo.about")}</span></p>
      <Button variant="ghost" size="sm" onClick={leaveDemo}>{t("demo.exit")}</Button>
    </div>
  );
}
