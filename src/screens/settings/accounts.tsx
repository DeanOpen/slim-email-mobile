import { useState } from "react";
import { useTranslation } from "react-i18next";
import { create } from "zustand";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@kit/button/button";
import i18n from "@core/i18n";
import { Avatar } from "@kit/avatar/avatar";
import { Input } from "@kit/input/input";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import type { Account, Settings } from "@core/ipc/types";
import { queryClient } from "@core/queries/client";
import { useAccounts } from "@core/queries/hooks";
import { useUi } from "@core/stores/ui";
import { save } from "./pages";
import { css, Group, LinkRow, Note, PaneSheet, ToggleRow } from "./parts";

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

export function AccountsPage({ s, onAdd }: { s: Settings; onAdd: () => void }) {
  const { t } = useTranslation("mobile");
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
      {(accounts?.length ?? 0) > 1 && (
        <Group title={t("settings.inbox.list")} scope="shared">
          <ToggleRow
            label={t("settings.accounts.markers")}
            hint={t("settings.accounts.markersHint")}
            on={s.showAccountBadges}
            onChange={(showAccountBadges) => save({ showAccountBadges })}
          />
        </Group>
      )}
      {open && (
        <PaneSheet title={open.email} onClose={() => setOpen(null)}>
          <AccountForm account={open} onClose={() => setOpen(null)} />
        </PaneSheet>
      )}
    </>
  );
}

function AccountForm({ account, onClose }: { account: Account; onClose: () => void }) {
  const { t } = useTranslation("mobile");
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
      {account.syncState === "needs_reauth" && account.authKind === "password" && <Note>{t("settings.accounts.refused")}</Note>}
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
