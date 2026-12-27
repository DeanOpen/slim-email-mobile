import { useState } from "react";
import { useTranslation } from "react-i18next";
import { QrCode } from "lucide-react";
import { Button } from "@kit/button/button";
import { Input } from "@kit/input/input";
import { useBackButton } from "../../input/useBackButton";
import { PasswordField } from "../../kit/password-field/password-field";
import { css as shared, Note, PaneSheet } from "../settings/parts";
import { findServer, parseCode, SAMPLE_CODE, signIn, useConnection, type AddressProblem, type ServerInfo } from "./connection";
import { LinkHelp } from "./LinkHelp";
import css from "./onboarding.module.css";

/** The code from the desktop app first, or an address and sign-in. MOCK behind `connection.ts`. */
export function ConnectServer({ onConnected }: { onConnected: () => void }) {
  const { t } = useTranslation("mobile");
  const [server, setServer] = useState<ServerInfo | null>(null);
  const [address, setAddress] = useState("");
  const [problem, setProblem] = useState<AddressProblem | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanFailed, setScanFailed] = useState(false);
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [failed, setFailed] = useState<"wrong" | "missing" | null>(null);
  const [busy, setBusy] = useState(false);

  useBackButton(server ? 1 : 0, () => setServer(null));

  const connect = (info: ServerInfo, name: string) => {
    useConnection.getState().set({ mode: "server", server: { ...info, user: name } });
    onConnected();
  };
  /** Whether the code was one of ours. */
  const pair = (code: string) => {
    const found = parseCode(code);
    if (found) connect(found, found.user);
    return found != null;
  };
  const find = async () => {
    setBusy(true);
    const found = await findServer(address);
    setBusy(false);
    if (typeof found === "string") return setProblem(found);
    setServer(found);
  };
  const enter = async () => {
    if (!user.trim() || !password) return setFailed("missing");
    setBusy(true);
    const ok = await signIn(server!, user.trim(), password);
    setBusy(false);
    if (ok) connect(server!, user.trim());
    else setFailed("wrong");
  };

  if (server) {
    return (
      <form
        className={css.stack}
        onSubmit={(e) => {
          e.preventDefault();
          void enter();
        }}
      >
        <h2 className={shared.title} data-sub="">{t("onboarding.server.signInTitle", { name: server.name })}</h2>
        <Note>{t("onboarding.server.safety")}</Note>
        <Input
          label={t("onboarding.server.user")}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          inputMode="email"
          value={user}
          onChange={(e) => {
            setUser(e.target.value);
            setFailed(null);
          }}
        />
        <PasswordField
          label={t("onboarding.server.password")}
          messages={{ showPassword: t("onboarding.server.show"), hidePassword: t("onboarding.server.hide") }}
          autoComplete="current-password"
          aria-invalid={failed ? true : undefined}
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setFailed(null);
          }}
        />
        {failed && <p role="alert" className={shared.error}>{t(`onboarding.server.${failed}`)}</p>}
        <div className={css.tight}>
          <Button type="submit" size="lg" loading={busy}>{t("onboarding.server.signIn")}</Button>
          <Button type="button" variant="ghost" onClick={() => setServer(null)}>{t("onboarding.server.change")}</Button>
        </div>
        <p className={shared.hint}>{t("onboarding.server.preview")}</p>
      </form>
    );
  }
  return (
    <form
      className={css.stack}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void find();
      }}
    >
      <Button type="button" size="lg" onClick={() => setScanning(true)}>
        <QrCode size={20} strokeWidth={1.75} aria-hidden />
        {t("onboarding.server.scan")}
      </Button>
      <h2 className={css.or}>{t("onboarding.server.orType")}</h2>
      <Input
        label={t("onboarding.server.address")}
        placeholder={t("onboarding.server.placeholder")}
        type="url"
        inputMode="url"
        autoComplete="url"
        autoCapitalize="none"
        spellCheck={false}
        value={address}
        error={problem ? t(`onboarding.server.${problem}`) : undefined}
        onChange={(e) => {
          setAddress(e.target.value);
          setProblem(null);
        }}
      />
      <div className={css.tight}>
        <Button type="submit" variant="secondary" size="lg" loading={busy}>{t("onboarding.server.find")}</Button>
        <LinkHelp />
      </div>
      <Note>{t("onboarding.server.safety")}</Note>
      <p className={shared.hint}>{t("onboarding.server.preview")}</p>
      {scanning && (
        <PaneSheet title={t("onboarding.server.scanTitle")} onClose={() => setScanning(false)}>
          <p className={css.plain}>{t("onboarding.server.scanBody")}</p>
          <div className={css.viewfinder}>
            <div>
              <QrCode size={48} strokeWidth={1.25} aria-hidden />
              <p>{t("onboarding.server.scanPreview")}</p>
            </div>
          </div>
          {scanFailed && <p role="alert" className={shared.error}>{t("onboarding.server.badCode")}</p>}
          <Button type="button" size="lg" onClick={() => setScanFailed(!pair(SAMPLE_CODE))}>{t("onboarding.server.sample")}</Button>
        </PaneSheet>
      )}
    </form>
  );
}
