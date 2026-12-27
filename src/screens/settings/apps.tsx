import { useTranslation } from "react-i18next";
import { ExternalLink } from "lucide-react";
import type { Settings } from "@core/ipc/types";
import { entraAppUrl } from "@core/lib/entraApp";
import { openLink } from "../../native";
import { Zoom } from "./zoom";
import { Col, Cols, css, Group, LinkRow, save, TextRow } from "./parts";

const APPS = {
  google: { id: "googleClientId", secret: "googleClientSecret", steps: ["g1", "g2", "g3", "g4", "g5", "g6", "g7"], url: "https://console.cloud.google.com/apis/credentials", open: "openGoogle", example: "1234-abc.apps.googleusercontent.com" },
  ms: { id: "msClientId", secret: "msClientSecret", steps: ["m1", "m2", "m3", "m4", "m5", "m6"], url: "https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade", open: "openMs", example: "00000000-0000-0000-0000-000000000000" },
} as const;

export const MS_APP = APPS.ms;

/** Where someone fills in their own Google or Microsoft app registration. */
function OwnApp({ s, app }: { s: Settings; app: keyof typeof APPS }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const a = APPS[app];
  // Once the ID is filled in, straight to that app.
  const own = app === "ms" ? entraAppUrl(s.msClientId) : null;
  return (
    <Group title={t(`settings:oauth.guide.${app}Title`)} scope="shared">
      <TextRow code label={t(`settings:oauth.${app}ClientIdLabel`)} placeholder={a.example} value={s[a.id]} detail={s[a.id] || t("settings:oauth.notSetUp")} onSave={(x) => save({ [a.id]: x })} />
      <TextRow code label={t(`settings:oauth.${app}ClientSecretLabel`)} about={t(`settings:oauth.${app}ClientSecretHint`)} value={s[a.secret]} detail={t(s[a.secret] ? "mobile:settings.ai.keySet" : "mobile:settings.ai.keyMissing")} onSave={(x) => save({ [a.secret]: x })} />
      <LinkRow icon={<ExternalLink size={22} strokeWidth={1.75} />} label={t(own ? "settings:oauth.guide.openMsApp" : `settings:oauth.guide.${a.open}`)} onClick={() => openLink(own ?? a.url)} />
      <details className={css.more}>
        <summary className={css.row}>{t("settings:oauth.howTo")}</summary>
        <ol className={css.steps}>{a.steps.map((k) => <li key={k}>{t(`settings:oauth.guide.${k}`)}</li>)}</ol>
      </details>
    </Group>
  );
}

export function AppsPage({ s }: { s: Settings }) {
  const { t } = useTranslation(["mobile", "settings"]);
  return (
    <>
      <p className={css.note} style={{ padding: "0 16px" }}>{t("settings:oauth.shortDescription")}</p>
      <Cols><Col><OwnApp s={s} app="google" /></Col><Col><OwnApp s={s} app="ms" /></Col><Col><Zoom s={s} /></Col></Cols>
      <Group title={t("mobile:set.apps.more")}>
        <LinkRow icon={<ExternalLink size={22} strokeWidth={1.75} />} label={t("mobile:set.apps.guide")} onClick={() => openLink("https://github.com/DeanOpen/slim-email/blob/master/docs/oauth-setup.md")} />
      </Group>
    </>
  );
}
