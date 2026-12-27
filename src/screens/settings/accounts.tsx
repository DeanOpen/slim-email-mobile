import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { create } from "zustand";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@kit/button/button";
import i18n from "@core/i18n";
import { Avatar } from "@kit/avatar/avatar";
import { Input } from "@kit/input/input";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import type { Account, Settings } from "@core/ipc/types";
import { accountColor, accountShortName } from "@core/lib/format";
import { syncNowAndRefresh, useManualSyncBusy } from "@core/lib/syncNow";
import { queryClient } from "@core/queries/client";
import { useAccounts } from "@core/queries/hooks";
import { updateSettings } from "@core/queries/settings";
import { useUi } from "@core/stores/ui";
import { ActionRow, complain, css, Fact, Group, LinkRow, Note, PaneSheet, PickRow, save, say, Segmented, Swatches, TextRow, ToggleRow, useBusy } from "./parts";

const UNDO_MS = 6000;

/** Accounts taken off the list whose removal can still be undone. */
const useRemoving = create<{ ids: number[] }>(() => ({ ids: [] }));

/** Removal deletes this device's copy of the mail, so it only runs once the
 *  Undo is gone. Closing the app before that keeps the account. */
function removeAccount(a: Account) {
  const ui = useUi.getState();
  const restore = () => useRemoving.setState((s) => ({ ids: s.ids.filter((id) => id !== a.id) }));
  useRemoving.setState((s) => ({ ids: [...s.ids, a.id] }));
  const timer = setTimeout(() => {
    ui.dismissToast(toast);
    if (useUi.getState().accountFilter === a.id) useUi.getState().setAccountFilter(null);
    void call("remove_account", { accountId: a.id })
      .then(() => queryClient.invalidateQueries())
      .catch((err) => ui.pushToast({ kind: "error", message: errorMessage(err) }))
      .finally(restore);
  }, UNDO_MS);
  const toast = ui.pushToast({
    kind: "info",
    message: i18n.t("mobile:settings.accounts.removed", { email: a.email }),
    actionLabel: i18n.t("mobile:undo"),
    onAction: () => {
      clearTimeout(timer);
      restore();
    },
    durationMs: UNDO_MS,
  });
}

/** Connected accounts, without those on their way out. */
export function useShownAccounts() {
  const { data } = useAccounts();
  const removing = useRemoving((s) => s.ids);
  return data?.filter((a) => !removing.includes(a.id));
}

const PROVIDER: Record<Account["provider"], string> = { imap: "IMAP", gmail: "Google", microsoft: "Microsoft", emayler: "Emayler" };

function LinkGroup({ onApps }: { onApps: () => void }) {
  const { t } = useTranslation("mobile");
  return (
    <Group title={t("set.accounts.signIn")}>
      <LinkRow label={t("settings.page.apps")} hint={t("set.accounts.appsHint")} onClick={onApps} />
    </Group>
  );
}

export function AccountsPage({ s, onAdd, onApps }: { s: Settings; onAdd: () => void; onApps: () => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const accounts = useShownAccounts();
  const [open, setOpen] = useState<Account | null>(null);
  const status = (a: Account) => t(`settings.accounts.${a.syncState === "idle" ? "ok" : a.syncState}`);
  return (
    <>
      <Group title={t("settings.page.accounts")} scope="shared">
        {accounts?.map((a) => (
          <LinkRow
            key={a.id}
            icon={<Avatar name={a.displayName || a.email} />}
            label={a.email}
            hint={`${PROVIDER[a.provider]}, ${status(a).toLocaleLowerCase()}`}
            onClick={() => setOpen(a)}
          />
        ))}
        <LinkRow tone="accent" icon={<Plus size={22} strokeWidth={1.75} />} label={t("settings.page.addAccount")} onClick={onAdd} />
      </Group>
      <Group title={t("set.accounts.markers")} scope="shared" note={t("set.accounts.markersHint")}>
        <ToggleRow label={t("settings.accounts.markers")} hint={t("settings.accounts.markersHint")} on={s.showAccountBadges} onChange={(showAccountBadges) => save({ showAccountBadges })} />
        {s.showAccountBadges && (
          <Segmented<Settings["accountMarker"]>
            label={t("settings:accounts.marker")}
            value={s.accountMarker}
            options={[["label", t("settings:accounts.markerLabel")], ["ring", t("settings:accounts.markerRing")], ["stripe", t("settings:accounts.markerStripe")]]}
            onChange={(accountMarker) => save({ accountMarker })}
          />
        )}
      </Group>
      <LinkGroup onApps={onApps} />
      {open && (
        <PaneSheet title={open.email} onClose={() => setOpen(null)}>
          <AccountForm s={s} account={open} onClose={() => setOpen(null)} />
        </PaneSheet>
      )}
    </>
  );
}

/** Stores one account's entry in a per-account setting; an empty one goes away. */
function saveFor(key: "accountColors" | "accountShortNames" | "accountThemes", id: number, value: string | null) {
  void updateSettings((cur) => {
    const { [String(id)]: _old, ...rest } = cur[key] as Record<string, string>;
    return { [key]: value ? { ...rest, [id]: value } : rest };
  });
}

/** Stored only after the mail provider has accepted it. Mail and drafts stay. */
function NewPassword({ account }: { account: Account }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const store = async () => {
    if (!password || busy) return;
    setBusy(true);
    setError("");
    try {
      await call("set_account_password", { accountId: account.id, password });
      setPassword("");
      await queryClient.invalidateQueries({ queryKey: ["accounts"] });
      say(t("settings:accounts.passwordSaved"));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {account.syncState === "needs_reauth" && <Note>{t("settings.accounts.refused")}</Note>}
      <div className={css.inline}>
        <Input
          label={t("settings:accounts.passwordNew")}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            void store();
          }}
        />
        <Button type="button" loading={busy} disabled={!password} onClick={() => void store()}>{t("settings.accounts.save")}</Button>
      </div>
      {error && <p role="alert" className={css.error}>{error}</p>}
    </>
  );
}

function AccountForm({ s, account, onClose }: { s: Settings; account: Account; onClose: () => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const syncing = useManualSyncBusy(account.id);
  const background = useUi((u) => u.syncStatuses[account.id]?.background);
  const { data: photos } = useQuery({ queryKey: ["orgPhotos", account.id], queryFn: () => call("org_photos_status", { accountId: account.id }), enabled: account.provider === "microsoft" });
  const [allowing, allow] = useBusy();
  const id = String(account.id);
  const [name, setName] = useState(account.displayName ?? "");
  const [error, setError] = useState("");
  const run = async (work: () => Promise<unknown>) => {
    try {
      await work();
      await queryClient.invalidateQueries({ queryKey: ["accounts"] });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  return (
    <form
      className={css.column}
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => call("set_account_display_name", { accountId: account.id, name }));
      }}
    >
      <div className={css.inline}>
        <Input label={t("settings.accounts.name")} value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} />
        <Button type="submit" disabled={name.trim() === (account.displayName ?? "")}>{t("settings.accounts.save")}</Button>
      </div>
      {error && <p role="alert" className={css.error}>{error}</p>}
      {account.syncState === "needs_reauth" && account.authKind === "oauth2" && (
        <Button type="button" variant="secondary" onClick={() => void run(() => call("reauth_account", { accountId: account.id }))}>{t("settings.accounts.signIn")}</Button>
      )}
      {account.authKind === "password" && <NewPassword account={account} />}
      <div className={css.group}>
        <ActionRow
          label={t("set.accounts.sync")}
          hint={background ? t("settings:sync.progress", { done: background.done.toLocaleString(), total: background.total.toLocaleString() }) + `, ${t(`settings:sync.phase.${background.phase}`).toLocaleLowerCase()}` : t(`settings.accounts.${account.syncState === "idle" ? "ok" : account.syncState}`)}
          action={t("settings:sync.syncNow")}
          busy={syncing}
          onClick={() => void syncNowAndRefresh(account.id).then(() => say(t("settings:sync.syncComplete", { email: account.email })), (err) => complain(t("settings:sync.syncFailed", { email: account.email, detail: errorMessage(err) })))}
        />
        <TextRow label={t("settings:accounts.shortName")} about={t("settings:accounts.nameHint")} placeholder={accountShortName(account)} value={s.accountShortNames[id] ?? ""} detail={accountShortName(account, s.accountShortNames)} onSave={(x) => saveFor("accountShortNames", account.id, x)} />
        <PickRow
          label={t("settings:accounts.themeLabel")}
          hint={t("set.accounts.themeHint")}
          value={s.accountThemes[id] ?? ""}
          options={[["", t("settings:accounts.themeInherit")], ["snow", t("settings:theme.light")], ["carbon", t("settings:theme.dark")], ["system", t("settings:theme.system")]]}
          onChange={(x) => saveFor("accountThemes", account.id, x)}
        />
        <Swatches label={t("settings:accounts.colorLabel")} value={s.accountColors[id] ?? accountColor(account)} auto={s.accountColors[id] ? t("settings:accounts.colorAuto") : undefined} onChange={(x) => saveFor("accountColors", account.id, x)} />
        {photos && photos !== "unavailable" && (photos === "on"
          ? <Fact label={t("settings:accounts.orgPhotos")} hint={t("settings:accounts.orgPhotosOn")} value={t("settings:accounts.orgPhotosAllowed")} />
          : <ActionRow label={t("settings:accounts.orgPhotos")} hint={t("settings:accounts.orgPhotosOff")} action={t("settings:accounts.orgPhotosAllow")} busy={allowing} onClick={() => void allow(async () => {
              await call("allow_org_photos", { accountId: account.id });
              await queryClient.invalidateQueries({ queryKey: ["orgPhotos", account.id] });
            })} />)}
      </div>
      <div>
      <Button
        type="button"
        variant="danger"
        className={css.wide}
        onClick={() => {
          onClose();
          removeAccount(account);
        }}
      >
        <Trash2 size={20} strokeWidth={1.75} aria-hidden />
        {t("settings.accounts.remove")}
      </Button>
      <p className={css.note}>{t("settings.accounts.removeHint")}</p>
      </div>
    </form>
  );
}
