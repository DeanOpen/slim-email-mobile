import { useTranslation } from "react-i18next";
import type { Settings } from "@core/ipc/types";
import { dateLocale } from "@core/lib/dateLocale";
import { queryClient } from "@core/queries/client";
import { useAiStatus } from "@core/queries/hooks";
import { DEMO } from "../demo/mode";
import { ActionRow, Group, say, useBusy } from "../screens/settings/parts";
import { active, askConsent, useConsent, withdraw } from "./consent";
import { forgetKeys } from "./gate";
import { providerName } from "./providers";

/** Settings, AI: who may get text from emails, and taking it back. */
export function AiPermission({ s }: { s: Settings }) {
  const { t } = useTranslation("mobile");
  const agreed = useConsent((c) => c.agreed);
  const { data: status } = useAiStatus();
  const [busy, run] = useBusy();
  const waiting = status ? active(s, status).filter((h) => !agreed[h]) : [];
  if (DEMO || (Object.keys(agreed).length === 0 && waiting.length === 0)) return null;
  const stop = (host: string) =>
    void run(async () => {
      withdraw(host);
      // Sorting and rules run in the background: without a key they can't.
      await forgetKeys();
      await Promise.all(["aiStatus", "aiModels"].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
      say(t("aiConsent.withdrawn", { name: providerName(host) }));
    });
  return (
    <Group title={t("aiConsent.section")} scope="device" note={t("aiConsent.note")}>
      {Object.entries(agreed).map(([host, at]) => (
        <ActionRow
          key={host}
          label={providerName(host)}
          hint={t("aiConsent.since", { date: new Date(at).toLocaleDateString(dateLocale(), { dateStyle: "medium" }) })}
          action={t("aiConsent.withdraw")}
          busy={busy}
          onClick={() => stop(host)}
        />
      ))}
      {waiting.map((host) => (
        <ActionRow key={host} label={providerName(host)} hint={t("aiConsent.waiting")} action={t("aiConsent.review")} onClick={() => void askConsent([host])} />
      ))}
    </Group>
  );
}
