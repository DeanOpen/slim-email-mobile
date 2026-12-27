import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Languages, X } from "lucide-react";
import type { MessageDetail } from "@core/ipc/types";
import {
  clearTranslation, detectMessageLanguage, dismissOffer, languageName, neverTranslates, sameLanguage, setShowOriginal,
  translateMessage, translateTarget, useTranslations,
} from "@core/lib/translate";
import { useSettings } from "@core/queries/hooks";
import { Button } from "@kit/button/button";
import SegmentedControl from "@kit/segmented-control/segmented-control";
import { TextShimmer } from "@kit/text-shimmer/text-shimmer";
import { cx, IconButton } from "../../ui/basics";
import { pickLanguage } from "./Languages";

const BAR = "mb-3 flex items-center gap-1 rounded-2xl bg-bg2 py-1 pr-1 pl-3 text-sm";
const mark = <Languages size={18} strokeWidth={1.75} className="mr-1 shrink-0 text-accent" aria-hidden />;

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
        <div role="region" aria-label={t("translate.offerLabel")} data-find-skip className={BAR}>
          {mark}
          <span className="min-w-0 flex-1 truncate text-soft">{t("translate.writtenIn", { language: languageName(found) })}</span>
          <Button variant="ghost" size="sm" className="shrink-0 text-accent!" onClick={() => void translateMessage(m, target, found)}>{t("translate.translateTo", { language: languageName(target) })}</Button>
          <IconButton icon={ChevronDown} label={t("translate.more")} onClick={() => pickLanguage(t("translate.more"), { message: m, source: found, current: null, never: t("translate.neverFor", { language: languageName(found) }) })} />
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
      <div role="region" aria-label={t("translate.barLabel")} data-find-skip className={BAR}>
        {mark}
        <span role="status" className={cx("min-w-0 flex-1", !busy && !failed && "sr-only")}>
          {busy ? <TextShimmer>{t("translate.translating", { language: languageName(entry.target) })}</TextShimmer>
            : failed ? <span className="line-clamp-2">{t("translate.failed")}. {entry.error}</span>
              : original ? t("translate.showingOriginal", { language }) : source ? t("translate.translatedFrom", { language }) : t("translate.translated")}
        </span>
        {failed && <Button variant="ghost" size="sm" className="shrink-0 text-accent!" onClick={() => void translateMessage(m, entry.target, entry.source)}>{t("translate.retry")}</Button>}
        {!busy && !failed && (
          <div className="min-w-0 flex-1">
            <SegmentedControl
              label={t("translate.barLabel")}
              value={original ? "original" : "translation"}
              options={[{ value: "original", label: source ? languageName(source) : t("translate.original") }, { value: "translation", label: languageName(entry.target) }]}
              onValueChange={(next) => setShowOriginal(m.id, next === "original")}
            />
          </div>
        )}
        <IconButton icon={ChevronDown} label={t("translate.more")} onClick={() => pickLanguage(t("translate.more"), { message: m, source, current: entry.target })} />
        <IconButton icon={X} label={t("translate.close")} onClick={() => clearTranslation(m.id)} />
      </div>
      {!original && entry.text && <div lang={entry.target} dir="auto" className="pb-4 leading-relaxed break-words whitespace-pre-wrap select-text">
        {entry.text}
        {/* Who translated it, since that is also who got to read it. */}
        {entry.phase === "done" && entry.engine && <p data-find-skip className="pt-4 text-xs text-muted select-none">{entry.engine === "on_device" ? t("translate.onDevice") : entry.engine}</p>}
      </div>}
      {/* Dimmed below while the first words are on their way, gone once there is something to read. */}
      <div hidden={!original && !!entry.text} className={busy && !original ? "opacity-50" : undefined}>{children}</div>
    </>
  );
}
