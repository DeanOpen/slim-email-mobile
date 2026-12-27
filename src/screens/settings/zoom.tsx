import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Copy, ExternalLink } from "lucide-react";
import { call } from "@core/ipc/commands";
import type { Settings } from "@core/ipc/types";
import { queryClient } from "@core/queries/client";
import { useZoomStatus } from "@core/queries/meetings";
import { copyAndSay, openLink } from "../../native";
import { ActionRow, attempt, css, Group, LinkRow, save, TextRow } from "./parts";

/** Zoom isn't a mail account: it is connected here, once, for meetings. */
export function Zoom({ s }: { s: Settings }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data: status } = useZoomStatus();
  const [busy, setBusy] = useState(false);
  // Another client ID is another app, which needs its own connection.
  useEffect(() => void queryClient.invalidateQueries({ queryKey: ["zoomStatus"] }), [s.zoomClientId]);
  const run = async (command: "connect_zoom" | "disconnect_zoom") => {
    setBusy(true);
    await attempt(async () => queryClient.setQueryData(["zoomStatus"], await (command === "connect_zoom" ? call("connect_zoom", {}) : call("disconnect_zoom", {}))));
    setBusy(false);
  };
  const cancel = () => void call("cancel_oauth", {}).catch(() => {});
  return (
    <Group title={t("settings:oauth.zoom.title")} scope="shared" note={t(status?.builtIn ? "settings:oauth.zoom.ownAppHint" : "settings:oauth.zoom.ownAppNeeded")}>
      {/* Only when some app can answer it. */}
      {status?.configured && (
        <ActionRow
          label={t(status.connected ? "settings:oauth.zoom.connected" : "settings:oauth.zoom.title")}
          hint={t("settings:oauth.zoom.subtitle")}
          action={t(`settings:oauth.zoom.${status.connected ? "disconnect" : busy ? "cancel" : "connect"}`)}
          busy={busy && status.connected}
          onClick={status.connected ? () => void run("disconnect_zoom") : busy ? cancel : () => void run("connect_zoom")}
        />
      )}
      <TextRow code label={t("settings:oauth.zoom.clientId")} about={t("settings:oauth.zoom.clientIdHint")} value={s.zoomClientId} detail={s.zoomClientId || t("settings:oauth.notSetUp")} onSave={(x) => save({ zoomClientId: x.trim() })} />
      {status && <LinkRow icon={<Copy size={22} strokeWidth={1.75} />} label={t("settings:oauth.zoom.redirect")} hint={status.redirectUri} onClick={() => void copyAndSay(status.redirectUri, t("settings:oauth.zoom.copied"))} />}
      <LinkRow icon={<ExternalLink size={22} strokeWidth={1.75} />} label={t("settings:oauth.guide.openZoom")} onClick={() => openLink("https://marketplace.zoom.us/develop/create")} />
      <details className={css.more}>
        <summary className={css.row}>{t("settings:oauth.howTo")}</summary>
        <ol className={css.steps}>{(["z1", "z2", "z3", "z4"] as const).map((k) => <li key={k}>{t(`settings:oauth.guide.${k}`)}</li>)}</ol>
        <p className={css.note}>{t("settings:oauth.guide.zoomNote")}</p>
      </details>
    </Group>
  );
}
