import { useState } from "react";
import { useTranslation } from "react-i18next";
import { RefreshCw, Settings2 } from "lucide-react";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import { normalizeHex, tint } from "@core/components/calendar/calendarColor";
import { queryClient } from "@core/queries/client";
import { useAccounts, useCalendars } from "@core/queries/hooks";
import { HIDDEN_LOCAL_CALENDAR, useUi } from "@core/stores/ui";
import { Button } from "@kit/button/button";
import { Switch } from "@kit/switch/switch";
import type { Rect } from "../../layout/layout";
import { openSettings } from "../../state/mobile";
import { PaneSheet } from "./PaneSheet";
import c from "./calendar.module.css";

/** Which calendars show here. Hiding one doesn't stop it syncing. */
export function Calendars({ region, onClose }: { region: Rect; onClose: () => void }) {
  const { t } = useTranslation("mobile");
  const { data: accounts } = useAccounts();
  const { data: calendars } = useCalendars();
  const hidden = useUi((u) => u.calendarHidden);
  const [busy, setBusy] = useState(false);
  const shown = (calendars ?? []).filter((x) => x.enabled);
  const groups = (accounts ?? []).map((a) => ({ account: a, list: shown.filter((x) => x.accountId === a.id) })).filter((g) => g.list.length > 0);

  const toggle = (id: number, on: boolean) => {
    const { calendarHidden, set } = useUi.getState();
    set({ calendarHidden: on ? calendarHidden.filter((x) => x !== id) : [...calendarHidden, id] });
  };
  const sync = async () => {
    setBusy(true);
    try {
      await call("calendar_sync_now", { accountId: null });
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["events"] }), queryClient.invalidateQueries({ queryKey: ["calendars"] })]);
    } catch (err) {
      useUi.getState().pushToast({ kind: "error", message: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };
  const row = (id: number, name: string, colour: string) => (
    <label key={id} className={c.switch}>
      <span className={c.calendar}><i aria-hidden="true" style={{ background: colour }} /><span>{name}</span></span>
      <Switch aria-label={name} checked={!hidden.includes(id)} onCheckedChange={(on) => toggle(id, on)} />
    </label>
  );

  return (
    <PaneSheet title={t("calendar:calendars")} region={region} onClose={onClose}>
      {(close) => (
        <div className={c.calendars}>
          {groups.map(({ account, list }) => (
            <section key={account.id} aria-label={account.email}>
              {groups.length > 1 && <h3>{account.email}</h3>}
              {list.map((x) => row(x.id, x.displayName ?? x.url, tint(normalizeHex(x.color))))}
            </section>
          ))}
          <section>{row(HIDDEN_LOCAL_CALENDAR, t("calendar:invitesLocal"), "var(--accent)")}</section>
          <div className={c.confirm}>
            <Button type="button" variant="ghost" onClick={() => { close(); openSettings("calendar"); }}>
              <Settings2 size={18} strokeWidth={1.75} aria-hidden="true" />
              {t("calendarScreen.settings")}
            </Button>
            <Button type="button" variant="secondary" loading={busy} onClick={() => void sync()}>
              <RefreshCw size={18} strokeWidth={1.75} aria-hidden="true" />
              {t("calendarScreen.sync")}
            </Button>
          </div>
        </div>
      )}
    </PaneSheet>
  );
}
