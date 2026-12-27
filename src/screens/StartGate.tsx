import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@kit/button/button";
import { setLanguage } from "@core/i18n";
import { REAL, shell, type StartState } from "../native/shell";
import { Logo } from "../ui/basics";
import { eraseEverything } from "./settings/erase";
import { ConfirmButton } from "./settings/parts";
import css from "./onboarding/onboarding.module.css";

/** Shows the app once the mail engine runs, or says why it doesn't. Nothing is ever erased without a tap on "Start over". */
export function StartGate({ children }: { children: ReactNode }) {
  const { t } = useTranslation("mobile");
  const [state, setState] = useState<StartState | null>(REAL ? null : "ready");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!REAL) return;
    shell("app_state", {}).then(setState, () => setState("start_failed"));
  }, []);
  useEffect(() => {
    // The saved language is in the mail that can't be opened.
    if (state && state !== "ready") void setLanguage("system");
  }, [state]);
  if (state === "ready") return children;
  if (!state) return null;
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setFailed(false);
    await work().catch(() => setFailed(true));
    setBusy(false);
  };
  const lost = state === "key_lost";
  return (
    <main className="fixed inset-0 overflow-y-auto bg-bg0">
      <div className={css.pad} data-fill="">
        <div className={css.intro}>
          <Logo size={56} />
          <h1 style={{ marginTop: "1.5rem" }}>{t(lost ? "start.lostTitle" : "start.failedTitle")}</h1>
          <p>{t(lost ? "start.lostBody" : "start.failedBody")}</p>
        </div>
        <div className={css.tight}>
          {failed && <p role="alert" className="m-0 text-danger">{t("start.failedTitle")}</p>}
          {!lost && <Button size="lg" loading={busy} onClick={() => void run(async () => setState(await shell("app_retry", {})))}>{t("retry")}</Button>}
          {busy ? <p role="status">{t("erase.busy")}</p> : <ConfirmButton label={t("start.over")} confirm={t("start.overConfirm")} onConfirm={() => void run(eraseEverything)} />}
        </div>
      </div>
    </main>
  );
}
