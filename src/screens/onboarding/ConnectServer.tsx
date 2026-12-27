import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LoaderCircle, QrCode, ShieldCheck } from "lucide-react";
import { Button } from "@kit/button/button";
import { Checkbox } from "@kit/checkbox/checkbox";
import { Input } from "@kit/input/input";
import { call } from "@core/ipc/commands";
import { parseError } from "@core/ipc/errors";
import type { ServerStatus } from "@core/ipc/types";
import { formatFingerprint, readServerTarget } from "@core/lib/server";
import { queryClient } from "@core/queries/client";
import { receiveServerStatus, serverErrorText, suggestOldCopies, useServerStatus } from "@core/queries/server";
import { useAccounts } from "@core/queries/hooks";
import { useBackButton } from "../../input/useBackButton";
import { PasswordField } from "../../kit/password-field/password-field";
import { openAppSettings } from "../../native/scan";
import { serverClient } from "../../state/server";
import { unsubscribe } from "../../state/subscription";
import { css as shared } from "../settings/parts";
import { askToReach, find, hostOf, lookAt, mayReach, useConnection, useOpenedLink, type Found } from "./connection";
import { LinkHelp } from "./LinkHelp";
import css from "./onboarding.module.css";
import { ScanCode } from "./ScanCode";

type Step =
  | { at: "start" }
  /** Android wants to be asked before an app reaches the home network. */
  | { at: "home"; text: string; url: string; refused?: boolean }
  /** No authority vouches for the certificate, and there was no code to compare it with. */
  | { at: "check"; url: string; seen: string }
  | { at: "enter"; found: Found };

/**
 * Finds the server, makes sure whose it is, then signs in. The engine does both
 * and refuses to send a code or password to a server that isn't settled.
 * `again`: a connected device signs in once more, at the server it knows.
 */
export function ConnectServer({ onConnected, again, onStep }: { onConnected: (status: ServerStatus) => void; again?: ServerStatus; /** Whether the page's own heading still fits what is asked. */ onStep?: (first: boolean) => void }) {
  const { t } = useTranslation(["mobile", "server"]);
  const [step, setStep] = useState<Step>(() =>
    again?.url
      ? { at: "enter", found: { url: again.url, name: hostOf(again.url), fingerprint: again.fingerprint, way: "login" } }
      : { at: "start" });
  const [address, setAddress] = useState("");
  // Kept here: a wrong password shouldn't cost the name as well.
  const [user, setUser] = useState(again?.login ?? "");
  const [problem, setProblem] = useState("");
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [connecting, setConnecting] = useState(false);
  /** Refused because this device still belongs to another server: what to do once it has left that one. */
  const [instead, setInstead] = useState<(() => Promise<ServerStatus>) | null>(null);
  const { data: status } = useServerStatus();
  const start = () => {
    setInstead(null);
    setProblem("");
    setStep({ at: "start" });
  };
  useBackButton(step.at !== "start" && !connecting ? 1 : 0, start);

  const first = step.at === "start" && !connecting;
  useEffect(() => onStep?.(first), [first, onStep]);

  // Mail this phone fetches itself can't move to a server from here, so the two never mix.
  const alone = useConnection((c) => c.mode !== "server");
  const { data: accounts } = useAccounts();
  const own = alone && !!accounts?.length;

  /** `sure`: the certificate the person compared by eye. */
  const look = async (text: string, sure?: string) => {
    if (own) return setProblem(t("mobile:onboarding.server.own"));
    const target = readServerTarget(text);
    if (!target.ok) return setProblem(t(target.problem === "empty" ? "mobile:onboarding.server.empty" : `server:errors.${target.problem}`));
    setProblem("");
    setBusy(true);
    try {
      if (!(await mayReach(target.url))) return setStep({ at: "home", text, url: target.url });
      setStep({ at: "enter", found: await find(text, sure) });
    } catch (err) {
      const seen = parseError(err).code === "untrusted_certificate" && !target.link ? await lookAt(target.url).catch(() => null) : null;
      if (!seen) return setProblem(serverErrorText(err));
      // A device that knows its server never compares by eye: the known certificate or a new code.
      if (again) return setProblem(serverErrorText(err));
      if (sure === seen) return setStep({ at: "enter", found: { url: target.url, name: hostOf(target.url), fingerprint: seen, way: "login" } });
      setStep({ at: "check", url: target.url, seen });
    } finally {
      setBusy(false);
    }
  };
  /** Whether the code was one of ours. What it leads to is shown before anything is done with it. */
  const scanned = (code: string) => {
    if (!readServerTarget(code).ok || !/^slimemail:/i.test(code.trim())) return false;
    void look(code);
    return true;
  };

  // A link opened from another app shows the same question as a scanned code.
  const opened = useOpenedLink((s) => s.link);
  useEffect(() => {
    if (!opened) return;
    useOpenedLink.getState().set(null);
    void look(opened);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);

  const enter = async (work: () => Promise<ServerStatus>) => {
    setProblem("");
    setInstead(null);
    setConnecting(true);
    try {
      const status = await work();
      receiveServerStatus(status);
      // Which mail this is may have changed altogether.
      await queryClient.invalidateQueries();
      void suggestOldCopies();
      onConnected(status);
    } catch (err) {
      setProblem(serverErrorText(err));
      if (parseError(err).code === "other_server" && !again) setInstead(() => work);
    } finally {
      setConnecting(false);
    }
  };
  const leaveAnd = (work: () => Promise<ServerStatus>) => enter(async () => {
    // The old server may be gone for good, so it isn't waited for.
    await Promise.race([unsubscribe(serverClient()).catch(() => {}), new Promise((done) => setTimeout(done, 3000))]);
    await call("server_disconnect", { keepCopy: false });
    return work();
  });

  const old = status?.url ? hostOf(status.url) : null;
  const failed = problem && (instead && old ? (
    <div role="alert" className={css.tight}>
      <p className={css.plain}>{t("mobile:onboarding.server.stillAt", { name: old })}</p>
      {!!status?.waitingChanges && <p className={shared.error}>{t("server:disconnect.waiting", { count: status.waitingChanges })}</p>}
      <Button type="button" size="lg" onClick={() => void leaveAnd(instead)}>{t("mobile:onboarding.server.switch")}</Button>
    </div>
  ) : <p role="alert" className={shared.error}>{problem}</p>);
  if (connecting) {
    return (
      <p role="status" className={css.reason}>
        <LoaderCircle size={24} strokeWidth={1.75} className="animate-spin motion-reduce:animate-none" aria-hidden />
        <span>{t("mobile:onboarding.server.connecting")}</span>
      </p>
    );
  }
  if (step.at === "home") {
    const go = async () => {
      if (await askToReach()) await look(step.text);
      else setStep({ ...step, refused: true });
    };
    return (
      <Ask title={t("mobile:onboarding.server.homeTitle")} body={t(step.refused ? "mobile:onboarding.server.homeOff" : "mobile:onboarding.server.homeBody", { name: hostOf(step.url) })}>
        {failed}
        <div className={css.tight}>
          {step.refused && <Button type="button" size="lg" onClick={() => void openAppSettings()}>{t("mobile:scan.settings")}</Button>}
          <Button type="button" size="lg" variant={step.refused ? "secondary" : "primary"} loading={busy} onClick={() => void go()}>{t(step.refused ? "mobile:retry" : "mobile:onboarding.server.find")}</Button>
          <Button type="button" variant="ghost" onClick={start}>{t("mobile:onboarding.server.change")}</Button>
        </div>
      </Ask>
    );
  }
  if (step.at === "check") return <Compare step={step} busy={busy} failed={failed} onSame={() => void look(step.url, step.seen)} onScan={() => { start(); setScanning(true); }} onBack={start} />;
  if (step.at === "enter") return <Enter key={step.found.way} found={step.found} user={user} setUser={setUser} failed={failed} onBack={start} onEnter={(work) => void enter(work)} />;

  return (
    <form
      className={css.stack}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void look(address);
      }}
    >
      <Button type="button" size="lg" onClick={() => setScanning(true)}>
        <QrCode size={20} strokeWidth={1.75} aria-hidden />
        {t("mobile:onboarding.server.scan")}
      </Button>
      <h2 className={css.or}>{t("mobile:onboarding.server.orType")}</h2>
      <Input
        label={t("mobile:onboarding.server.address")}
        placeholder={t("mobile:onboarding.server.placeholder")}
        type="text"
        inputMode="url"
        // A link holds a one-time code: keyboards shouldn't learn it.
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        value={address}
        error={problem || undefined}
        onChange={(e) => {
          setAddress(e.target.value);
          setProblem("");
        }}
      />
      <div className={css.tight}>
        <Button type="submit" variant="secondary" size="lg" loading={busy}>{t("mobile:onboarding.server.find")}</Button>
        <LinkHelp />
      </div>
      {scanning && <ScanCode onCode={scanned} onClose={() => setScanning(false)} />}
    </form>
  );
}

function Ask({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <div className={css.stack}>
      <h2 className={shared.title} data-sub="">{title}</h2>
      <p className={css.plain}>{body}</p>
      {children}
    </div>
  );
}

function Compare({ step, busy, failed, onSame, onScan, onBack }: { step: { url: string; seen: string }; busy: boolean; failed: ReactNode; onSame: () => void; onScan: () => void; onBack: () => void }) {
  const { t } = useTranslation("mobile");
  const [same, setSame] = useState(false);
  return (
    <Ask title={t("onboarding.server.checkTitle")} body={t("onboarding.server.checkBody", { name: hostOf(step.url) })}>
      <Button type="button" size="lg" onClick={onScan}><QrCode size={20} strokeWidth={1.75} aria-hidden />{t("onboarding.server.scan")}</Button>
      <Fingerprint hex={step.seen} />
      <Checkbox checked={same} onCheckedChange={(v) => setSame(v === true)} label={t("onboarding.server.checkSame")} />
      {failed}
      <div className={css.tight}>
        <Button type="button" size="lg" variant="secondary" disabled={!same} loading={busy} onClick={onSame}>{t("onboarding.server.find")}</Button>
        <Button type="button" variant="ghost" onClick={onBack}>{t("onboarding.server.change")}</Button>
      </div>
    </Ask>
  );
}

export function Fingerprint({ hex, label }: { hex: string; label?: string }) {
  const { t } = useTranslation("mobile");
  return (
    <div className={css.print}>
      <span>{label ?? t("onboarding.server.fingerprint")}</span>
      <code>{formatFingerprint(hex)}</code>
    </div>
  );
}

function Enter({ found, user, setUser, failed, onBack, onEnter }: { found: Found; user: string; setUser: (name: string) => void; failed: ReactNode; onBack: () => void; onEnter: (work: () => Promise<ServerStatus>) => void }) {
  const { t } = useTranslation(["mobile", "server"]);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState(found.setupCode ?? "");
  const [missing, setMissing] = useState("");
  const { url, fingerprint, name } = found;
  const other = <Button type="button" variant="ghost" onClick={onBack}>{t("mobile:onboarding.server.change")}</Button>;
  const proof = (
    <p className={css.reason}>
      <ShieldCheck size={24} strokeWidth={1.75} aria-hidden />
      <span>{t(fingerprint ? "mobile:onboarding.server.matched" : "mobile:onboarding.server.trusted")}</span>
    </p>
  );
  if (found.way === "pair") {
    return (
      <Ask title={t("mobile:onboarding.server.confirmTitle", { name })} body={t("mobile:onboarding.server.confirmBody")}>
        {proof}
        {failed}
        <div className={css.tight}>
          <Button type="button" size="lg" variant={failed ? "secondary" : "primary"} onClick={() => onEnter(() => call("server_connect_link", { link: found.link! }))}>{t("mobile:onboarding.server.connect")}</Button>
          {other}
        </div>
      </Ask>
    );
  }
  const fresh = found.way === "setup";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const as = user.trim();
    if (!as || !password || (fresh && !code.trim())) return setMissing(t("mobile:onboarding.server.missing"));
    if (fresh && [...password].length < 10) return setMissing(t("server:errors.bad_password"));
    onEnter(() => fresh
      ? call("server_set_up", { url, fingerprint, setupCode: code.trim(), login: as, password })
      : call("server_connect", { url, fingerprint, login: as, password }));
  };
  const type = (set: (value: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value);
    setMissing("");
  };
  // Said while typing, not after everything is filled in.
  const short = 10 - [...password].length;
  const hint = !password ? t("mobile:onboarding.server.atLeast") : short > 0 ? t("mobile:onboarding.server.short", { count: short }) : t("mobile:onboarding.server.longEnough");
  const words = { showPassword: t("mobile:onboarding.server.show"), hidePassword: t("mobile:onboarding.server.hide") };
  return (
    <form className={css.stack} noValidate onSubmit={submit}>
      <h2 className={shared.title} data-sub="">{t(fresh ? "mobile:onboarding.server.setupTitle" : "mobile:onboarding.server.signInTitle")}</h2>
      {fresh && <p className={css.plain}>{t("mobile:onboarding.server.setupBody")}</p>}
      {fresh && !found.setupCode && (
        <Input label={t("server:connect.setupCode")} description={t("server:connect.setupCodeHint")} autoComplete="off" autoCapitalize="none" spellCheck={false} value={code} onChange={type(setCode)} />
      )}
      <Input label={t("mobile:onboarding.server.user")} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={user} onChange={type(setUser)} />
      <PasswordField
        label={t("mobile:onboarding.server.password")}
        description={fresh ? hint : undefined}
        messages={words}
        autoComplete={fresh ? "new-password" : "current-password"}
        value={password}
        onChange={type(setPassword)}
      />
      {missing ? <p role="alert" className={shared.error}>{missing}</p> : failed}
      <div className={css.tight}>
        <Button type="submit" size="lg" disabled={fresh && (!user.trim() || short > 0)}>{t(fresh ? "mobile:onboarding.server.find" : "mobile:onboarding.server.signIn")}</Button>
        {other}
      </div>
    </form>
  );
}
