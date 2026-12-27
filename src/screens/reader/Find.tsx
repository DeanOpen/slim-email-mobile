import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { IconButton } from "../../ui/basics";

/* Matches are painted with the highlight API: nothing in the page or in an
   email's own document changes, so nothing is measured or laid out again. */
const ALL = "mail-find", NOW = "mail-find-now";
const LIMIT = 1000;
interface Match { range: Range; doc: Document; frame: HTMLIFrameElement | null }
type Win = Window & typeof globalThis;
const styled = new WeakSet<Document>();

function collect(root: HTMLElement, query: string): Match[] {
  const words = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu");
  const found: Match[] = [];
  const scan = (from: Node, doc: Document, frame: HTMLIFrameElement | null) => {
    const walker = doc.createTreeWalker(from, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node && found.length < LIMIT; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!el || el.closest("script, style, textarea, [data-find-skip]") || el.getClientRects().length === 0) continue;
      for (const hit of (node.nodeValue ?? "").matchAll(words)) {
        const range = doc.createRange();
        range.setStart(node, hit.index);
        range.setEnd(node, hit.index + hit[0].length);
        found.push({ range, doc, frame });
      }
    }
  };
  scan(root, document, null);
  for (const frame of root.querySelectorAll<HTMLIFrameElement>("iframe[data-app-iframe]")) {
    if (frame.contentDocument?.body) scan(frame.contentDocument.body, frame.contentDocument, frame);
  }
  // Page text and email bodies take turns on screen: Next walks down the page.
  return found.map((m) => ({ m, y: top(m) })).sort((a, b) => a.y - b.y).map((x) => x.m);
}
const top = (m: Match) => (m.frame?.getBoundingClientRect().top ?? 0) + m.range.getBoundingClientRect().top;

function paint(matches: Match[], now: number, docs: Set<Document>) {
  for (const doc of docs) {
    const win = doc.defaultView as Win | null;
    if (!win?.CSS?.highlights || !win.Highlight) continue;
    if (!styled.has(doc)) {
      const sheet = new win.CSSStyleSheet();
      sheet.replaceSync(`::highlight(${ALL}){background-color:rgba(255,214,10,.45);color:inherit}::highlight(${NOW}){background-color:rgba(255,149,0,.9);color:#111}`);
      doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
      styled.add(doc);
    }
    const here = matches.filter((m) => m.doc === doc);
    win.CSS.highlights.set(ALL, new win.Highlight(...here.filter((m) => m !== matches[now]).map((m) => m.range)));
    win.CSS.highlights.set(NOW, new win.Highlight(...here.filter((m) => m === matches[now]).map((m) => m.range)));
  }
}

export function FindBar({ scroller, signal, onClose }: { scroller: RefObject<HTMLDivElement | null>; /** Changes when find is asked for again: back to the field. */ signal: number; onClose: () => void }) {
  const { t } = useTranslation("thread");
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<Match[]>([]);
  const [now, setNow] = useState(0);
  const docs = useRef(new Set<Document>());
  useEffect(() => input.current?.select(), [signal]);
  useEffect(() => {
    const q = query.trim();
    const timer = setTimeout(() => {
      const next = q ? collect(scroller.current!, q) : [];
      next.forEach((m) => docs.current.add(m.doc));
      setMatches(next);
      setNow(0);
    }, 120);
    return () => clearTimeout(timer);
  }, [query, scroller]);
  useEffect(() => {
    paint(matches, now, docs.current);
    const m = matches[now];
    const el = scroller.current;
    if (!m || !el) return;
    const box = el.getBoundingClientRect();
    const y = top(m);
    if (y < box.top + 24 || y > box.bottom - 48) el.scrollTop += y - box.top - box.height / 3;
  }, [matches, now, scroller]);
  useEffect(() => {
    const seen = docs.current;
    return () => seen.forEach((doc) => {
      const marks = (doc.defaultView as Win | null)?.CSS?.highlights;
      marks?.delete(ALL);
      marks?.delete(NOW);
    });
  }, []);
  const go = (delta: 1 | -1) => matches.length > 0 && setNow((n) => (n + delta + matches.length) % matches.length);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter") go(e.shiftKey ? -1 : 1);
    else if (e.key === "Escape") onClose();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div role="search" className="flex shrink-0 items-center gap-1 border-b border-line-soft px-3 pb-2">
      <input
        ref={input}
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onKeyDown}
        aria-label={t("find.placeholder")}
        placeholder={t("find.placeholder")}
        enterKeyHint="search"
        spellCheck={false}
        className="h-11 min-w-0 flex-1 rounded-xl bg-bg2 px-3 outline-none"
      />
      <span role="status" className="min-w-14 text-center text-sm text-muted tabular-nums">
        {query.trim() && (matches.length ? t("find.count", { current: now + 1, total: matches.length >= LIMIT ? `${LIMIT}+` : matches.length }) : t("find.none"))}
      </span>
      <IconButton icon={ChevronUp} label={t("find.previous")} disabled={!matches.length} onClick={() => go(-1)} />
      <IconButton icon={ChevronDown} label={t("find.next")} disabled={!matches.length} onClick={() => go(1)} />
      <IconButton icon={X} label={t("find.close")} onClick={onClose} />
    </div>
  );
}
