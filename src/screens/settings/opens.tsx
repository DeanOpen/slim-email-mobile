import { useState } from "react";
import { useTranslation } from "react-i18next";
import { call } from "@core/ipc/commands";
import type { OpensResult, Settings } from "@core/ipc/types";
import { serverErrorText, useOpenTracking } from "@core/queries/server";
import { ActionRow, css, Group, Note, save, ToggleRow } from "./parts";

const RESULTS: readonly string[] = ["works", "no_address", "not_reachable", "wrong_certificate", "other_answer"] satisfies OpensResult[];
const LIMITS = ["ahead", "blocked", "who", "own", "consent", "stored"] as const;

/** Off unless the person turns it on, and only where their own server can serve the image. */
export function OpenTracking({ s }: { s: Settings }) {
  const { t } = useTranslation(["mobile", "server"]);
  const { data: tracking } = useOpenTracking();
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  if (!tracking) return null;

  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      const { result: answer } = await call("server_opens_check", {});
      setResult(t(`server:opens.result.${(RESULTS.includes(answer) ? answer : "unknown") as OpensResult}`));
    } catch (err) {
      setResult(serverErrorText(err));
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      <Group title={t("server:opens.title")} scope="shared">
        {/* Turning it off always works. */}
        {tracking.available || s.openTracking
          ? <ToggleRow label={t("server:opens.label")} hint={t("server:opens.hint")} on={s.openTracking} onChange={(openTracking) => save({ openTracking })} />
          : <p className={css.info}>{t(tracking.reason === "no_address" ? "server:opens.reason.no_address" : "mobile:opensNoServer")}</p>}
        {tracking.address && (
          <ActionRow label={t("server:opens.address")} hint={tracking.address} action={t("server:opens.test")} busy={testing} onClick={() => void test()} />
        )}
      </Group>
      {result && <div role="status"><Note>{result}</Note></div>}
      {(tracking.available || s.openTracking) && (
        <ul className={css.note} style={{ listStyle: "disc", paddingLeft: "2rem" }}>
          {LIMITS.map((key) => <li key={key}>{t(`server:opens.limits.${key}`)}</li>)}
        </ul>
      )}
    </>
  );
}
