import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Settings2, X } from "lucide-react";
import type { MessageDetail } from "@core/ipc/types";
import { languageName, neverOfferFor, sameLanguage, TRANSLATE_LANGUAGES, translateMessage } from "@core/lib/translate";
import { SearchField } from "@kit/search-field/search-field";
import { closeSheet, openPanel, openSettings } from "../../state/mobile";
import { cx } from "../../ui/basics";
import { SheetRow } from "../../ui/Sheet";

const KEY = "slimemail.languages", KEPT = 4;

/** The languages someone last translated to, newest first. */
export function recentLanguages(raw: string | null, known: readonly string[] = TRANSLATE_LANGUAGES): string[] {
  try {
    const saved: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(saved) ? [...new Set(saved as string[])].filter((x) => known.includes(x)).slice(0, KEPT) : [];
  } catch {
    return [];
  }
}
const stored = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();
/** By its name in the app's language, its own name, or its code; accents don't matter. */
export const matches = (code: string, query: string) =>
  [languageName(code), languageName(code, code), code].some((name) => plain(name).includes(plain(query.trim())));
const capital = (name: string) => name.replace(/^./u, (c) => c.toLocaleUpperCase());

interface Choice { message: MessageDetail; source: string | null; current: string | null; never?: string }

export function pickLanguage(title: string, choice: Choice) {
  openPanel("language", title, <Languages {...choice} />, "reader");
}

function Languages({ message, source, current, never }: Choice) {
  const { t } = useTranslation("mobile");
  const [query, setQuery] = useState("");
  const [recent] = useState(() => recentLanguages(stored()));
  const all = TRANSLATE_LANGUAGES.filter((code) => !source || !sameLanguage(code, source));
  const found = all.filter((code) => matches(code, query));
  const first = query.trim() ? [] : recent.filter((code) => (all as readonly string[]).includes(code));

  const choose = (code: string) => {
    try {
      localStorage.setItem(KEY, JSON.stringify([code, ...recent.filter((x) => x !== code)].slice(0, KEPT)));
    } catch {
      /* just not remembered */
    }
    closeSheet();
    void translateMessage(message, code, source);
  };
  const row = (code: string) => {
    const on = code === current;
    const name = languageName(code), own = languageName(code, code);
    return (
      <button
        key={code}
        type="button"
        aria-current={on || undefined}
        onClick={() => choose(code)}
        className={cx("-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 text-left active:bg-bg2 over:bg-bg2", on && "font-medium text-accent")}
      >
        <span className="min-w-0 flex-1 truncate">{capital(name)}</span>
        {plain(own) !== plain(name) && <span lang={code} className="min-w-0 shrink truncate text-sm font-normal text-muted">{capital(own)}</span>}
        <Check size={18} strokeWidth={2} aria-hidden className={cx("shrink-0", !on && "invisible")} />
      </button>
    );
  };
  const heading = (text: string) => <h3 className="pt-4 pb-1 text-sm font-medium text-muted">{text}</h3>;
  return (
    <>
      <div className="pb-1 [&_label]:sr-only">
        <SearchField label={t("languages.find")} placeholder={t("languages.find")} value={query} onValueChange={setQuery} onKeyDown={(e) => { if (e.key === "Enter" && found.length > 0) choose(found[0]); }} />
      </div>
      {first.length > 0 && <>{heading(t("languages.recent"))}{first.map(row)}</>}
      {!query.trim() && heading(t("languages.all"))}
      {found.filter((code) => !first.includes(code)).map(row)}
      {found.length === 0 && <p className="py-6 text-center text-muted">{t("languages.none")}</p>}
      {!query.trim() && (
        <div className="mt-3 border-t border-line-soft pt-2">
          {never && source && <SheetRow icon={<X size={20} strokeWidth={1.75} />} label={never} onClick={() => { closeSheet(); void neverOfferFor(source); }} />}
          <SheetRow icon={<Settings2 size={20} strokeWidth={1.75} />} label={t("languages.settings")} onClick={() => { closeSheet(); openSettings("ai"); }} />
        </div>
      )}
    </>
  );
}
