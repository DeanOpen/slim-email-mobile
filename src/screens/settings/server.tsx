import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { KeyRound, LogOut, MonitorSmartphone, Plus, RefreshCw, Server, ShieldAlert, Smartphone } from "lucide-react";
import { Button } from "@kit/button/button";
import { Checkbox } from "@kit/checkbox/checkbox";
import { CopyButton } from "@kit/copy-button/copy-button";
import { call } from "@core/ipc/commands";
import type { ServerDevice, ServerPairingCode, ServerStatus } from "@core/ipc/types";
import { relativeTime } from "@core/lib/format";
import { encodeQr, qrPath } from "@core/lib/qr";
import { clockText, oldCopies, secondsLeft, serverStopped } from "@core/lib/server";
import { queryClient } from "@core/queries/client";
import { devicesKey, receiveServerStatus, serverErrorText, useServerDevices, useServerStatus } from "@core/queries/server";
import { useUi } from "@core/stores/ui";
import { REAL, shell } from "../../native/shell";
import { serverClient } from "../../state/server";
import { unsubscribe } from "../../state/subscription";
import { hostOf, useOpenedLink } from "../onboarding/connection";
import { Fingerprint } from "../onboarding/ConnectServer";
import { LinkHelp } from "../onboarding/LinkHelp";
import shown from "../onboarding/onboarding.module.css";
import { ConfirmButton, css, Group, LinkRow, Note, PaneSheet } from "./parts";

const fail = (err: unknown) => useUi.getState().pushToast({ kind: "error", message: serverErrorText(err) });
const tell = (message: string) => useUi.getState().pushToast({ kind: "info", message });

/** `onConnect("again")` signs in once more at the known server; "new" takes a code or an address. */
export function ServerPage({ onConnect }: { onConnect: (how: "new" | "again") => void }) {
  const { t } = useTranslation(["mobile", "server"]);
  const { data: status } = useServerStatus();
  const opened = useOpenedLink((s) => s.link != null);
  useEffect(() => {
    if (opened) onConnect("new");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);
  if (!status) return null;
  if (status.state === "off") {
    return (
      <>
        <section className={css.card}>
          <div className={css.lead}>
            <Smartphone size={24} strokeWidth={1.75} aria-hidden />
            <div>
              <h2>{t("mobile:settings.server.offTitle")}</h2>
              <p>{t("mobile:settings.server.offBody")}</p>
            </div>
          </div>
          <Button size="lg" className={css.wide} onClick={() => onConnect("new")}>{t("mobile:settings.server.connect")}</Button>
        </section>
        <div className={css.group}><LinkHelp row /></div>
        <Note>{t("mobile:set.server.apps")}</Note>
      </>
    );
  }
  const name = hostOf(status.url ?? "");
  return (
    <>
      {serverStopped(status.state) && <Stopped status={status} onLink={() => onConnect("new")} />}
      {status.state === "signed_out" && (
        <section className={css.card}>
          <div className={css.lead}>
            <LogOut size={24} strokeWidth={1.75} aria-hidden />
            <div>
              <h2>{t("server:status.signed_out")}</h2>
              <p>{t("server:status.signedOutHint")}</p>
            </div>
          </div>
          <Button size="lg" className={css.wide} onClick={() => onConnect("again")}>{t("mobile:onboarding.server.signIn")}</Button>
          <Button variant="ghost" className={css.wide} onClick={() => onConnect("new")}>{t("mobile:settings.server.newLink")}</Button>
        </section>
      )}
      <Overview status={status} name={name} />
      {status.recoveryKeyPending && <Recovery />}
      <Group title={t("mobile:settings.server.offline")} scope="device">
        <p className={css.fact}>{t("mobile:settings.server.offlineText")}</p>
      </Group>
      <Devices online={status.state === "online"} />
      <Note>{t("mobile:set.server.apps")}</Note>
      <Leave status={status} />
    </>
  );
}

function Overview({ status, name }: { status: ServerStatus; name: string }) {
  const { t } = useTranslation(["mobile", "server"]);
  const [busy, setBusy] = useState(false);
  const fact = (label: string, value: string) => (
    <div className={css.fact}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
  const sync = async () => {
    setBusy(true);
    try {
      if (REAL) await shell("app_resumed", {});
      await call("sync_now", {});
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };
  const { state } = status;
  return (
    <section className={css.group}>
      <div className={`${css.block} ${css.lead}`}>
        <Server size={24} strokeWidth={1.75} aria-hidden />
        <div>
          <h2>{state === "online" ? t("mobile:settings.server.connected", { name }) : name}</h2>
          {status.login && <p>{t("mobile:settings.server.signedIn", { user: status.login })}</p>}
          {(state === "offline" || state === "connecting") && <p role="status">{t(`server:status.${state}`)}</p>}
          {state === "offline" && <p>{t("server:status.offlineHint")}</p>}
          <p>{t("mobile:settings.server.safety")}</p>
        </div>
      </div>
      <dl className={css.dl}>
        {fact(t("mobile:settings.server.identity"), t(status.fingerprint ? "mobile:settings.server.byCode" : "mobile:settings.server.byHttps"))}
        {fact(t("mobile:settings.server.lastSync"), status.lastSyncAt ? relativeTime(status.lastSyncAt) : t("mobile:settings.server.never"))}
        {fact(t("mobile:settings.server.waiting"), status.waitingChanges ? t("mobile:settings.server.changes", { count: status.waitingChanges }) : t("mobile:settings.server.nothing"))}
      </dl>
      {status.fingerprint && <div className={css.block}><Fingerprint hex={status.fingerprint} label={t("server:status.fingerprint")} /></div>}
      {(state === "online" || state === "offline") && (
        <div className={css.block}>
          <Button variant="secondary" className={css.wide} loading={busy} onClick={() => void sync()}><RefreshCw size={18} strokeWidth={1.75} aria-hidden />{t("mobile:settings.server.syncNow")}</Button>
        </div>
      )}
    </section>
  );
}

/** Someone else may be answering. There is no way to go on anyway: only a code from the right server. */
function Stopped({ status, onLink }: { status: ServerStatus; onLink: () => void }) {
  const { t } = useTranslation(["mobile", "server"]);
  const words = status.state === "other_server" ? "otherServer" : "stopped";
  return (
    <section className={css.card} role="alert">
      <div className={css.lead}>
        <ShieldAlert size={24} strokeWidth={1.75} aria-hidden />
        <div>
          <h2>{t(`server:${words}.title`)}</h2>
          <p>{t(`server:${words}.body`, { url: status.url })}</p>
          <p>{t(`server:${words}.todo`)}</p>
        </div>
      </div>
      {status.state === "certificate_changed" && status.fingerprint && <Fingerprint hex={status.fingerprint} label={t("server:stopped.expected")} />}
      {status.state === "certificate_changed" && status.seenFingerprint && <Fingerprint hex={status.seenFingerprint} label={t("server:stopped.seen")} />}
      <Button size="lg" className={css.wide} onClick={onLink}>{t("mobile:settings.server.newLink")}</Button>
    </section>
  );
}

/** The key opens the server's backups. The page forgets it as soon as the sheet closes. */
function Recovery() {
  const { t } = useTranslation(["mobile", "server"]);
  const [key, setKey] = useState<string | null>(null);
  const [kept, setKept] = useState(false);
  const [busy, setBusy] = useState(false);
  const show = () => call("server_recovery_key", {}).then(setKey, fail);
  const done = async () => {
    setBusy(true);
    try {
      receiveServerStatus(await call("server_recovery_key_confirm", {}));
      setKey(null);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={css.group}>
      <LinkRow tone="accent" icon={<KeyRound size={22} strokeWidth={1.75} />} label={t("server:recovery.row")} hint={t("server:recovery.rowHint")} onClick={() => void show()} />
      {key && (
        <PaneSheet title={t("server:recovery.title")} onClose={() => setKey(null)}>
          <p className={shown.plain}>{t("server:recovery.body")}</p>
          <div className={shown.print}><code>{key}</code></div>
          <CopyButton value={key} label={t("server:recovery.copy")} />
          <p className={shown.plain}>{t("server:recovery.once")}</p>
          <Checkbox checked={kept} onCheckedChange={(v) => setKept(v === true)} label={t("server:recovery.confirm")} />
          <Button size="lg" disabled={!kept} loading={busy} onClick={() => void done()}>{t("server:recovery.done")}</Button>
        </PaneSheet>
      )}
    </div>
  );
}

function Devices({ online }: { online: boolean }) {
  const { t } = useTranslation(["mobile", "server"]);
  const [adding, setAdding] = useState(false);
  const [leaving, setLeaving] = useState<ServerDevice | null>(null);
  const { data: devices, error } = useServerDevices(online);
  const old = new Set(oldCopies(devices ?? []).map((d) => d.id));
  const revoke = async (device: ServerDevice) => {
    setLeaving(null);
    try {
      await call("server_revoke_device", { id: device.id });
      tell(t("server:devices.revoked", { name: device.name }));
    } catch (err) {
      fail(err);
    }
    void queryClient.invalidateQueries({ queryKey: devicesKey });
  };
  const seen = (d: ServerDevice) => {
    if (d.current) return t("mobile:settings.server.thisDevice");
    const when = relativeTime(d.lastSeen);
    return t(old.has(d.id) ? "server:devices.oldCopy" : "server:devices.lastSeen", { when });
  };
  return (
    <Group title={t("mobile:settings.server.devices")}>
      {online && devices?.map((d) => (
        <div key={d.id}>
          <div className={css.fact}>
            <span className={css.rowIcon} aria-hidden><MonitorSmartphone size={22} strokeWidth={1.75} /></span>
            <span className={css.words}>
              <span>{d.name}</span>
              <span className={css.hint}>{seen(d)}</span>
            </span>
            {!d.current && (
              <Button size="sm" variant="secondary" aria-label={t("server:devices.revokeDevice", { name: d.name })} aria-expanded={leaving?.id === d.id} onClick={() => setLeaving(leaving?.id === d.id ? null : d)}>
                {t("server:devices.revoke")}
              </Button>
            )}
          </div>
          {leaving?.id === d.id && (
            <div className={css.block}>
              <Button variant="danger" className={css.wide} onClick={() => void revoke(d)}>{t("mobile:settings.server.revokeConfirm", { name: d.name })}</Button>
            </div>
          )}
        </div>
      ))}
      {!online && <p className={css.fact}>{t("server:devices.unavailable")}</p>}
      {online && error && <p role="alert" className={css.error}>{serverErrorText(error)}</p>}
      {online && <LinkRow tone="accent" icon={<Plus size={22} strokeWidth={1.75} />} label={t("mobile:settings.server.addDevice")} onClick={() => setAdding(true)} />}
      <LinkHelp row />
      {adding && <Pair onClose={() => setAdding(false)} />}
    </Group>
  );
}

function Pair({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation(["mobile", "server"]);
  const [code, setCode] = useState<ServerPairingCode | null>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now);
  const renew = useCallback(() => {
    setError("");
    call("server_pairing_code", {}).then((next) => {
      setNow(Date.now());
      setCode(next);
    }, (err) => {
      setCode(null);
      setError(serverErrorText(err));
    });
  }, []);
  useEffect(() => {
    renew();
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(tick);
      void queryClient.invalidateQueries({ queryKey: devicesKey });
    };
  }, [renew]);
  const left = code ? secondsLeft(code.expiresAt, now) : 0;
  const over = code != null && left === 0;
  return (
    <PaneSheet title={t("mobile:settings.server.addDevice")} onClose={onClose}>
      <p className={shown.plain}>{t("mobile:settings.server.addDeviceText")}</p>
      {error && <p role="alert" className={css.error}>{error}</p>}
      {code && <Code text={code.link} old={over} label={t("server:pair.alt")} />}
      {code && <p className={shown.plain} role={over ? "status" : undefined}>{over ? t("server:pair.expired") : t("server:pair.expires", { time: clockText(left) })}</p>}
      {(over || error) && <Button size="lg" onClick={renew}>{t("server:pair.again")}</Button>}
      <Note>{t("server:pair.secret")}</Note>
    </PaneSheet>
  );
}

/** Dark on white in every theme: many cameras can't read it the other way round. */
function Code({ text, old, label }: { text: string; old: boolean; label: string }) {
  const modules = useMemo(() => encodeQr(text), [text]);
  const size = modules.length + 8;
  return (
    <svg role="img" aria-label={label} viewBox={`-4 -4 ${size} ${size}`} shapeRendering="crispEdges" className={shown.qr} data-old={old || undefined}>
      <rect x={-4} y={-4} width={size} height={size} fill="#fff" />
      <path d={qrPath(modules)} fill="#000" />
    </svg>
  );
}

function Leave({ status }: { status: ServerStatus }) {
  const { t } = useTranslation(["mobile", "server"]);
  const [busy, setBusy] = useState(false);
  const leave = async () => {
    setBusy(true);
    try {
      // While the server still knows this device.
      await unsubscribe(serverClient());
      await call("server_disconnect", { keepCopy: false });
      tell(t("server:disconnect.done"));
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Group title={t("mobile:settings.server.thisDevice")} scope="device" note={t("mobile:settings.server.disconnectHint")}>
      <div className={css.block}>
        {status.waitingChanges > 0 && <p role="alert" className={css.error}>{t("server:disconnect.waiting", { count: status.waitingChanges })}</p>}
        {busy
          ? <p role="status">{t("mobile:settings.server.leaving")}</p>
          : <ConfirmButton label={t("mobile:settings.server.disconnect")} confirm={t("mobile:settings.server.disconnectConfirm")} onConfirm={() => void leave()} />}
      </div>
    </Group>
  );
}
