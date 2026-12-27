import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@kit/button/button";
import { Input } from "@kit/input/input";
import { useAccounts } from "@core/queries/hooks";
import { dateLocale } from "@core/lib/dateLocale";
import { ChipGroup } from "../../kit/chip-group/chip-group";
import { notify, type NotifyStatus, type Show } from "../../native/notifications";
import { serverClient } from "../../state/server";
import { RELAY, sendTest, subscribe, useRelay, useUnable } from "../../state/subscription";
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
  // The connection and the battery only matter to a server that is reached straight.
  const direct = !status.servers.length || status.servers.some((x) => !x.relay);
  return (
    <>
      {status.servers.map((server) => (
        <LinkedServer key={server.id} server={server} allowed={status.allowed} google={status.google} again={again} onLocal={() => setAsking("local")} />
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

function LinkedServer({ server, allowed, google, again, onLocal }: { server: Linked; allowed: boolean; google: boolean; again: () => Promise<void>; onLocal: () => void }) {
  const { t } = useTranslation("mobile");
  const { data: accounts = [] } = useAccounts();
  const [testing, test] = useBusy();
  const [saving, change] = useBusy();
  // Shown at once; the server has the last word.
  const [choice, setChoice] = useState({ show: server.show, announced: server.announced, relay: server.relay });
  useEffect(() => {
    if (!saving) setChoice({ show: server.show, announced: server.announced, relay: server.relay });
  }, [saving, server.show, server.announced, server.relay]);

  const client = serverClient();
  const mine = client?.id === server.id ? client : null;
  const pick = async (patch: Partial<typeof choice>) => {
    if (!mine) return false;
    const next = { ...choice, ...patch };
    // Another way is only shown once it works.
    if (!("relay" in patch)) setChoice(next);
    const ok = await change(() => subscribe(mine, next, accounts));
    await again();
    return ok;
  };
  const all = accounts.map((a) => String(a.id));
  const seen = server.lastContact > 0 ? t("notify.last", { time: when(server.lastContact) }) : undefined;
  return (
    <Group title={server.name} scope="device">
      <Fact label={t("notify.connection")} hint={seen} value={t(`notify.state.${allowed ? server.state : "blocked"}`)} />
      {allowed && server.state === "local" && <ActionRow label={t("notify.local")} hint={t("notify.localHint")} action={t("settings.notifications.ask")} onClick={onLocal} />}
      {mine && (choice.relay || (google && mine.key)) && <Way relay={choice.relay} saving={saving} onPick={(relay) => pick({ relay })} />}
      <PickRow label={t("notify.show")} value={choice.show} options={SHOWS.map((x): [Show, string] => [x, t(`notify.shows.${x}`)])} onChange={(show) => void pick({ show })} />
      {accounts.length > 1 && (
        <div className={css.block}>
          <p className={css.fieldLabel}>{t("notify.accounts")}</p>
          <ChipGroup
            label={t("notify.accounts")}
            multiple
            options={accounts.map((a) => ({ value: String(a.id), label: a.email }))}
            value={choice.announced?.map(String) ?? all}
            // All of them means also those added later.
            onValueChange={(ids) => void pick({ announced: ids.length === all.length ? null : ids.map(Number) })}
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
