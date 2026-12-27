import { showInboxTab } from "../state/actions";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronRight, CloudOff, Pin } from "lucide-react";
import { serverTrouble } from "@core/lib/server";
import { useServerStatus } from "@core/queries/server";
import { useUi } from "@core/stores/ui";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import { addressName, relativeTime } from "@core/lib/format";
import type { Bundle } from "@core/lib/listItems";
import { bundleRowTargets } from "@core/keyboard/hoverTarget";
import { queryClient } from "@core/queries/client";
import { useAccounts, useUnreadCounts } from "@core/queries/hooks";
import { openSettings } from "../state/mobile";
import { cx, TextButton } from "../ui/basics";
import { pictureColumn, pictureSize, type RowLook } from "./RowText";

/** Accounts or this device signed out, a server that stays away, no connection: said once, above the list. */
export function Alerts() {
  const { t } = useTranslation();
  const statuses = useUi((s) => s.syncStatuses);
  const offline = useUi((s) => s.offline);
  const { data: accounts } = useAccounts();
  const [waiting, setWaiting] = useState<number | null>(null);
  const out = (accounts ?? []).filter((a) => (statuses[a.id]?.state ?? a.syncState) === "needs_reauth");
  const { data: server } = useServerStatus();
  const [now, setNow] = useState(Date.now);
  const away = server?.state === "offline";
  useEffect(() => {
    if (!away) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, [away]);
  const found = serverTrouble(server, now);
  // Without a connection the server can't answer either: one message is enough.
  const trouble = offline && found === "offline" ? null : found;
  if (out.length === 0 && !offline && !trouble) return null;

  const signIn = async (accountId: number, email: string) => {
    if (waiting === accountId) return void call("cancel_oauth", {}).catch(() => {});
    setWaiting(accountId);
    const say = useUi.getState().pushToast;
    try {
      await call("reauth_account", { accountId });
      await queryClient.invalidateQueries({ queryKey: ["accounts"] });
      say({ kind: "info", message: t("settings:sync.reauthDone", { email }) });
    } catch (err) {
      const detail = errorMessage(err);
      if (!detail.includes("sign-in cancelled")) say({ kind: "error", message: t("settings:sync.reauthFailed", { email, detail }) });
    } finally {
      setWaiting(null);
    }
  };
  return (
    <div role="status" className="flex shrink-0 flex-col gap-2 px-3 pb-2">
      {offline && (
        <p className="flex items-center gap-3 rounded-2xl bg-bg2 px-4 py-2.5 text-sm">
          <CloudOff size={18} strokeWidth={1.75} className="shrink-0 text-muted" aria-hidden />
          {t("mobile:offline")}
        </p>
      )}
      {trouble && (
        <div className={cx("flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl py-1.5 pr-1.5 pl-4", trouble === "offline" ? "bg-bg2" : "bg-danger/10")}>
          <p className="min-w-40 flex-1 text-sm break-words">
            {trouble === "offline"
              ? `${t("server:status.offline")} · ${server?.lastSyncAt == null ? t("server:status.never") : t("server:status.lastSync", { when: relativeTime(server.lastSyncAt) })}`
              : trouble === "signed_out" ? t("server:status.signed_out") : t(`server:toast.${trouble}`)}
          </p>
          <TextButton onClick={() => openSettings("sync")}>{t(trouble === "signed_out" ? "mobile:onboarding.server.signIn" : "server:toast.open")}</TextButton>
        </div>
      )}
      {out.map((a) => {
        const provider = t(`settings:accounts.provider.${a.provider}`);
        return (
          <div key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-danger/10 py-1.5 pr-1.5 pl-4">
            <p className="min-w-40 flex-1 text-sm break-words">{t("common:reauthBanner.message", { email: a.email })}</p>
            {a.authKind === "password" ? (
              <TextButton onClick={() => openSettings("accounts")}>{t("common:reauthBanner.openSettings")}</TextButton>
            ) : (
              <TextButton disabled={waiting != null && waiting !== a.id} onClick={() => void signIn(a.id, a.email)}>
                {waiting === a.id ? t("mobile:cancelSignIn") : t("common:reauthBanner.action", { provider })}
              </TextButton>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Another tab as one row of the list: who wrote there last, and how much is unread. */
export function BundleRow({ bundle, look, self, expanded }: { bundle: Bundle; look: RowLook; self: Set<string>; expanded?: boolean }) {
  const size = pictureSize(look);
  const senders = [...new Set(bundle.threads.map((th) => {
    const who = th.participants.find((p) => !self.has(p.email.toLowerCase())) ?? th.participants[0];
    return who ? addressName(who) : "";
  }).filter(Boolean))].slice(0, 5).join(", ");
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return (
    <li className="relative">
      {bundle.unread && <span aria-hidden className="absolute top-1/2 left-1.5 -mt-1 size-2 rounded-full bg-accent" />}
      <button
        type="button"
        aria-expanded={expanded}
        data-bundle={bundle.key}
        data-bundle-threads={bundleRowTargets(bundle)}
        onClick={() => (expanded === undefined ? showInboxTab(bundle) : useUi.getState().toggleBundle(bundle.key))}
        className={cx("flex w-full items-center text-left active:bg-bg2 over:bg-over", look.density === "compact" ? "py-1.5" : "py-3")}
      >
        <span className="flex shrink-0 justify-end pr-3" style={{ width: pictureColumn(look) }} aria-hidden>
          <span className="grid place-items-center rounded-full" style={{ width: size, height: size, background: `color-mix(in oklab, ${bundle.color ?? "var(--accent)"} 15%, var(--surface))` }}>
            <span className="size-3 rounded-full" style={{ background: bundle.color ?? "var(--accent)" }} />
          </span>
        </span>
        <span className="min-w-0 flex-1 pr-2">
          <span className="flex items-baseline gap-2">
            <span className={cx("truncate", bundle.unread ? "font-medium" : "text-soft")}>{bundle.name}</span>
            {!!bundle.count && <span className="shrink-0 text-xs text-muted tabular-nums">{bundle.count}</span>}
            <span className="ml-auto shrink-0 text-xs text-muted tabular-nums">{relativeTime(bundle.threads[0].lastMessageAt)}</span>
          </span>
          <span className="block truncate text-sm text-muted">{senders}</span>
        </span>
        <Chevron size={18} strokeWidth={1.75} className="mr-3 shrink-0 text-muted" aria-hidden />
      </button>
    </li>
  );
}

export function BundleMore({ bundle, look }: { bundle: Bundle; look: RowLook }) {
  const { t } = useTranslation();
  return (
    <li>
      <button type="button" onClick={() => showInboxTab(bundle)} className="min-h-12 w-full pr-4 text-left text-sm font-medium text-accent active:bg-bg2 over:bg-over" style={{ paddingLeft: pictureColumn(look) }}>
        {t("inbox:bundle.showAll", { name: bundle.name })}
      </button>
    </li>
  );
}

/** Mail set aside stays out of the inbox, one tap away at its end. */
export function AsideRow() {
  const { t } = useTranslation();
  const inbox = useUi((s) => s.view === "inbox" && s.labelFilter == null && s.folderFilter == null);
  const { data: counts } = useUnreadCounts(useUi((s) => s.accountFilter), inbox);
  const count = counts?.views.aside ?? 0;
  if (!inbox || count === 0) return null;
  return (
    <div className="px-3 pb-4">
      <button type="button" onClick={() => useUi.getState().setView("aside")} className="flex min-h-12 w-full items-center gap-3 rounded-2xl bg-bg2 px-4 text-left over:bg-bg3">
        <Pin size={20} strokeWidth={1.75} className="text-soft" aria-hidden />
        <span className="flex-1">{t("common:view.aside")}</span>
        <span className="text-sm text-muted tabular-nums">{count}</span>
      </button>
    </div>
  );
}
