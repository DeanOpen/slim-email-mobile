import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { FileDown, FileUp } from "lucide-react";
import { Button } from "@kit/button/button";
import { call } from "@core/ipc/commands";
import { parseError } from "@core/ipc/errors";
import { MOCK_SETTINGS_PATH } from "@core/ipc/mockTransfer";
import type { Settings, SettingsFileInfo, SettingsTransferKind } from "@core/ipc/types";
import { dateLocale } from "@core/lib/dateLocale";
import { BUNDLED_EMBEDDING_MODEL, EMBEDDING_MODELS, modelDownloadNeeded, modelPhase } from "@core/lib/embeddingModels";
import { formatSize } from "@core/lib/format";
import { applyPortablePrefs, collectPortablePrefs } from "@core/lib/portablePrefs";
import { clearRecentSearches } from "@core/lib/recentSearches";
import { queryClient } from "@core/queries/client";
import { useEmbeddingStatus } from "@core/queries/hooks";
import { PasswordField } from "../../kit/password-field/password-field";
import { isNative, pickFiles } from "../../native";
import { eraseEverything } from "./erase";
import { ActionRow, complain, ConfirmButton, css, Fact, Group, LinkRow, PaneSheet, PickRow, save, say, Segmented, ToggleRow, useBusy } from "./parts";

export function SearchPage({ s }: { s: Settings }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data: status } = useEmbeddingStatus();
  const [busy, run] = useBusy();
  const [clearing, clear] = useBusy();
  const on = s.embeddingBackend === "local";
  const model = s.embeddingModel || BUNDLED_EMBEDDING_MODEL;
  const download = modelDownloadNeeded(model, status);
  const phase = on && status ? modelPhase(status) : null;
  const part = phase?.kind === "downloading" ? phase.percent : status?.total ? Math.round((status.embedded / status.total) * 100) : 0;
  return (
    <>
      <Group title={t("settings:rag.toggleLabel")} scope="shared" note={on ? t("mobile:set.search.cost") : undefined}>
        <ToggleRow label={t("settings:rag.toggleLabel")} hint={t("settings:rag.toggleHint")} on={on} onChange={(next) => save({ embeddingBackend: next ? "local" : "off" })} />
        {on && (
          <PickRow
            label={t("settings:rag.modelLabel")}
            hint={download ? t("mobile:set.search.download", { size: download.bytes ? formatSize(download.bytes) : "?" }) : t("settings:rag.modelHint")}
            value={model}
            options={EMBEDDING_MODELS.map((m): [string, string] => [m.id, m.label.replaceAll(" · ", ", ")])}
            onChange={(embeddingModel) => save({ embeddingModel })}
          />
        )}
        {on && status && (
          <div className={css.block}>
            <p className={css.readout}>
              {phase?.kind === "downloading" ? t("settings:rag.downloadingModelProgress", { received: formatSize(phase.received), total: formatSize(phase.total) })
                : phase ? t("settings:rag.loadingModel")
                  : t("settings:rag.indexStatus", { embedded: status.embedded.toLocaleString(dateLocale()), total: status.total.toLocaleString(dateLocale()) })}
            </p>
            <div className={css.meter} role="progressbar" aria-label={t("settings:rag.indexLabel")} aria-valuenow={part ?? undefined} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${part ?? 0}%` }} /></div>
          </div>
        )}
        {on && (
          <ActionRow label={t("mobile:set.search.rebuild")} action={t("settings:rag.rebuild")} busy={busy || (status?.pending ?? 0) > 0} onClick={() => void run(async () => {
            say(t("settings:rag.reindexToast", { count: await call("semantic_reindex", {}) }));
            await queryClient.invalidateQueries({ queryKey: ["embeddingStatus"] });
          })} />
        )}
      </Group>
      <Group title={t("settings:rag.historyLabel")} note={t("settings:rag.historyHint")}>
        <ActionRow label={t("mobile:set.search.history")} action={t("mobile:set.clear")} busy={clearing} onClick={() => void clear(async () => {
          await call("clear_search_history", {});
          clearRecentSearches();
          say(t("settings:rag.historyCleared"));
        })} />
      </Group>
    </>
  );
}

export function StoragePage() {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data: used } = useQuery({ queryKey: ["dataUsage"], queryFn: () => call("data_location_usage", {}), staleTime: 60_000 });
  return (
    <>
      <Group title={t("settings:section.storage")} scope="device" note={t("mobile:set.storage.about")}>
        <Fact label={t("mobile:set.storage.used")} value={used == null ? "…" : formatSize(used)} />
      </Group>
      <Transfer />
      <Erase />
    </>
  );
}

/** Every account, email, key and setting on this device, in two taps. */
function Erase() {
  const { t } = useTranslation("mobile");
  const [busy, run] = useBusy();
  return (
    <Group title={t("erase.title")} note={t("erase.about")}>
      <div className={css.block}>
        {busy ? <p role="status">{t("erase.busy")}</p> : <ConfirmButton label={t("erase.action")} confirm={t("erase.confirm")} onConfirm={() => void run(eraseEverything)} />}
      </div>
    </Group>
  );
}

const KNOWN = ["not_settings_file", "newer_version", "damaged", "unknown_encryption", "password_required", "wrong_password", "incompatible"];

function Transfer() {
  const { t } = useTranslation(["mobile", "settings"]);
  const [exporting, setExporting] = useState(false);
  const [file, setFile] = useState<{ path: string; info: SettingsFileInfo } | null>(null);
  const why = (err: unknown) => {
    const { message } = parseError(err);
    return KNOWN.includes(message) ? t(`settings:transfer.errors.${message}` as never) : message;
  };
  const choose = async () => {
    const path = isNative ? (await pickFiles())[0]?.filePath : MOCK_SETTINGS_PATH;
    if (!path) return;
    try {
      setFile({ path, info: await call("inspect_settings_file", { path, password: null }) });
    } catch (err) {
      complain(why(err));
    }
  };
  return (
    <Group title={t("settings:transfer.section")} note={t(isNative ? "settings:transfer.description" : "settings:transfer.descriptionDemo")}>
      <LinkRow icon={<FileUp size={22} strokeWidth={1.75} />} label={t("mobile:set.transfer.export")} hint={t("mobile:set.transfer.exportHint")} onClick={() => setExporting(true)} />
      <LinkRow icon={<FileDown size={22} strokeWidth={1.75} />} label={t("mobile:set.transfer.import")} hint={t("settings:transfer.importHint")} onClick={() => void choose()} />
      {exporting && (
        <PaneSheet title={t("mobile:set.transfer.export")} onClose={() => setExporting(false)}>
          <ExportForm why={why} onClose={() => setExporting(false)} />
        </PaneSheet>
      )}
      {file && (
        <PaneSheet title={t("mobile:set.transfer.import")} onClose={() => setFile(null)}>
          <ImportForm file={file} why={why} onFile={setFile} onClose={() => setFile(null)} />
        </PaneSheet>
      )}
    </Group>
  );
}

function ExportForm({ why, onClose }: { why: (err: unknown) => string; onClose: () => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const [kind, setKind] = useState<SettingsTransferKind>("all");
  const [keys, setKeys] = useState(true);
  const [lock, setLock] = useState(true);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = !lock || (password.length >= 6 && password === again);
  const run = async () => {
    setBusy(true);
    try {
      const name = kind === "ai" ? "slim-email-ai-settings.json" : "slim-email-settings.json";
      const path = isNative ? await (await import("@tauri-apps/plugin-dialog")).save({ defaultPath: name, filters: [{ name: "JSON", extensions: ["json"] }] }) : MOCK_SETTINGS_PATH;
      if (!path) return;
      await call("export_settings", { kind, includeSecrets: keys, password: lock ? password : null, path, local: kind === "all" ? collectPortablePrefs() : undefined });
      say(t(isNative ? "settings:transfer.exported" : "settings:transfer.exportedDemo"));
      onClose();
    } catch (err) {
      complain(why(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className={css.form}
      onSubmit={(e) => {
        e.preventDefault();
        void run();
      }}
    >
      <Segmented<SettingsTransferKind> bare label={t("settings:transfer.what")} value={kind} options={[["all", t("settings:transfer.kind.all")], ["ai", t("settings:transfer.kind.ai")]]} onChange={setKind} />
      <p className={css.hint} style={{ margin: 0 }}>{t(`settings:transfer.whatHint.${kind}`)}</p>
      <div className={css.group}>
        <ToggleRow label={t("settings:transfer.includeKeys")} hint={t(`settings:transfer.includeKeysHint.${kind}`)} on={keys} onChange={setKeys} />
        <ToggleRow label={t("settings:transfer.encrypt")} hint={t(lock ? "settings:transfer.encryptHint" : keys ? "settings:transfer.plainKeysWarning" : "settings:transfer.encryptHint")} on={lock} onChange={setLock} />
      </div>
      {lock && (
        <>
          <PasswordField label={t("settings:transfer.password")} description={t("settings:transfer.passwordHint")} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <PasswordField label={t("settings:transfer.confirmPassword")} description={again && password !== again ? t("settings:transfer.mismatch") : undefined} autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </>
      )}
      <Button type="submit" size="lg" loading={busy} disabled={!ready}>{t("mobile:set.transfer.save")}</Button>
    </form>
  );
}

function ImportForm({ file, why, onFile, onClose }: { file: { path: string; info: SettingsFileInfo }; why: (err: unknown) => string; onFile: (f: { path: string; info: SettingsFileInfo }) => void; onClose: () => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const { info, path } = file;
  const [password, setPassword] = useState("");
  const [keys, setKeys] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = info.settingCount == null;
  const secrets = info.secretNames?.length ?? 0;
  useEffect(() => setError(""), [password]);
  const run = async () => {
    setBusy(true);
    try {
      if (locked) return onFile({ path, info: await call("inspect_settings_file", { path, password }) });
      const done = await call("import_settings", { path, password: info.encrypted ? password : null, includeSecrets: keys });
      await queryClient.invalidateQueries();
      say(t("settings:transfer.imported", { settings: done.settingsApplied, keys: done.secretsApplied }));
      onClose();
      // These are read once, when the app starts.
      if (applyPortablePrefs(done.local)) setTimeout(() => location.reload(), 1500);
    } catch (err) {
      setError(why(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className={css.form}
      onSubmit={(e) => {
        e.preventDefault();
        void run();
      }}
    >
      <p className={css.pre}>
        {t("settings:transfer.fileSummary", { kind: t(`settings:transfer.kind.${info.kind}`), date: new Date(info.exportedAt).toLocaleString(dateLocale(), { dateStyle: "medium", timeStyle: "short" }), version: info.appVersion }).replaceAll(" · ", ", ")}
        {!locked && `\n${t("settings:transfer.contains", { count: info.settingCount! })}${secrets ? ` ${t("settings:transfer.containsKeys", { count: secrets })}` : ""}`}
      </p>
      {locked ? <PasswordField label={t("settings:transfer.filePassword")} autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} /> : (
        <>
          {secrets > 0 && <div className={css.group}><ToggleRow label={t("settings:transfer.importKeys")} on={keys} onChange={setKeys} /></div>}
          <p className={css.hint} style={{ margin: 0 }}>{t(`settings:transfer.replaceWarning.${info.kind}`)}</p>
        </>
      )}
      {error && <p role="alert" className={css.error}>{error}</p>}
      <Button type="submit" size="lg" loading={busy} disabled={locked && !password}>{t(locked ? "settings:transfer.unlock" : "settings:transfer.apply")}</Button>
    </form>
  );
}
