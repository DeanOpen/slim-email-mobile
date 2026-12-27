import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@kit/button/button";
import { useAccounts } from "@core/queries/hooks";
import { dateLocale } from "@core/lib/dateLocale";
import { ChipGroup } from "../../kit/chip-group/chip-group";
import { notify, type NotifyStatus, type Show } from "../../native/notifications";
import { serverClient } from "../../state/server";
import { sendTest, subscribe, useUnable } from "../../state/subscription";
import { attempt, css, Fact, Group, LinkRow, PaneSheet, PickRow, say, ToggleRow, ActionRow, useBusy } from "./parts";

type Linked = NotifyStatus["servers"][number];

const SHOWS: Show[] = ["full", "sender", "none"];

/** How this device hears from the person's own server, and what it may say on the lock screen. */
export function ServerNotifications() {
  const { t } = useTranslation("mobile");
  const cache = useQueryClient();
  // The connection changes by itself, so it is looked at while the page is open.
  const { data: status } = useQuery({ queryKey: ["notifyStatus"], queryFn: notify.status, refetchInterval: 3000, staleTime: 0, retry: false });
  const again = () => cache.invalidateQueries({ queryKey: ["notifyStatus"] });
  const [asking, setAsking] = useState<"battery" | "local" | null>(null);
  const unable = useUnable((s) => s.ids);
  if (!status) return null;
  const client = serverClient();
  if (client && unable.includes(client.id)) {
    return (
      <Group title={client.name} scope="device">
        <Fact label={t("notify.connection")} hint={t("notify.unableHint")} value={t("notify.state.unable")} />
      </Group>
    );
  }

  const ask = async () => {
    const what = asking;
    setAsking(null);
    await attempt(what === "battery" ? notify.askBattery : notify.askLocalNetwork);
    await again();
  };
  const late = !status.stay || !status.battery;
  return (
    <>
      {status.servers.map((server) => (
        <LinkedServer key={server.id} server={server} allowed={status.allowed} again={again} onLocal={() => setAsking("local")} />
      ))}
      <Group title={t("notify.device")} scope="device" note={late ? t(status.stay ? "notify.lateAsleep" : "notify.lateOff") : undefined}>
        <ToggleRow label={t("notify.stay")} hint={t("notify.stayHint")} on={status.stay} onChange={(stay) => void attempt(() => notify.setOptions({ stay })).then(again)} />
        {status.stay && !status.battery && <ActionRow label={t("notify.battery")} hint={t("notify.batteryHint")} action={t("settings.notifications.ask")} onClick={() => setAsking("battery")} />}
        <LinkRow label={t("notify.system")} hint={t("notify.systemHint")} onClick={() => void attempt(notify.openSettings)} />
      </Group>
      {asking && (
        <PaneSheet title={t(`notify.${asking}`)} onClose={() => setAsking(null)}>
          <p>{t(`notify.${asking}Why`)}</p>
          <Button size="lg" onClick={() => void ask()}>{t("notify.continue")}</Button>
        </PaneSheet>
      )}
    </>
  );
}

function LinkedServer({ server, allowed, again, onLocal }: { server: Linked; allowed: boolean; again: () => Promise<void>; onLocal: () => void }) {
  const { t } = useTranslation("mobile");
  const { data: accounts = [] } = useAccounts();
  const [testing, test] = useBusy();
  const [saving, change] = useBusy();
  // Shown at once; the server has the last word.
  const [choice, setChoice] = useState({ show: server.show, announced: server.announced });
  useEffect(() => {
    if (!saving) setChoice({ show: server.show, announced: server.announced });
  }, [saving, server.show, server.announced]);

  const client = serverClient();
  const mine = client?.id === server.id ? client : null;
  const pick = (patch: Partial<typeof choice>) => {
    const next = { ...choice, ...patch };
    setChoice(next);
    if (mine) void change(async () => {
      await subscribe(mine, next, accounts);
      await again();
    });
  };
  const all = accounts.map((a) => String(a.id));
  const seen = server.lastContact > 0 ? t("notify.last", { time: when(server.lastContact) }) : undefined;
  return (
    <Group title={server.name} scope="device">
      <Fact label={t("notify.connection")} hint={seen} value={t(`notify.state.${allowed ? server.state : "blocked"}`)} />
      {allowed && server.state === "local" && <ActionRow label={t("notify.local")} hint={t("notify.localHint")} action={t("settings.notifications.ask")} onClick={onLocal} />}
      <PickRow label={t("notify.show")} value={choice.show} options={SHOWS.map((x): [Show, string] => [x, t(`notify.shows.${x}`)])} onChange={(show) => pick({ show })} />
      {accounts.length > 1 && (
        <div className={css.block}>
          <p className={css.fieldLabel}>{t("notify.accounts")}</p>
          <ChipGroup
            label={t("notify.accounts")}
            multiple
            options={accounts.map((a) => ({ value: String(a.id), label: a.email }))}
            value={choice.announced?.map(String) ?? all}
            // All of them means also those added later.
            onValueChange={(ids) => pick({ announced: ids.length === all.length ? null : ids.map(Number) })}
          />
        </div>
      )}
      {mine && allowed && (
        <div className={css.block}>
          <Button variant="secondary" className={css.wide} loading={testing} onClick={() => void test(() => sendTest(mine)).then((ok) => ok && say(t("notify.tested")))}>{t("notify.test")}</Button>
        </div>
      )}
    </Group>
  );
}

function when(at: number) {
  const today = new Date(at).toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat(dateLocale(), today ? { timeStyle: "short" } : { dateStyle: "medium", timeStyle: "short" }).format(at);
}
