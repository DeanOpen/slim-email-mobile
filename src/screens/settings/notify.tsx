import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@kit/button/button";
import { Input } from "@kit/input/input";
import { dateLocale } from "@core/lib/dateLocale";
import { notify, type NotifyStatus } from "../../native/notifications";
import { serverClient } from "../../state/server";
import { RELAY, sendTest, useRelay, useUnable } from "../../state/subscription";
import { attempt, css, Fact, Group, LinkRow, PaneSheet, PickRow, say, ToggleRow, ActionRow, useBusy } from "./parts";
import { ThisPhone, usePhone } from "./phone";

type Linked = NotifyStatus["servers"][number];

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
  // The connection and the battery only matter to a server that is reached straight.
  const direct = !status.servers.length || status.servers.some((x) => !x.relay);
  return (
    <>
      <ThisPhone />
      {status.servers.map((server) => (
        <LinkedServer key={server.id} server={server} allowed={status.allowed} google={status.google} onLocal={() => setAsking("local")} />
      ))}
      <Group title={t("notify.device")} scope="device" note={direct && late ? t(status.stay ? "notify.lateAsleep" : "notify.lateOff") : undefined}>
        {direct && <ToggleRow label={t("notify.stay")} hint={t("notify.stayHint")} on={status.stay} onChange={(stay) => void attempt(() => notify.setOptions({ stay })).then(again)} />}
        {direct && status.stay && !status.battery && <ActionRow label={t("notify.battery")} hint={t("notify.batteryHint")} action={t("settings.notifications.ask")} onClick={() => setAsking("battery")} />}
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

function LinkedServer({ server, allowed, google, onLocal }: { server: Linked; allowed: boolean; google: boolean; onLocal: () => void }) {
  const { t } = useTranslation("mobile");
  const [testing, test] = useBusy();
  const phone = usePhone();
  const mine = phone?.client.id === server.id ? phone : null;
  const seen = server.lastContact > 0 ? t("notify.last", { time: when(server.lastContact) }) : undefined;
  return (
    <Group title={server.name} scope="device">
      <Fact label={t("notify.connection")} hint={seen} value={t(`notify.state.${allowed ? server.state : "blocked"}`)} />
      {allowed && server.state === "local" && <ActionRow label={t("notify.local")} hint={t("notify.localHint")} action={t("settings.notifications.ask")} onClick={onLocal} />}
      {mine && (mine.choice.relay || (google && mine.client.key)) && <Way relay={mine.choice.relay} saving={mine.saving} onPick={(relay) => mine.pick({ relay })} />}
      {mine && allowed && (
        <div className={css.block}>
          <Button variant="secondary" className={css.wide} loading={testing} onClick={() => void test(() => sendTest(mine.client)).then((ok) => ok && say(t("notify.tested")))}>{t("notify.test")}</Button>
        </div>
      )}
    </Group>
  );
}

/** Long enough that it isn't a passing trouble. */
const TROUBLE = 3 * 3_600_000;

/** Straight from the server, or through a relay and Google. */
function Way({ relay, saving, onPick }: { relay: string | null; saving: boolean; onPick: (relay: string | null) => Promise<boolean> }) {
  const { t } = useTranslation("mobile");
  const { failingSince, error } = useRelay();
  const [address, setAddress] = useState<string | null>(null);
  const failing = failingSince != null && Date.now() - failingSince > TROUBLE;
  const direct = () => void onPick(null).then((ok) => ok && say(t("notify.nowDirect")));
  return (
    <>
      <PickRow
        label={t("notify.way")}
        value={relay ? "relay" : "direct"}
        options={[["direct", t("notify.ways.direct")], ["relay", t("notify.ways.relay")]]}
        onChange={(way) => (way === "relay" ? setAddress(relay ?? RELAY) : relay && direct())}
      />
      {relay && <LinkRow label={t("notify.relay")} detail={relay.replace("https://", "")} onClick={() => setAddress(relay)} />}
      {relay && (error || failing) && (
        <ActionRow
          label={t("notify.relayTrouble")}
          hint={error ?? t("notify.relayFailing", { time: when(failingSince ?? 0) })}
          action={t("notify.goDirect")}
          busy={saving}
          onClick={direct}
        />
      )}
      {address != null && (
        <PaneSheet title={t("notify.ways.relay")} onClose={() => setAddress(null)}>
          <p>{t("notify.relayWhy")}</p>
          <form
            className={css.form}
            onSubmit={(e) => {
              e.preventDefault();
              void onPick(address.trim() || RELAY).then((ok) => ok && setAddress(null));
            }}
          >
            <Input
              label={t("notify.relay")} description={t("notify.relayOwn")} value={address} inputMode="url" autoCapitalize="none" autoComplete="off" spellCheck={false}
              onChange={(e) => setAddress(e.target.value)}
            />
            <Button type="submit" size="lg" loading={saving}>{t("notify.continue")}</Button>
          </form>
        </PaneSheet>
      )}
    </>
  );
}

function when(at: number) {
  const today = new Date(at).toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat(dateLocale(), today ? { timeStyle: "short" } : { dateStyle: "medium", timeStyle: "short" }).format(at);
}
