import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { appVersion } from "@core/ipc/updater";
import { useUi } from "@core/stores/ui";
import { LINKS, SUPPORT_EMAIL } from "../../links";
import { openLink } from "../../native";
import { Logo } from "../../ui/basics";
import { css, Group, LinkRow, PaneSheet } from "./parts";

type Link = keyof typeof LINKS;
const LEGAL = ["privacy", "terms"] as const satisfies Link[];
const APP = ["website", "whatsNew", "sourceCode", "reportProblem"] as const satisfies Link[];

export function AboutPage() {
  const { t } = useTranslation(["mobile", "settings"]);
  const write = () => useUi.getState().openComposer({ mode: "new", initial: { to: [{ name: null, email: SUPPORT_EMAIL }], cc: [], subject: "Slim Email", body: "" } });
  return (
    <>
      <Group title={t("mobile:about.legal")}>
        {LEGAL.filter((k) => LINKS[k]).map((k) => <LinkRow key={k} label={t(`mobile:about.${k}`)} onClick={() => openLink(LINKS[k])} />)}
        <Licences />
      </Group>
      <Group title={t("settings:about.section")}>
        {SUPPORT_EMAIL && <LinkRow label={t("mobile:about.support")} detail={SUPPORT_EMAIL} onClick={write} />}
        {APP.filter((k) => LINKS[k]).map((k) => <LinkRow key={k} label={t(`settings:about.${k}`)} onClick={() => openLink(LINKS[k])} />)}
      </Group>
      <Version />
    </>
  );
}

/** Made by `pnpm licences`: what the app is built with, and the terms each part asks to be shown with. */
interface Licences { parts: { name: string; version: string; licence: string; text: number | null }[]; texts: string[] }

function Licences() {
  const { t } = useTranslation("mobile");
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<Licences["parts"][number] | null>(null);
  const { data } = useQuery({
    queryKey: ["licences"],
    queryFn: async () => (await import("./licences.json")).default as Licences,
    enabled: open,
    staleTime: Infinity,
  });
  return (
    <>
      <LinkRow label={t("about.licences")} onClick={() => setOpen(true)} />
      {open && (
        <PaneSheet title={t("about.licences")} onClose={() => setOpen(false)}>
          <p>{t("about.own")}</p>
          <div className={css.group}>
            {data?.parts.map((p) => <LinkRow key={p.name + p.version} label={p.name} hint={p.licence} detail={p.version} onClick={() => setShown(p)} />)}
          </div>
        </PaneSheet>
      )}
      {shown && (
        <PaneSheet title={shown.name} onClose={() => setShown(null)}>
          <p className={css.licence}>{(shown.text != null && data?.texts[shown.text]) || shown.licence}</p>
        </PaneSheet>
      )}
    </>
  );
}

export function Version() {
  const [version, setVersion] = useState("");
  useEffect(() => {
    void appVersion().then(setVersion);
  }, []);
  return (
    <p className={css.about}>
      <Logo size={28} />
      <span>Slim Email {version}</span>
    </p>
  );
}
