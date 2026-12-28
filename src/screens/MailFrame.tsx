import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { adaptDocumentForDarkMode, fixInvisibleText, fixUnreadableOnDark, prefersLightPage } from "@core/lib/emailDark";
import { emailFrameHeight, FRAME_MAX_PX, pinViewportUnits } from "@core/lib/emailFrame";
import { splitQuotedHtml, trimTrailingEmptyHtml } from "@core/lib/quotes";
import { useSettings } from "@core/queries/hooks";
import { onKey } from "../input/commands";
import { openLink } from "../native";
import { attachTouch, type TouchHandlers } from "../input/touch";
import { TextButton } from "../ui/basics";
import { QuoteToggle } from "./QuoteToggle";

/**
 * An HTML email in a sandboxed frame: no scripts, no network except images the
 * reader asked for, and no way to navigate the app. Same rules as on desktop.
 */
export function MailFrame({ html, theme, swipe }: { html: string; theme: string; swipe: TouchHandlers }) {
  const { t } = useTranslation();
  const frame = useRef<HTMLIFrameElement>(null);
  const cleanup = useRef<() => void>(undefined);
  const swipeRef = useRef(swipe);
  swipeRef.current = swipe;
  const [height, setHeight] = useState<number | null>(null);
  const [allowed, setAllowed] = useState(false);
  const [showQuote, setShowQuote] = useState(false);
  const { data: settings } = useSettings();
  const images = allowed || settings?.loadRemoteImages === true;
  const [visible, quote] = useMemo(() => splitQuotedHtml(html), [html]);
  const shown = showQuote || !quote ? html : visible;
  const remote = useMemo(
    () =>
      /<img\b[^>]*\bsrc\s*=\s*["']?\s*https?:/i.test(html) ||
      /background(?:-image)?\s*[:=][^;"']*url\(\s*["']?\s*https?:/i.test(html),
    [html],
  );

  const srcDoc = useMemo(() => {
    const root = getComputedStyle(document.documentElement);
    const v = (name: string, fallback: string) => root.getPropertyValue(name).trim() || fallback;
    const text = v("--text", "#222");
    const muted = v("--text-muted", "#666");
    const accent = v("--accent", "#714cb6");
    const body = pinViewportUnits(trimTrailingEmptyHtml(shown), { width: window.innerWidth, height: window.innerHeight });
    const csp = `default-src 'none'; style-src 'unsafe-inline'; img-src data: cid:${images ? " http: https:; upgrade-insecure-requests" : ""}`;
    return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="referrer" content="no-referrer"><base target="_top">
<style>
  :root { color-scheme: ${v("--iframe-scheme", "light")}; }
  html, body { margin: 0; padding: 0; background: transparent; height: auto !important; min-height: 0 !important; }
  html { overflow-y: hidden !important; font-size: ${root.fontSize}; -webkit-text-size-adjust: 100%; }
  body { position: relative; display: flow-root; overflow-wrap: break-word; color: ${text};
    font: 1rem/1.6 ui-sans-serif, system-ui, -apple-system, Roboto, sans-serif;
    -webkit-user-select: text; user-select: text; }
  a { color: ${accent}; text-underline-offset: 2px; }
  img { max-width: 100%; } img[width] { height: auto; } table { max-width: 100%; }
  hr { border: 0; height: 1px; background: color-mix(in srgb, ${text} 14%, transparent); margin: 1.25em 0; }
  pre { white-space: pre-wrap; }
  blockquote { border-left: 3px solid color-mix(in srgb, ${accent} 45%, transparent);
    margin: 0.8em 0; padding: 2px 0 2px 14px; color: ${muted}; }
</style></head><body>${body}</body></html>`;
    // `theme` is read through the computed style above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, images, theme]);

  const measure = () => {
    const doc = frame.current?.contentDocument;
    const root = doc?.documentElement;
    if (!root || !doc?.body) return;
    const content = Math.max(root.getBoundingClientRect().height, doc.body.getBoundingClientRect().height);
    const overflow = root.scrollHeight > root.clientHeight + 1 ? root.scrollHeight : null;
    const hScrollbar = Math.max(0, (doc.defaultView?.innerHeight ?? 0) - root.clientHeight);
    const next = emailFrameHeight({ content, overflow, hScrollbar });
    if (next > FRAME_MAX_PX) root.style.setProperty("overflow-y", "auto", "important");
    setHeight(Math.min(next, FRAME_MAX_PX));
  };

  /** Shrink fixed-width layouts to fit, once per width and never past 55%. */
  const fit = () => {
    const el = frame.current;
    const body = el?.contentDocument?.body;
    if (!el || !body) return;
    body.style.removeProperty("zoom");
    const natural = body.scrollWidth;
    if (el.clientWidth > 200 && natural > el.clientWidth + 4) {
      body.style.setProperty("zoom", String(Math.max(0.55, el.clientWidth / natural)));
    }
  };

  const onLoad = () => {
    const doc = frame.current?.contentDocument;
    if (!doc?.body) return;
    cleanup.current?.();
    const root = getComputedStyle(document.documentElement);
    const v = (name: string) => root.getPropertyValue(name).trim();
    if (v("--iframe-scheme") === "dark") {
      if (prefersLightPage(doc.body)) {
        // Can't be recoloured safely: show it as designed, on a light page.
        doc.documentElement.style.colorScheme = "light";
        Object.assign(doc.body.style, { background: "#fff", color: "#202124", padding: "16px", borderRadius: "12px" });
      } else {
        adaptDocumentForDarkMode(doc.body);
        fixUnreadableOnDark(doc.body, v("--bg1"), v("--text"));
      }
    } else fixInvisibleText(doc.body, v("--text"));
    fit();
    measure();

    let width = frame.current!.clientWidth;
    const content = new ResizeObserver(measure);
    content.observe(doc.body);
    const box = new ResizeObserver(() => {
      if (!frame.current || frame.current.clientWidth === width) return;
      width = frame.current.clientWidth;
      fit();
      measure();
    });
    box.observe(frame.current!);
    doc.addEventListener("load", measure, true);
    doc.addEventListener("click", (e) => {
      const link = (e.target as Element | null)?.closest?.("a[href],area[href]") as HTMLAnchorElement | null;
      if (!link) return;
      e.preventDefault();
      openLink(link.href);
    }, true);
    doc.addEventListener("keydown", onKey);
    // "Quote in reply" listens to the page; text chosen in here counts too.
    doc.addEventListener("selectionchange", () => document.dispatchEvent(new Event("selectionchange")));
    // Touches in here never reach the page around it, so swiping between
    // conversations has to listen inside too. Wide mail keeps its own panning.
    const wide = doc.documentElement.scrollWidth > doc.documentElement.clientWidth + 4;
    if (!wide) doc.documentElement.style.touchAction = "pan-y pinch-zoom";
    const detach = wide ? undefined : attachTouch(doc, {
      width: () => swipeRef.current.width(),
      accepts: (e) => swipeRef.current.accepts?.(e) ?? true,
      onDrag: (...a) => swipeRef.current.onDrag?.(...a),
      onDrop: (...a) => swipeRef.current.onDrop?.(...a),
    });
    cleanup.current = () => {
      content.disconnect();
      box.disconnect();
      detach?.();
    };
  };
  useEffect(() => () => cleanup.current?.(), []);

  return (
    <div>
      {remote && !images && (
        <div className="mb-3 flex items-center gap-2 rounded-2xl bg-bg2 p-1 pl-4 text-sm">
          <span className="min-w-0 flex-1 py-2">{t("thread:remoteImages.hidden")}</span>
          <TextButton onClick={() => setAllowed(true)}>{t("thread:remoteImages.load")}</TextButton>
        </div>
      )}
      <iframe
        ref={frame}
        data-app-iframe
        title={t("thread:messageBodyTitle")}
        sandbox="allow-same-origin"
        referrerPolicy="no-referrer"
        srcDoc={srcDoc}
        onLoad={onLoad}
        className="block w-full border-0"
        style={{ height: height ?? 160, opacity: height == null ? 0 : 1 }}
      />
      {quote && <QuoteToggle open={showQuote} onToggle={() => setShowQuote(!showQuote)} />}
    </div>
  );
}
