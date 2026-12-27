import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Cloud, ExternalLink, Mail, Zap } from "lucide-react";
import { Button } from "@kit/button/button";
import { Input } from "@kit/input/input";
import { call } from "@core/ipc/commands";
import { errorMessage, parseError } from "@core/ipc/errors";
import { entraAppUrl } from "@core/lib/entraApp";
import type { Account, AddPasswordAccountArgs } from "@core/ipc/types";
import { queryClient } from "@core/queries/client";
import { useSettings } from "@core/queries/hooks";
import { updateSettings } from "@core/queries/settings";
import { PasswordField } from "../../kit/password-field/password-field";
import { DEMO, leaveDemo } from "../../demo/mode";
import { useBackButton } from "../../input/useBackButton";
import { openLink } from "../../native";
import { MS_APP } from "../settings/apps";
import { css as shared, LinkRow } from "../settings/parts";
import { useConnection } from "./connection";
import { EmaylerLogo, GOOGLE, MICROSOFT } from "./logos";
import css from "./onboarding.module.css";

type Servers = Pick<AddPasswordAccountArgs, "imapHost" | "imapPort" | "smtpHost" | "smtpPort">;
type PasswordProvider = "gmail" | "icloud" | "fastmail" | "other";
const SERVERS: Record<PasswordProvider, Servers> = {
  gmail: { imapHost: "imap.gmail.com", imapPort: 993, smtpHost: "smtp.gmail.com", smtpPort: 465 },
  icloud: { imapHost: "imap.mail.me.com", imapPort: 993, smtpHost: "smtp.mail.me.com", smtpPort: 587 },
  fastmail: { imapHost: "imap.fastmail.com", imapPort: 993, smtpHost: "smtp.fastmail.com", smtpPort: 465 },
  other: { imapHost: "", imapPort: 993, smtpHost: "", smtpPort: 587 },
};

/** Pick a provider, then sign in. The commands are the app's real ones. */
export function AddAccount({ onAdded }: { onAdded: (account: Account) => void }) {
  const { t } = useTranslation(["mobile", "onboarding"]);
  const [provider, setProvider] = useState<PasswordProvider | "emayler" | "microsoft" | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState("");
  const { data: settings } = useSettings();
  const server = useConnection((c) => (c.mode === "server" ? c.server : null));

  useBackButton((provider ? 1 : 0) + (waiting ? 1 : 0), () => {
    // A sign-in under way in the browser is given up first.
    if (waiting) return void call("cancel_oauth", {}).catch(() => {});
    setError("");
    setProvider(null);
  });

  const added = async (account: Account) => {
    await queryClient.invalidateQueries({ queryKey: ["accounts"] });
    onAdded(account);
  };
  const oauth = async (id: "gmail" | "microsoft" | "emayler", signup = false) => {
    setError("");
    setWaiting(true);
    try {
      await added(await call("start_oauth", { provider: id, signup }));
    } catch (err) {
      // The engine's own words: what is shown is translated.
      const { message } = parseError(err);
      if (/cancelled/i.test(message)) return;
      const missing = /no OAuth app configured/i.test(message);
      // Without an app of one's own, Google takes an app password instead. Microsoft doesn't.
      if (missing && id === "gmail") return setProvider("gmail");
      if (id === "microsoft") setProvider("microsoft");
      if (!missing) setError(errorMessage(err));
    } finally {
      setWaiting(false);
    }
  };

  const promise = <p className={css.plain}>{server ? t("onboarding.account.server", { name: server.name }) : t("onboarding.account.direct")}</p>;
  const failed = error && <p role="alert" className={shared.error}>{error}</p>;
  const wait = (
    <div className={`${shared.group} ${shared.fact}`} role="status">
      <span>{t("onboarding.account.waiting")}</span>
      <Button type="button" variant="ghost" onClick={() => void call("cancel_oauth", {}).catch(() => {})}>{t("onboarding.account.cancel")}</Button>
    </div>
  );
  // A real password has no place in a demo.
  if (DEMO) {
    return (
      <div className={css.stack}>
        <p className={css.plain}>{t("demo.noAccounts")}</p>
        <Button size="lg" onClick={leaveDemo}>{t("demo.exit")}</Button>
      </div>
    );
  }
  if (provider === "emayler") {
    return (
      <div className={css.stack}>
        <h2 className={shared.title} data-sub="">Emayler</h2>
        <p className={css.plain}>{t("onboarding:emaylerDescription")}</p>
        {waiting ? wait : (
          <div className={css.tight}>
            <Button size="lg" onClick={() => void oauth("emayler", true)}>{t("onboarding:createEmaylerAccount")}</Button>
            <Button size="lg" variant="secondary" onClick={() => void oauth("emayler")}>{t("onboarding:signInWithEmayler")}</Button>
            <Button variant="ghost" onClick={() => setProvider(null)}>{t("onboarding.account.change")}</Button>
          </div>
        )}
        {failed}
      </div>
    );
  }
  if (provider === "microsoft") {
    return (
      <MicrosoftApp
        known={settings?.msClientId ?? ""}
        waiting={waiting && wait}
        failed={failed}
        onBack={() => {
          setError("");
          setProvider(null);
        }}
        onSignIn={async (id) => {
          if (await updateSettings({ msClientId: id })) await oauth("microsoft");
        }}
      />
    );
  }
  if (provider) return <PasswordForm key={provider} provider={provider} promise={promise} onBack={() => setProvider(null)} onAdded={added} />;

  const row = (icon: ReactNode, name: string, onClick: () => void, hint?: string) => <LinkRow icon={icon} label={t(`onboarding.account.${name}`)} hint={hint} onClick={onClick} />;
  return (
    <div className={css.stack}>
      {promise}
      {waiting ? (
        wait
      ) : (
        <div className={shared.group}>
          {row(GOOGLE, "google", () => void oauth("gmail"))}
          {row(MICROSOFT, "microsoft", () => void oauth("microsoft"))}
          {row(<EmaylerLogo />, "emayler", () => setProvider("emayler"))}
          {row(<Cloud size={22} strokeWidth={1.75} />, "icloud", () => setProvider("icloud"))}
          {row(<Zap size={22} strokeWidth={1.75} />, "fastmail", () => setProvider("fastmail"))}
          {row(<Mail size={22} strokeWidth={1.75} />, "other", () => setProvider("other"), t("onboarding.account.otherHint"))}
        </div>
      )}
      {failed}
    </div>
  );
}

/** Microsoft signs in only through a registered app, so its ID is asked for right here. */
function MicrosoftApp({
  known, waiting, failed, onBack, onSignIn,
}: { known: string; waiting: ReactNode; failed: ReactNode; onBack: () => void; onSignIn: (id: string) => Promise<void> }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const [id, setId] = useState(known);
  const own = entraAppUrl(id);
  const whole = own !== null;
  return (
    <form
      className={css.stack}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (whole) void onSignIn(id.trim());
      }}
    >
      <h2 className={shared.title} data-sub="">Microsoft</h2>
      <p className={css.plain}>{t("mobile:onboarding.account.microsoftHint")}</p>
      <Input label={t("mobile:onboarding.account.appId")} placeholder={MS_APP.example} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={id} onChange={(e) => setId(e.target.value)} />
      {failed}
      {waiting || (
        <div className={css.tight}>
          <Button type="submit" size="lg" disabled={!whole}>{t("mobile:onboarding.server.signIn")}</Button>
          <Button type="button" variant="ghost" onClick={onBack}>{t("mobile:onboarding.account.change")}</Button>
        </div>
      )}
      <div className={shared.group}>
        <LinkRow icon={<ExternalLink size={22} strokeWidth={1.75} />} label={t(own ? "settings:oauth.guide.openMsApp" : `settings:oauth.guide.${MS_APP.open}`)} onClick={() => openLink(own ?? MS_APP.url)} />
        <details className={shared.more}>
          <summary className={shared.row}>{t("settings:oauth.howTo")}</summary>
          <ol className={shared.steps}>{MS_APP.steps.map((k) => <li key={k}>{t(`settings:oauth.guide.${k}`)}</li>)}</ol>
        </details>
      </div>
    </form>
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
      <h2 className={shared.title} data-sub="">{t(`onboarding.account.${provider === "gmail" ? "google" : provider}`)}</h2>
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
