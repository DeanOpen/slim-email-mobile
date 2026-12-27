import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LifeBuoy } from "lucide-react";
import { Button } from "@kit/button/button";
import { CopyButton } from "@kit/copy-button/copy-button";
import { css as shared, LinkRow, PaneSheet } from "../settings/parts";
import css from "./onboarding.module.css";
import "./strings";

/** The same command for each way of running the server. */
const COMMANDS = [
  ["compose", "docker compose exec slimmail slimmail-server link"],
  ["docker", "docker exec slimmail slimmail-server link"],
  ["plain", "slimmail-server link"],
] as const;

/** Every way in when the code can't be scanned. A row in Settings, a quiet button during setup. */
export function LinkHelp({ row }: { row?: boolean }) {
  const { t } = useTranslation("mobile");
  const [open, setOpen] = useState(false);
  const label = t("onboarding.link.title");
  return (
    <>
      {row
        ? <LinkRow icon={<LifeBuoy size={22} strokeWidth={1.75} />} label={label} onClick={() => setOpen(true)} />
        : <Button type="button" variant="ghost" aria-haspopup="dialog" onClick={() => setOpen(true)}>{label}</Button>}
      {open && (
        <PaneSheet title={label} onClose={() => setOpen(false)}>
          <section className={css.way}>
            <h3>{t("onboarding.link.device")}</h3>
            <p>{t("onboarding.link.deviceText")}</p>
          </section>
          <section className={css.way}>
            <h3>{t("onboarding.link.command")}</h3>
            <p>{t("onboarding.link.commandText")}</p>
            <ul className={shared.group}>
              {COMMANDS.map(([id, command]) => (
                <li key={id} className={css.command}>
                  <div>
                    <span>{t(`onboarding.link.${id}`)}</span>
                    <code>{command}</code>
                  </div>
                  <CopyButton iconOnly variant="plain" value={command} label={t("onboarding.link.copy", { name: t(`onboarding.link.${id}`) })} />
                </li>
              ))}
            </ul>
          </section>
          <section className={css.way}>
            <h3>{t("onboarding.link.login")}</h3>
            <p>{t("onboarding.link.loginText")}</p>
          </section>
        </PaneSheet>
      )}
    </>
  );
}
