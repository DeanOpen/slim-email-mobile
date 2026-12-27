import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Cloud, Mail, Zap } from "lucide-react";
import { Button } from "@kit/button/button";
import { Input } from "@kit/input/input";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import type { Account, AddPasswordAccountArgs } from "@core/ipc/types";
import { queryClient } from "@core/queries/client";
import { PasswordField } from "../../kit/password-field/password-field";
import { css as shared, LinkRow } from "../settings/parts";
import { useConnection } from "./connection";
import css from "./onboarding.module.css";
import "./strings";

type Servers = Pick<AddPasswordAccountArgs, "imapHost" | "imapPort" | "smtpHost" | "smtpPort">;
type PasswordProvider = "icloud" | "fastmail" | "other";
const SERVERS: Record<PasswordProvider, Servers> = {
  icloud: { imapHost: "imap.mail.me.com", imapPort: 993, smtpHost: "smtp.mail.me.com", smtpPort: 587 },
  fastmail: { imapHost: "imap.fastmail.com", imapPort: 993, smtpHost: "smtp.fastmail.com", smtpPort: 465 },
  other: { imapHost: "", imapPort: 993, smtpHost: "", smtpPort: 587 },
};

const GOOGLE = (
  <svg width={22} height={22} viewBox="0 0 24 24" aria-hidden>
    <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.57-5.17 3.57-8.81z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.9l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24z" />
    <path fill="#FBBC05" d="M5.29 14.29a7.2 7.2 0 0 1 0-4.58v-3.1H1.28a12 12 0 0 0 0 10.78l4.01-3.1z" />
    <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44A11.97 11.97 0 0 0 12 0 12 12 0 0 0 1.28 6.61l4.01 3.1C6.23 6.87 8.88 4.76 12 4.76z" />
  </svg>
);
const MICROSOFT = (
  <svg width={22} height={22} viewBox="0 0 24 24" aria-hidden>
    <path fill="#F25022" d="M1 1h10.5v10.5H1z" />
    <path fill="#7FBA00" d="M12.5 1H23v10.5H12.5z" />
    <path fill="#00A4EF" d="M1 12.5h10.5V23H1z" />
    <path fill="#FFB900" d="M12.5 12.5H23V23H12.5z" />
  </svg>
);

/** Pick a provider, then sign in. The commands are the app's real ones. */
export function AddAccount({ onAdded }: { onAdded: (account: Account) => void }) {
  const { t } = useTranslation("mobile");
  const [provider, setProvider] = useState<PasswordProvider | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState("");
  const server = useConnection((c) => (c.mode === "server" ? c.server : null));

  const added = async (account: Account) => {
    await queryClient.invalidateQueries({ queryKey: ["accounts"] });
    onAdded(account);
  };
  const oauth = async (id: "gmail" | "microsoft") => {
    setError("");
    setWaiting(true);
    try {
      await added(await call("start_oauth", { provider: id }));
    } catch (err) {
      const text = errorMessage(err);
      if (!/cancelled/i.test(text)) setError(text);
    } finally {
      setWaiting(false);
    }
  };

  const promise = <p className={css.plain}>{server ? t("onboarding.account.server", { name: server.name }) : t("onboarding.account.direct")}</p>;
  if (provider) return <PasswordForm key={provider} provider={provider} promise={promise} onBack={() => setProvider(null)} onAdded={added} />;

  const row = (icon: ReactNode, name: string, onClick: () => void, hint?: string) => <LinkRow icon={icon} label={t(`onboarding.account.${name}`)} hint={hint} onClick={onClick} />;
  return (
    <div className={css.stack}>
      {promise}
      {waiting ? (
        <div className={`${shared.group} ${shared.fact}`} role="status">
          <span>{t("onboarding.account.waiting")}</span>
          <Button type="button" variant="ghost" onClick={() => void call("cancel_oauth", {}).catch(() => {})}>{t("onboarding.account.cancel")}</Button>
        </div>
      ) : (
        <div className={shared.group}>
          {row(GOOGLE, "google", () => void oauth("gmail"))}
          {row(MICROSOFT, "microsoft", () => void oauth("microsoft"))}
          {row(<Cloud size={22} strokeWidth={1.75} />, "icloud", () => setProvider("icloud"))}
          {row(<Zap size={22} strokeWidth={1.75} />, "fastmail", () => setProvider("fastmail"))}
          {row(<Mail size={22} strokeWidth={1.75} />, "other", () => setProvider("other"), t("onboarding.account.otherHint"))}
        </div>
      )}
      {error && <p role="alert" className={shared.error}>{error}</p>}
    </div>
  );
}

function PasswordForm({
  provider, promise, onBack, onAdded,
}: { provider: PasswordProvider; promise: ReactNode; onBack: () => void; onAdded: (a: Account) => Promise<void> }) {
  const { t } = useTranslation("mobile");
  const [form, setForm] = useState({ email: "", name: "", password: "" });
  const [servers, setServers] = useState(SERVERS[provider]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const known = provider !== "other";
  const type = (patch: Partial<typeof form>) => {
    setForm({ ...form, ...patch });
    setError("");
  };
  const submit = async () => {
    const email = form.email.trim();
    if (!email.includes("@") || !form.password) return setError(t("onboarding.account.missing"));
    if (!servers.imapHost.trim() || !servers.smtpHost.trim()) return setError(t("onboarding.account.missingHost"));
    const args: AddPasswordAccountArgs = {
      ...servers,
      email,
      username: email,
      displayName: form.name.trim() || null,
      password: form.password,
      imapSecurity: servers.imapPort === 143 ? "starttls" : "tls",
    };
    setBusy(true);
    try {
      const test = await call("test_connection", { args });
      if (!test.ok) return setError(t("onboarding.account.failed", { detail: test.error ?? "" }));
      await onAdded(await call("add_account_password", { args }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const host = (which: "imap" | "smtp", label: string) => (
    <div className={css.ports}>
      <Input
        label={label}
        autoCapitalize="none"
        spellCheck={false}
        inputMode="url"
        placeholder={`${which}.example.com`}
        value={servers[`${which}Host`]}
        onChange={(e) => setServers({ ...servers, [`${which}Host`]: e.target.value })}
      />
      <Input
        label={t("onboarding.account.port")}
        inputMode="numeric"
        value={servers[`${which}Port`] || ""}
        onChange={(e) => setServers({ ...servers, [`${which}Port`]: Number(e.target.value.replace(/\D/g, "")) })}
      />
    </div>
  );
  return (
    <form
      className={css.stack}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <h2 className={shared.title} data-sub="">{t(`onboarding.account.${provider}`)}</h2>
      {promise}
      <Input label={t("onboarding.account.email")} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" value={form.email} onChange={(e) => type({ email: e.target.value })} />
      <PasswordField
        label={t(known ? "onboarding.account.appPassword" : "onboarding.account.password")}
        description={known ? t(`onboarding.account.${provider}Hint`) : undefined}
        messages={{ showPassword: t("onboarding.server.show"), hidePassword: t("onboarding.server.hide") }}
        autoComplete="current-password"
        value={form.password}
        onChange={(e) => type({ password: e.target.value })}
      />
      <Input label={t("onboarding.account.name")} description={t("onboarding.account.nameHint")} autoComplete="name" value={form.name} onChange={(e) => type({ name: e.target.value })} />
      {!known && host("imap", t("onboarding.account.incoming"))}
      {!known && host("smtp", t("onboarding.account.outgoing"))}
      {error && <p role="alert" className={shared.error}>{error}</p>}
      <div className={css.tight}>
        <Button type="submit" size="lg" loading={busy}>{t("onboarding.account.add")}</Button>
        <Button type="button" variant="ghost" onClick={onBack}>{t("onboarding.account.change")}</Button>
      </div>
    </form>
  );
}
