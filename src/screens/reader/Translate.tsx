import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Languages, X } from "lucide-react";
import type { MessageDetail } from "@core/ipc/types";
import {
  clearTranslation, detectMessageLanguage, dismissOffer, languageName, neverOfferFor, neverTranslates, sameLanguage, setShowOriginal, TRANSLATE_LANGUAGES,
  translateMessage, translateTarget, useTranslations,
} from "@core/lib/translate";
import { useSettings } from "@core/queries/hooks";
import { TextShimmer } from "@kit/text-shimmer/text-shimmer";
import { closeSheet, openPanel } from "../../state/mobile";
import { IconButton, TextButton } from "../../ui/basics";
import { SheetRow } from "../../ui/Sheet";

const icon = <Languages size={22} strokeWidth={1.75} />;

/** Every language, named in the app's language with its own name below. */
export function pickLanguage(m: MessageDetail, source: string | null, title: string, offered?: { never: string }) {
  openPanel("language", title, (
    <>
      {offered && source && <SheetRow icon={<X size={22} strokeWidth={1.75} />} label={offered.never} onClick={() => { closeSheet(); void neverOfferFor(source); }} />}
      {TRANSLATE_LANGUAGES.filter((code) => !source || !sameLanguage(code, source)).map((code) => (
        <SheetRow key={code} icon={icon} label={languageName(code)} note={languageName(code, code)} onClick={() => { closeSheet(); void translateMessage(m, code, source); }} />
      ))}
    </>
  ), "reader");
}

/** Mail in another language offers a translation; one that is asked for takes the text's place, with the original a tap away. */
export function Translate({ message: m, children }: { message: MessageDetail; children: ReactNode }) {
  const { t } = useTranslation("thread");
  const { data: settings } = useSettings();
  const entry = useTranslations((s) => s.entries[m.id]);
  const dismissed = useTranslations((s) => s.dismissed[m.id] === true);
  const [found, setFound] = useState<string | null>(null);
  const target = translateTarget(settings);
  const ready = m.bodyState === "cached" || !!m.textBody || !!m.htmlBody;
  useEffect(() => {
    if (!ready || m.isOutgoing) return;
    let live = true;
    void detectMessageLanguage(m).then((d) => live && d && d.confidence >= 0.7 && setFound(d.code));
    return () => {
      live = false;
    };
    // Detected once per message; its text arriving asks again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.id, ready]);

  const source = entry?.source ?? found;
  if (!entry) {
    const offer = found && settings?.translateOffer !== false && !dismissed && !sameLanguage(found, target) && !neverTranslates(settings, found);
    if (!offer) return children;
    return (
      <>
        <div role="region" aria-label={t("translate.offerLabel")} data-find-skip className="mb-3 flex flex-wrap items-center gap-1 rounded-2xl bg-bg2 p-1 pl-4 text-sm">
          <span className="min-w-44 flex-1 py-1">{t("translate.writtenIn", { language: languageName(found) })}</span>
          <TextButton onClick={() => void translateMessage(m, target, found)}>{t("translate.translateTo", { language: languageName(target) })}</TextButton>
          <IconButton icon={ChevronDown} label={t("translate.more")} onClick={() => pickLanguage(m, found, t("translate.more"), { never: t("translate.neverFor", { language: languageName(found) }) })} />
          <IconButton icon={X} label={t("translate.dismiss")} onClick={() => dismissOffer(m.id)} />
        </div>
        {children}
      </>
    );
  }
  const busy = entry.phase === "translating";
  const failed = entry.phase === "error";
  const original = entry.showOriginal || failed;
  const language = source ? languageName(source) : "";
  return (
    <>
      <div role="region" aria-label={t("translate.barLabel")} data-find-skip className="mb-3 flex flex-wrap items-center gap-1 rounded-2xl bg-bg2 p-1 pl-4 text-sm">
        <span className="min-w-32 flex-1 py-1" role="status">
          {busy ? <TextShimmer>{t("translate.translating", { language: languageName(entry.target) })}</TextShimmer>
            : failed ? `${t("translate.failed")}. ${entry.error ?? ""}`
              : original ? t("translate.showingOriginal", { language }) : source ? t("translate.translatedFrom", { language }) : t("translate.translated")}
          {entry.phase === "done" && entry.engine && <span className="block text-muted">{entry.engine === "on_device" ? t("translate.onDevice") : entry.engine}</span>}
        </span>
        {failed && <TextButton onClick={() => void translateMessage(m, entry.target, entry.source)}>{t("translate.retry")}</TextButton>}
        {!failed && <TextButton onClick={() => setShowOriginal(m.id, !original)}>{t(original ? "translate.translation" : "translate.original")}</TextButton>}
        <IconButton icon={ChevronDown} label={t("translate.more")} onClick={() => pickLanguage(m, source, t("translate.more"))} />
        <IconButton icon={X} label={t("translate.close")} onClick={() => clearTranslation(m.id)} />
      </div>
      {!original && entry.text && <div lang={entry.target} dir="auto" className="pb-4 leading-relaxed break-words whitespace-pre-wrap select-text">{entry.text}</div>}
      {/* Dimmed below while the first words are on their way, gone once there is something to read. */}
      <div hidden={!original && !!entry.text} className={busy && !original ? "opacity-50" : undefined}>{children}</div>
    </>
  );
}
