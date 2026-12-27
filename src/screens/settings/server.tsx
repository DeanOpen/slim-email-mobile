import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Laptop, LogOut, Plus, QrCode, Server, Smartphone, Tablet } from "lucide-react";
import { Button } from "@kit/button/button";
import i18n from "@core/i18n";
import { useUi } from "@core/stores/ui";
import { serverClient } from "../../state/server";
import { unsubscribe } from "../../state/subscription";
import { useConnection } from "../onboarding/connection";
import { LinkHelp } from "../onboarding/LinkHelp";
import shown from "../onboarding/onboarding.module.css";
import { IconButton } from "../../ui/basics";
import { complain, css, Group, LinkRow, Note, PaneSheet, PickRow } from "./parts";

function undoable(message: string, undo: () => void) {
  useUi.getState().pushToast({ kind: "info", message, actionLabel: i18n.t("mobile:undo"), onAction: undo, durationMs: 6000 });
}

export function ServerPage({ onConnect }: { onConnect: () => void }) {
  const { t } = useTranslation("mobile");
  const [adding, setAdding] = useState(false);
  const { mode, server, devices, offlineDays, set } = useConnection();
  if (mode !== "server" || !server) {
    return (
      <>
        <section className={css.card}>
          <div className={css.lead}>
            <Smartphone size={24} strokeWidth={1.75} aria-hidden />
            <div>
              <h2>{t("settings.server.directTitle")}</h2>
              <p>{t("settings.server.directBody")}</p>
            </div>
          </div>
          <ul className={css.facts}>
            {["fact1", "fact2", "fact3"].map((k) => <li key={k}>{t(`settings.server.${k}`)}</li>)}
          </ul>
          <Button size="lg" className={css.wide} onClick={onConnect}>{t("settings.server.connect")}</Button>
        </section>
        <div className={css.group}><LinkHelp row /></div>
        <Note>{t("settings.server.preview")}</Note>
        <Note>{t("set.server.apps")}</Note>
      </>
    );
  }
  const fact = (label: string, value: string) => (
    <div className={css.fact}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
  const device = (Icon: typeof Laptop, name: string, seen: string, onSignOut?: () => void) => (
    <div key={name} className={css.fact}>
      <span className={css.rowIcon} aria-hidden><Icon size={22} strokeWidth={1.75} /></span>
      <span className={css.words}>
        <span>{name}</span>
        <span className={css.hint}>{seen}</span>
      </span>
      {onSignOut && <IconButton icon={LogOut} label={t("settings.server.signOutDevice", { name })} onClick={onSignOut} />}
    </div>
  );
  return (
    <>
      <Note>{t("settings.server.preview")}</Note>
      <section className={css.group}>
        <div className={`${css.block} ${css.lead}`}>
          <Server size={24} strokeWidth={1.75} aria-hidden />
          <div>
            <h2>{t("settings.server.connected", { name: server.name })}</h2>
            <p>{t("settings.server.signedIn", { user: server.user })}</p>
            <p>{t("settings.server.safety")}</p>
          </div>
        </div>
        <dl className={css.dl}>
          {fact(t("settings.server.identity"), t(server.fingerprint ? "settings.server.byCode" : "settings.server.byHttps"))}
          {fact(t("settings.server.lastSync"), t("settings.server.justNow"))}
          {fact(t("settings.server.waiting"), t("settings.server.nothing"))}
        </dl>
        <div className={css.block}>
          <Button variant="secondary" className={css.wide} onClick={() => useUi.getState().pushToast({ kind: "info", message: t("settings.server.synced") })}>{t("settings.server.syncNow")}</Button>
        </div>
      </section>
      <Group title={t("settings.server.offline")} scope="device" note={t("settings.server.offlineHint")}>
        <PickRow
          label={t("settings.server.offline")}
          value={offlineDays}
          options={[30, 90, 180, 365].map((n): [number, string] => [n, n === 365 ? t("settings.server.year") : t("settings.server.days", { n })])}
          onChange={(n) => set({ offlineDays: n })}
        />
      </Group>
      <Group title={t("settings.server.devices")}>
        {device(Smartphone, t("settings.server.thisDevice"), t("settings.server.justNow"))}
        {devices.map((d) => {
          const name = t(`settings.server.${d.kind}`);
          return device(d.kind === "desktop" ? Laptop : Tablet, name, t(`settings.server.${d.kind}Seen`), () => {
            set({ devices: devices.filter((x) => x.id !== d.id) });
            undoable(t("settings.server.signedOut", { name }), () => set({ devices }));
          });
        })}
        <LinkRow tone="accent" icon={<Plus size={22} strokeWidth={1.75} />} label={t("settings.server.addDevice")} onClick={() => setAdding(true)} />
        <LinkHelp row />
      </Group>
      <Note>{t("set.server.apps")}</Note>
      {adding && (
        <PaneSheet title={t("settings.server.addDevice")} onClose={() => setAdding(false)}>
          <p className={shown.plain}>{t("settings.server.addDeviceText")}</p>
          <div className={shown.viewfinder}>
            <div>
              <QrCode size={48} strokeWidth={1.25} aria-hidden />
              <p>{t("settings.server.addDevicePreview")}</p>
            </div>
          </div>
        </PaneSheet>
      )}
      <Group title={t("settings.server.thisDevice")} scope="device">
        <LinkRow
          tone="danger"
          icon={<LogOut size={22} strokeWidth={1.75} />}
          label={t("settings.server.disconnect")}
          hint={t("settings.server.disconnectHint")}
          onClick={() => {
            void unsubscribe(serverClient()).catch(complain);
            set({ mode: "direct", server: null });
            undoable(t("settings.server.disconnected"), () => set({ mode: "server", server }));
          }}
        />
      </Group>
    </>
  );
}
