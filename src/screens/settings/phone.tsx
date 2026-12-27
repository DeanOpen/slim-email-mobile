import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccounts, useLabels, useSettings, useSplits } from "@core/queries/hooks";
import { ChipGroup } from "../../kit/chip-group/chip-group";
import { HOLDS, notify, type NotifyStatus, type Scope, type Show } from "../../native/notifications";
import { openSettings } from "../../state/mobile";
import { announcedTabs, tabsGone, withTab } from "../../state/phoneChoice";
import { serverClient } from "../../state/server";
import { subscribe } from "../../state/subscription";
import { css, Group, LinkRow, Note, PickRow, say, ToggleRow, useBusy } from "./parts";
import { useTargets } from "./rules";

type Linked = NotifyStatus["servers"][number];
const pickOf = ({ show, announced, relay, scope, tabs }: Linked) => ({ show, announced, relay, scope, tabs });
const SHOWS: Show[] = ["full", "sender", "none"];
const SCOPES: Scope[] = ["shared", "important", "all", "tabs"];

/** What this phone asked its server for, and how to change it. Null while it isn't subscribed there. */
export function usePhone() {
  const cache = useQueryClient();
  const { data: accounts = [] } = useAccounts();
  const { data: status } = useQuery({ queryKey: ["notifyStatus"], queryFn: notify.status, enabled: HOLDS, staleTime: 0, retry: false });
  const [saving, change] = useBusy();
  const client = serverClient();
  const server = client ? status?.servers.find((x) => x.id === client.id) : undefined;
  // Shown at once; the server has the last word.
  const [ahead, setAhead] = useState<ReturnType<typeof pickOf> | null>(null);
  useEffect(() => {
    if (!saving) setAhead(null);
  }, [saving, server]);
  if (!client || !server) return null;
  const choice = ahead ?? pickOf(server);
  const pick = async (patch: Partial<typeof choice>) => {
    const next = { ...choice, ...patch };
    // Another way is only shown once it works.
    if (!("relay" in patch)) setAhead(next);
    const ok = await change(() => subscribe(client, next, accounts));
    await cache.invalidateQueries({ queryKey: ["notifyStatus"] });
    return ok;
  };
  return { client, choice, saving, pick, accounts };
}

/** Which mail this phone announces. Nothing here changes another device. */
export function ThisPhone() {
  const { t } = useTranslation(["mobile", "settings"]);
  const phone = usePhone();
  const { data: s } = useSettings();
  const { data: splits } = useSplits();
  const { data: labels } = useLabels();
  const targets = useTargets();
  if (!phone || !s || !splits || !labels) return null;
  const { choice, pick, accounts } = phone;
  const keys = targets.map(([key]) => key);
  const on = announcedTabs(choice, s, keys);
  const all = accounts.map((a) => String(a.id));
  const colorOf = (key: string) => {
    const id = Number(key.split(":")[1]);
    return key.startsWith("label:") ? labels.find((l) => l.id === id)?.color : splits.find((x) => x.id === id)?.color;
  };
  const toggle = (key: string, next: boolean) => {
    const changed = withTab(choice, s, keys, key, next);
    if (changed) void pick(changed);
    else say(t("notify.oneTab"));
  };
  return (
    <>
      {tabsGone(choice, keys) && <Note>{t("notify.fell")}</Note>}
      <Group title={t("notify.phone")} scope="device" note={t("notify.phoneNote")}>
        <PickRow
          label={t("settings:notificationScope.label")}
          hint={choice.scope !== "shared" ? undefined : s.notificationsEnabled ? t("notify.sharedNow", { what: t(`settings:notificationScope.${s.notificationScope}`) }) : t("notify.sharedOff")}
          value={choice.scope}
          options={SCOPES.map((x): [Scope, string] => [x, t(`notify.scopes.${x}`)])}
          onChange={(scope) => void pick({ scope, tabs: scope !== "tabs" ? [] : on.length ? on : ["important"] })}
        />
        {choice.scope === "tabs" && targets.map(([key, name]) => (
          <ToggleRow key={key} color={colorOf(key) ?? "var(--accent)"} label={name} on={on.includes(key)} onChange={(next) => toggle(key, next)} />
        ))}
        <LinkRow label={t("notify.people")} hint={t("notify.peopleHint")} onClick={() => openSettings("splits")} />
        {accounts.length > 1 && (
          <div className={css.block}>
            <p className={css.fieldLabel}>{t("notify.accounts")}</p>
            <ChipGroup
              label={t("notify.accounts")}
              multiple
              options={accounts.map((a) => ({ value: String(a.id), label: a.email }))}
              value={choice.announced?.map(String) ?? all}
              // All of them means also those added later.
              onValueChange={(ids) => (ids.length ? void pick({ announced: ids.length === all.length ? null : ids.map(Number) }) : say(t("notify.oneAccount")))}
            />
          </div>
        )}
        <PickRow label={t("notify.show")} value={choice.show} options={SHOWS.map((x): [Show, string] => [x, t(`notify.shows.${x}`)])} onChange={(show) => void pick({ show })} />
      </Group>
    </>
  );
}

/** Once, in the app: says it when the tabs this phone had chosen are gone. */
export function useTabsGone() {
  const { t } = useTranslation("mobile");
  const phone = usePhone();
  const { data: splits } = useSplits();
  const { data: labels } = useLabels();
  const keys = useTargets().map(([key]) => key);
  const gone = !!phone && !!splits && !!labels && tabsGone(phone.choice, keys);
  useEffect(() => {
    if (gone) say(t("notify.fell"));
  }, [gone, t]);
}

/** In the menu of an inbox tab. */
export function NotifyOnPhone({ tab }: { tab: string }) {
  const { t } = useTranslation("mobile");
  const phone = usePhone();
  const { data: s } = useSettings();
  const keys = useTargets().map(([key]) => key);
  if (!phone || !s || !keys.includes(tab)) return <p>{t("notify.notYet")}</p>;
  const toggle = (on: boolean) => {
    const changed = withTab(phone.choice, s, keys, tab, on);
    if (changed) void phone.pick(changed);
    else say(t("notify.oneTab"));
  };
  return (
    <div className={css.group}>
      <ToggleRow label={t("notify.onPhone")} hint={t("notify.onPhoneHint")} on={announcedTabs(phone.choice, s, keys).includes(tab)} onChange={toggle} />
    </div>
  );
}
