import { useTranslation } from "react-i18next";
import { useState } from "react";
import { Plus, X } from "lucide-react";
import type { Settings } from "@core/ipc/types";
import { baseLanguage, languageName, TRANSLATE_LANGUAGES } from "@core/lib/translate";
import { IconButton } from "../../ui/basics";
import { useTiers } from "./ai";
import { css, Flip, Group, LinkRow, Note, PaneSheet, PickRow, save } from "./parts";

export function TranslationPage({ s }: { s: Settings }) {
  const { t, i18n } = useTranslation(["mobile", "settings"]);
  const tiers = useTiers();
  const [adding, setAdding] = useState(false);
  const name = (code: string) => languageName(code).replace(/^./, (c) => c.toLocaleUpperCase());
  const rest = TRANSLATE_LANGUAGES.filter((c) => !s.translateNever.includes(c));
  return (
    <>
      <Group title={t("settings:translate.section")} scope="shared">
        <Flip s={s} k="translateOffer" label={t("settings:translate.offer")} hint={t("settings:translate.offerHint")} />
        <PickRow
          label={t("settings:translate.target")}
          value={s.translateTarget}
          options={[["", t("settings:translate.targetApp", { language: name(baseLanguage(i18n.language)) })], ...TRANSLATE_LANGUAGES.map((c): [string, string] => [c, name(c)])]}
          onChange={(translateTarget) => save({ translateTarget })}
        />
        <PickRow<Settings["translateEngine"]>
          label={t("settings:translate.engine")}
          hint={t(`mobile:set.translate.${s.translateEngine}`)}
          value={s.translateEngine}
          options={[["llm", t("settings:translate.engine_llm")], ["on_device", t("settings:translate.engine_on_device")]]}
          onChange={(translateEngine) => save({ translateEngine })}
        />
        <PickRow
          label={t("settings:translate.route")}
          hint={t(s.translateEngine === "on_device" ? "settings:translate.routeHintFallback" : "settings:translate.routeHint")}
          value={s.aiTierTranslate}
          options={tiers}
          onChange={(aiTierTranslate) => save({ aiTierTranslate })}
        />
      </Group>
      <Group title={t("settings:translate.never")} scope="shared" note={t("settings:translate.neverHint")}>
        {s.translateNever.map((code) => (
          <div key={code} className={css.fact}>
            <span>{name(code)}</span>
            <IconButton icon={X} label={t("settings:translate.neverRemove", { language: name(code) })} onClick={() => save({ translateNever: s.translateNever.filter((c) => c !== code) })} />
          </div>
        ))}
        {rest.length > 0 && <LinkRow tone="accent" icon={<Plus size={22} strokeWidth={1.75} />} label={t("settings:translate.neverAdd")} onClick={() => setAdding(true)} />}
      </Group>
      {s.translateEngine === "on_device" && <Note>{t("mobile:set.translate.languages")}</Note>}
      {adding && (
        <PaneSheet title={t("settings:translate.neverAdd")} onClose={() => setAdding(false)}>
          <div className={css.group}>
            {rest.map((code) => (
              <LinkRow
                key={code}
                label={name(code)}
                onClick={() => {
                  save({ translateNever: [...s.translateNever, code] });
                  setAdding(false);
                }}
              />
            ))}
          </div>
        </PaneSheet>
      )}
    </>
  );
}
