import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, CalendarClock, CircleAlert, CloudOff, LoaderCircle, Send, WifiOff } from "lucide-react";
import { MOCK_MODE } from "@core/ipc/mock";
import type { MessageDetail } from "@core/ipc/types";
import { addressName } from "@core/lib/format";
import { dateLocale } from "@core/lib/dateLocale";
import { startOfDayMs } from "@core/lib/calendarGrid";
import { describeSendFailure } from "@core/lib/sendError";
import { useAccounts } from "@core/queries/hooks";
import { scheduledBadge } from "@core/lib/server";
import { useServerStatus } from "@core/queries/server";
import { useUi } from "@core/stores/ui";
import i18n from "@core/i18n";
import { Avatar } from "@kit/avatar/avatar";
import { Badge } from "@kit/badge/badge";
import { Button } from "@kit/button/button";
import { Skeleton } from "@kit/skeleton/skeleton";
import { EmptyState } from "../../kit/empty-state/empty-state";
import { openSettings } from "../../state/mobile";
import type { ScreenProps } from "../calendar";
import { IconAction } from "../calendar/bits";
import { clock } from "../calendar/dates";
import { usePane } from "../calendar/usePane";
import { cancelSend, retryNow, sendNow, signInAgain, useOutbox, type Group, type Waiting } from "./useOutbox";
import s from "../calendar/screen.module.css";
import css from "./outbox.module.css";

const GROUPS: Group[] = ["failed", "waiting", "sending", "scheduled"];

export function OutboxScreen({ onOpenThread, onCompose, onBack }: ScreenProps) {
  const { t } = useTranslation("mobile");
  const { ref, layout, fold } = usePane();
  const offline = useUi((s) => s.offline);
  const { items, isLoading, isError, refetch } = useOutbox();
  const { data: server } = useServerStatus();
  const unsent = server?.state !== "off" ? server?.waitingChanges ?? 0 : 0;

  useEffect(() => {
    if (MOCK_MODE) void import("./demo").then((d) => d.fillDemoOutbox());
  }, []);

  return (
    <section ref={ref} aria-label={t("outboxScreen.title")} className={s.screen} style={fold ? { paddingRight: `calc(100% - ${fold.left}px)` } : undefined}>
      <header className={s.bar} data-short={layout.short || undefined}>
        {onBack && <IconAction icon={ArrowLeft} label={t("back")} onClick={onBack} />}
        <h1 className={s.heading}>{t("outboxScreen.title")}</h1>
      </header>
      {offline && <p role="status" className={css.offline}><WifiOff size={18} strokeWidth={1.75} aria-hidden="true" />{t("outboxScreen.offline")}</p>}
      {unsent > 0 && <p role="status" className={css.offline}><CloudOff size={18} strokeWidth={1.75} aria-hidden="true" />{t("outboxScreen.changes", { count: unsent })}</p>}
      <div className={s.scroll}>
        {isError ? (
          <EmptyState
            icon={<CircleAlert size={24} strokeWidth={1.75} />}
            title={t("outboxScreen.loadFailed")}
            description={t("outboxScreen.loadFailedHint")}
            action={<Button type="button" onClick={() => void refetch()}>{t("retry")}</Button>}
          />
        ) : items.length === 0 ? (
          isLoading
            ? <Skeleton avatar lines={3} className={css.loading} label={t("outboxScreen.title")} />
            : <EmptyState icon={<Send size={24} strokeWidth={1.75} />} title={t("outboxScreen.emptyTitle")} description={t("outboxScreen.emptyBody")} />
        ) : (
          <div className={`${s.column} ${css.groups}`}>
            {GROUPS.map((group) => {
              const list = items.filter((i) => i.group === group);
              return list.length > 0 && (
                <section key={group}>
                  <h2 className={css.group}>{t(`outboxScreen.${group}Group`)}</h2>
                  <div className={css.cards}>
                    {list.map((item) => <Waits key={item.message.id} item={item} onOpenThread={onOpenThread} onCompose={onCompose} />)}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

function Waits({ item, onOpenThread, onCompose }: { item: Waiting } & Pick<ScreenProps, "onOpenThread" | "onCompose">) {
  const { t } = useTranslation("mobile");
  const { message: m, group } = item;
  const [busy, setBusy] = useState(false);
  const run = (work: (m: MessageDetail) => Promise<unknown>) => () => {
    setBusy(true);
    void work(m).finally(() => setBusy(false));
  };
  const subject = m.subject || t("outboxScreen.noSubject");
  // Handed to the server, outcome unknown: sending again could deliver it twice.
  const settled = m.sendState === "unconfirmed" || m.sendState === "accepted" || m.sendState === "may_still_send";
  const { data: accounts } = useAccounts();
  const account = accounts?.find((a) => a.id === m.accountId);
  const email = account?.email ?? "";
  // Trying again can't work until the account is signed in.
  const signedOut = group === "failed" && !settled && describeSendFailure(m.sendError).kind === "signInRefused";
  const byPassword = account?.authKind === "password";
  const leaving = m.sendState === "sending";
  const to = m.to.map(addressName).join(", ");
  return (
    <article className={css.card} aria-label={subject}>
      <button type="button" className={css.mail} onClick={() => onOpenThread(item.threadId)}>
        <Avatar name={to || "?"} size="lg" aria-hidden="true" />
        <span className={css.text}>
          <span className={css.to}>{to ? t("outboxScreen.to", { names: to }) : t("outboxScreen.noOne")}</span>
          <span className={css.subject}>{subject}</span>
          <span className={css.snippet}>{m.snippet}</span>
        </span>
      </button>
      <Status m={m} group={group} email={email} />
      {!leaving && (
        <div className={css.actions}>
          {settled ? (
            <Button type="button" variant="secondary" onClick={() => onOpenThread(item.threadId)}>{t("outboxScreen.open")}</Button>
          ) : (
            <>
              {signedOut && (byPassword ? (
                <Button type="button" onClick={() => openSettings("accounts")}>{t("common:reauthBanner.openSettings")}</Button>
              ) : (
                <Button type="button" loading={busy} onClick={run((x) => signInAgain(x, email))}>{t("outboxScreen.signInAgain")}</Button>
              ))}
              {!signedOut && group !== "sending" && (
                <Button type="button" variant={group === "failed" ? "primary" : "secondary"} disabled={busy} onClick={run(group === "failed" ? retryNow : sendNow)}>
                  {t(group === "failed" ? "outboxScreen.tryNow" : "outboxScreen.sendNow")}
                </Button>
              )}
              <Button type="button" variant="secondary" disabled={busy} onClick={() => onCompose(m.id)}>{t("outboxScreen.edit")}</Button>
              <Button type="button" variant="ghost" disabled={busy} aria-label={t("outboxScreen.cancelLabel", { subject })} onClick={run(cancelSend)}>{t("outboxScreen.cancel")}</Button>
            </>
          )}
        </div>
      )}
    </article>
  );
}

function Status({ m, group, email }: { m: MessageDetail; group: Group; email: string }) {
  const { t } = useTranslation(["mobile", "server"]);
  if (group === "failed") {
    const [title, body] = trouble(m, email);
    return (
      <div className={css.status}>
        <Badge tone="danger" icon={<CircleAlert />}>{title}</Badge>
        <p>{body}</p>
      </div>
    );
  }
  if (group === "sending") {
    return (
      <div className={css.status}>
        <Badge tone="info" icon={<LoaderCircle className={css.spin} />}>{t(m.sendState === "sending" ? "outboxScreen.sending" : "outboxScreen.soon")}</Badge>
      </div>
    );
  }
  if (group === "waiting") {
    const late = scheduledBadge("waiting", m.sendAt ?? 0, Date.now()) === "waitingLate";
    return (
      <div className={css.status}>
        <Badge tone="warning" icon={<CloudOff />}>{late ? t("outboxScreen.waitingGroup") : t("server:badge.waiting", { when: when(m.sendAt!) })}</Badge>
        <p>{t("outboxScreen.waitsHere")}</p>
      </div>
    );
  }
  return (
    <div className={css.status}>
      <Badge icon={<CalendarClock />}>{!m.sendAt ? t("outboxScreen.waiting") : m.sendFrom === "server" ? t("server:badge.scheduledServer", { when: when(m.sendAt) }) : t("outboxScreen.due", { when: when(m.sendAt) })}</Badge>
    </div>
  );
}

function trouble(m: MessageDetail, email: string): [string, string] {
  const t = i18n.t.bind(i18n);
  if (m.sendState === "unconfirmed") return [t("thread:sendUnconfirmedTitle"), t("thread:sendUnconfirmedHint")];
  if (m.sendState === "accepted") return [t("thread:sendAcceptedTitle"), t("thread:sendAcceptedHint")];
  if (m.sendState === "not_sent") return [t("server:notSent.badge"), t("server:notSent.body")];
  if (m.sendState === "may_still_send") return [t("server:maySend.title"), t("server:maySend.body")];
  const failure = describeSendFailure(m.sendError);
  const title = t("thread:sendFailedTitle");
  if (failure.kind === "adminDisabledSmtp") return [title, t("thread:sendError.smtpDisabledBody")];
  if (failure.kind === "signInRefused") return [title, t("mobile:outboxScreen.signIn", { email })];
  return [title, [failure.reason && `${failure.reason}.`, t("mobile:outboxScreen.retrying")].filter(Boolean).join(" ")];
}

/** "today at 8:00", "tomorrow at 8:00", "Tue, Dec 29 at 9:30". */
function when(ms: number): string {
  const time = clock(ms);
  const day = startOfDayMs(ms);
  const today = startOfDayMs(Date.now());
  if (day === today) return i18n.t("common:snoozeFmt.today", { time });
  if (day === startOfDayMs(today, 1)) return i18n.t("common:snoozeFmt.tomorrow", { time });
  const date = new Date(ms).toLocaleDateString(dateLocale(), { weekday: "short", month: "short", day: "numeric" });
  return i18n.t("common:snoozeFmt.dateAt", { date, time });
}
