import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { Button } from "@kit/button/button";
import { Input } from "@kit/input/input";
import { call } from "@core/ipc/commands";
import type { Account, Calendar, ContactServer, Settings } from "@core/ipc/types";
import { hostOf, reusableLogin } from "@core/lib/carddav";
import { relativeTime } from "@core/lib/format";
import { queryClient } from "@core/queries/client";
import { stuckChangeText, useStuckChanges } from "@core/queries/meetings";
import { useCalendarLogins, useCalendars, useContactServers, useSetCalendarColor, useSetDefaultCalendar } from "@core/queries/hooks";
import { PasswordField } from "../../kit/password-field/password-field";
import { useShownAccounts } from "./accounts";
import { NATIVE } from "../../native/notifications";
import { ActionRow, Col, Cols, ConfirmButton, css, Fact, Group, LinkRow, Note, PaneSheet, PickRow, save, say, Swatches, ToggleRow, useBusy } from "./parts";

const refresh = (...keys: string[]) => keys.forEach((key) => void queryClient.invalidateQueries({ queryKey: [key] }));
const refreshCalendars = () => refresh("calendars", "events", "calendarLogins");
const refreshContacts = () => refresh("contactServers", "contactCard");

export function MeetingRow({ s }: { s: Settings }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const lead = [...new Set([0, 5, 10, 15, 30, s.meetingNotifyLeadMinutes])].sort((a, b) => a - b);
  return (
    <PickRow
      label={t("mobile:settings.notifications.meetings")}
      hint={NATIVE && s.meetingNotifyLeadMinutes > 0 ? t("mobile:notify.meetingLate") : undefined}
      value={s.meetingNotifyLeadMinutes}
      options={lead.map((n): [number, string] => [n, n === 0 ? t("settings:meetingReminder.off") : t("settings:meetingReminder.minutes", { count: n })])}
      onChange={(meetingNotifyLeadMinutes) => save({ meetingNotifyLeadMinutes })}
    />
  );
}

export function CalendarPage({ s }: { s: Settings }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const accounts = useShownAccounts();
  const { data: calendars } = useCalendars();
  const { data: servers } = useContactServers();
  const { data: stuck } = useStuckChanges();
  const [dav, setDav] = useState<{ kind: "calendar" | "contacts"; account: Account } | null>(null);
  return (
    <>
      <Cols>
        <Col>
          <Group title={t("settings:groups.calendarView")} scope="shared">
            <PickRow
              label={t("settings:calendarWeekStart.label")}
              value={s.calendarWeekStart}
              options={[["monday", t("settings:calendarWeekStart.monday")], ["sunday", t("settings:calendarWeekStart.sunday")]]}
              onChange={(calendarWeekStart) => save({ calendarWeekStart })}
            />
            <MeetingRow s={s} />
          </Group>
          {stuck?.map((x) => <Note key={x.id}>{stuckChangeText(x)}</Note>)}
          {accounts?.map((a) => <AccountCalendars key={a.id} account={a} calendars={(calendars ?? []).filter((c) => c.accountId === a.id)} onServer={() => setDav({ kind: "calendar", account: a })} />)}
        </Col>
        <Col>
          {accounts?.map((a) => <AccountContacts key={a.id} account={a} server={servers?.find((x) => x.accountId === a.id)} onServer={() => setDav({ kind: "contacts", account: a })} />)}
          <Note>{t("mobile:set.calendar.contactsHint")}</Note>
        </Col>
      </Cols>
      {dav && (
        <PaneSheet title={t(dav.kind === "calendar" ? "mobile:set.calendar.server" : "mobile:set.calendar.books")} onClose={() => setDav(null)}>
          <DavForm {...dav} onClose={() => setDav(null)} />
        </PaneSheet>
      )}
    </>
  );
}

function AccountCalendars({ account, calendars, onServer }: { account: Account; calendars: Calendar[]; onServer: () => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const [busy, run] = useBusy();
  const [open, setOpen] = useState<number | null>(null);
  const shown = calendars.find((c) => c.id === open);
  const oauth = account.provider === "gmail" ? "google" : account.provider === "microsoft" ? "microsoft" : null;
  return (
    <Group title={t("mobile:set.calendar.of", { email: account.email })} scope="shared">
      {calendars.map((c) => (
        <LinkRow
          key={c.id}
          icon={<span className={css.dot} style={{ background: c.color ?? "var(--accent)" }} />}
          label={c.displayName ?? c.url}
          detail={c.isDefault ? t("settings:calendar.default") : c.enabled ? undefined : t("mobile:set.calendar.hidden")}
          onClick={() => setOpen(c.id)}
        />
      ))}
      {calendars.length > 0 && (
        <ActionRow label={t("mobile:set.calendar.sync")} action={t("settings:calendar.syncNow")} busy={busy} onClick={() => void run(async () => {
          await call("calendar_sync_now", { accountId: account.id });
          refreshCalendars();
          say(t("settings:calendar.synced"));
        })} />
      )}
      {calendars.length === 0 && oauth && (
        <ActionRow
          label={t(oauth === "google" ? "mobile:set.calendar.google" : "mobile:set.calendar.microsoft")}
          hint={t("mobile:set.calendar.consent")}
          action={t("settings:calendar.connect")}
          busy={busy}
          onClick={() => void run(async () => {
            await call("connect_calendar", { args: { accountId: account.id, kind: oauth } });
            refreshCalendars();
            say(t("settings:calendar.connected"));
          })}
        />
      )}
      {calendars.length === 0 && <LinkRow tone="accent" icon={<Plus size={22} strokeWidth={1.75} />} label={t("mobile:set.calendar.server")} onClick={onServer} />}
      {calendars.length > 0 && (
        <div className={css.block}>
          <ConfirmButton label={t("mobile:set.calendar.disconnect")} confirm={t("mobile:set.calendar.disconnectSure")} onConfirm={() => void run(async () => {
            await call("disconnect_calendar", { accountId: account.id });
            refreshCalendars();
            say(t("settings:calendar.disconnected"));
          })} />
        </div>
      )}
      {shown && (
        <PaneSheet title={shown.displayName ?? shown.url} onClose={() => setOpen(null)}>
          <CalendarForm calendar={shown} />
        </PaneSheet>
      )}
    </Group>
  );
}

/** Each change applies at once, like the switches on the page behind it. */
function CalendarForm({ calendar: c }: { calendar: Calendar }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const color = useSetCalendarColor();
  const first = useSetDefaultCalendar();
  const [busy, run] = useBusy();
  return (
    <div className={css.form}>
      <div className={css.group}>
        <ToggleRow label={t("mobile:set.calendar.show")} on={c.enabled} onChange={(enabled) => void run(async () => {
          await call("set_calendar_enabled", { calendarId: c.id, enabled });
          refreshCalendars();
        })} />
        {c.isDefault
          ? <Fact label={t("mobile:set.calendar.forNew")} value={t("settings:calendar.default")} />
          : !c.readOnly && <ActionRow label={t("mobile:set.calendar.forNew")} action={t("settings:calendar.makeDefault")} busy={first.isPending || busy} onClick={() => first.mutate({ calendarId: c.id })} />}
        {c.lastSyncedAt != null && <Fact label={t("mobile:settings.server.lastSync")} value={relativeTime(c.lastSyncedAt)} />}
      </div>
      <Swatches bare label={t("settings:labels.colorLabel")} value={c.color} auto={t("mobile:set.standard")} onChange={(next) => color.mutate({ calendarId: c.id, color: next })} />
    </div>
  );
}

function AccountContacts({ account, server, onServer }: { account: Account; server?: ContactServer; onServer: () => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const [busy, run] = useBusy();
  return (
    <Group title={t("mobile:set.calendar.contactsOf", { email: account.email })} scope="shared">
      {server?.addressBooks.map((b) => (
        <ToggleRow
          key={b.id}
          label={b.displayName ?? b.url}
          hint={t("settings:contacts.cardCount", { count: b.cardCount })}
          on={b.enabled}
          onChange={(enabled) => void run(async () => {
            await call("set_address_book_enabled", { addressBookId: b.id, enabled });
            refreshContacts();
          })}
        />
      ))}
      {server ? (
        <>
          <ActionRow
            label={hostOf(server.baseUrl) ?? server.baseUrl}
            hint={server.lastError ? t(/auth|401/i.test(server.lastError) ? "settings:contacts.needsReauth" : "settings:contacts.failed", { error: server.lastError })
              : server.lastSyncedAt ? t("settings:contacts.syncedAt", { when: relativeTime(server.lastSyncedAt) }) : t("settings:contacts.notSynced")}
            action={t("settings:contacts.syncNow")}
            busy={busy}
            onClick={() => void run(async () => {
              await call("contacts_sync_now", { accountId: account.id });
              refreshContacts();
              say(t("settings:contacts.syncStarted"));
            })}
          />
          <div className={css.block}>
            <ConfirmButton label={t("mobile:set.calendar.contactsOff")} confirm={t("mobile:set.calendar.disconnectSure")} onConfirm={() => void run(async () => {
              await call("disconnect_contacts", { accountId: account.id });
              refreshContacts();
              say(t("settings:contacts.disconnected"));
            })} />
          </div>
        </>
      ) : <LinkRow tone="accent" icon={<Plus size={22} strokeWidth={1.75} />} label={t("mobile:set.calendar.books")} onClick={onServer} />}
    </Group>
  );
}

function DavForm({ kind, account, onClose }: { kind: "calendar" | "contacts"; account: Account; onClose: () => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data: logins } = useCalendarLogins(kind === "contacts");
  const [url, setUrl] = useState("");
  const [username, setUsername] = useState(account.email);
  const [password, setPassword] = useState("");
  const [reuse, setReuse] = useState(true);
  const [busy, run] = useBusy();
  const login = kind === "contacts" ? reusableLogin(url, logins ?? [], account.id) : null;
  const reused = login && reuse ? login : null;
  const plain = { autoCapitalize: "none", autoComplete: "off", spellCheck: false } as const;
  return (
    <form
      className={css.form}
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          if (kind === "calendar") {
            await call("connect_calendar", { args: { accountId: account.id, kind: "generic", url: url.trim(), username: username.trim(), password } });
            refreshCalendars();
            say(t("settings:calendar.connected"));
          } else {
            await call("connect_contacts", { args: { accountId: account.id, url: url.trim(), ...(reused ? { reuseCalendarAccountId: reused.accountId } : { username: username.trim(), password }) } });
            refreshContacts();
            say(t("settings:contacts.connected"));
          }
        }).then((ok) => ok && onClose());
      }}
    >
      <Input {...plain} inputMode="url" label={t("mobile:set.calendar.url")} placeholder={kind === "calendar" ? "https://caldav.fastmail.com" : "https://carddav.fastmail.com"} value={url} onChange={(e) => setUrl(e.target.value)} />
      {login && (
        <div className={css.group}>
          <ToggleRow label={t("mobile:set.calendar.reuse")} hint={t("settings:contacts.reuseLogin", { username: login.username, host: hostOf(login.origin) ?? "" })} on={reuse} onChange={setReuse} />
        </div>
      )}
      {!reused && (
        <>
          <Input {...plain} label={t("settings:calendar.username")} value={username} onChange={(e) => setUsername(e.target.value)} />
          <PasswordField label={t("settings:calendar.appPassword")} autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
        </>
      )}
      <Button type="submit" size="lg" loading={busy} disabled={!hostOf(url) || (!reused && (!username.trim() || !password))}>{t("settings:calendar.connect")}</Button>
    </form>
  );
}
