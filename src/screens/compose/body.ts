import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { activeMention } from "@core/lib/mentions";
import { escapeHtml, isHtmlEmpty } from "@core/lib/richtext";
import { sanitizeSignatureHtml, SIGNATURE_CLASS, stripSignature, wrapSignature } from "@core/lib/signatures";
import { call } from "@core/ipc/commands";
import type { Address } from "@core/ipc/types";
import { addressName } from "@core/lib/format";

export interface Body {
  html: () => string;
  /** Everything, replaced. */
  set: (html: string) => void;
  insertHtml: (html: string) => void;
  insertText: (text: string) => void;
  format: (command: string, value?: string) => void;
  focus: () => void;
  /** Nothing written yet; a signature alone doesn't count. */
  empty: boolean;
  /** Something is selected, or was before another field took over. */
  selected: () => boolean;
  onInput: () => void;
  mention: { people: Address[]; pick: (person: Address) => void } | null;
}

const HOLD = "\ue000";

/** Only harmless markup gets into the page. The filter drops classes, so the signature's block, which has to be found again later, goes around it. */
export function cleanBody(html: string): string {
  const page = document.createElement("template");
  page.innerHTML = html;
  const signature = page.content.querySelector(`.${SIGNATURE_CLASS}`);
  if (!signature) return sanitizeSignatureHtml(html);
  const inner = sanitizeSignatureHtml(signature.innerHTML);
  signature.replaceWith(HOLD);
  return sanitizeSignatureHtml(page.innerHTML).replace(HOLD, () => wrapSignature(inner));
}

const SHORTCUT = /(?:^|\s);([a-z0-9_-]+)[ \u00a0]$/i;

/** The words being written. The page owns them; React only hears about them. */
export function useBody(el: RefObject<HTMLDivElement | null>, first: string, hooks: {
  changed: () => void;
  expand: (shortcut: string) => string | null;
  mentioned: (person: Address) => void;
  accountId: number | undefined;
}): Body {
  const text = useRef(first);
  const caret = useRef<Range | null>(null);
  const latest = useRef(hooks);
  latest.current = hooks;
  const [empty, setEmpty] = useState(() => isHtmlEmpty(stripSignature(first)));
  const [people, setPeople] = useState<Address[]>([]);
  const lookup = useRef(0);

  const read = useCallback(() => {
    const root = el.current!;
    // Browsers leave a stray <br> behind; clear it so the hint returns.
    if (isHtmlEmpty(root.innerHTML) && !root.querySelector("img, li")) root.innerHTML = "";
    text.current = root.innerHTML;
    setEmpty(isHtmlEmpty(stripSignature(text.current)));
    latest.current.changed();
  }, [el]);

  /** The words before the caret, when it stands in plain text. */
  const before = useCallback(() => {
    const s = document.getSelection();
    const node = s?.anchorNode;
    if (!s?.isCollapsed || !(node instanceof Text) || !el.current?.contains(node)) return null;
    return { node, at: s.anchorOffset, words: node.data.slice(0, s.anchorOffset) };
  }, [el]);

  const back = useCallback(() => {
    const root = el.current!;
    if (document.activeElement === root) return;
    const saved = caret.current;
    root.focus({ preventScroll: true });
    if (!saved || !root.contains(saved.startContainer)) return;
    const s = document.getSelection()!;
    s.removeAllRanges();
    s.addRange(saved);
  }, [el]);

  const write = useCallback((command: string, value?: string) => {
    back();
    document.execCommand(command, false, value);
    read();
  }, [back, read]);

  const swap = useCallback((node: Text, from: number, to: number, words: string) => {
    const s = document.getSelection()!;
    s.setBaseAndExtent(node, from, node, to);
    document.execCommand("insertText", false, words);
    read();
  }, [read]);

  const api = useMemo(() => ({
    html: () => text.current,
    set: (html: string) => {
      el.current!.innerHTML = cleanBody(html);
      caret.current = null;
      read();
    },
    insertHtml: (html: string) => write("insertHTML", sanitizeSignatureHtml(html)),
    insertText: (words: string) => write("insertText", words),
    format: write,
    focus: back,
    selected: () => !!caret.current && !caret.current.collapsed,
  }), [el, read, write, back]);

  // Tools and sheets take the focus; what they insert belongs where the caret was.
  useEffect(() => {
    const watch = () => {
      const s = document.getSelection();
      if (s?.rangeCount && el.current?.contains(s.anchorNode)) caret.current = s.getRangeAt(0).cloneRange();
    };
    document.addEventListener("selectionchange", watch);
    return () => document.removeEventListener("selectionchange", watch);
  }, [el]);

  const onInput = () => {
    read();
    const at = before();
    const shortcut = at && SHORTCUT.exec(at.words);
    if (shortcut) {
      const words = latest.current.expand(shortcut[1]);
      if (words != null) swap(at.node, at.at - shortcut[1].length - 2, at.at, words);
    }
    const asked = at && activeMention(at.words);
    const turn = ++lookup.current;
    if (!asked) return setPeople([]);
    void call("list_contacts", { prefix: asked.query, accountId: latest.current.accountId, limit: 6 })
      .then((found) => turn === lookup.current && setPeople(found), () => {});
  };

  const pick = (person: Address) => {
    setPeople([]);
    latest.current.mentioned(person);
    back();
    const at = before();
    const asked = at && activeMention(at.words);
    if (asked) swap(at.node, asked.at, at.at, `@${addressName(person)} `);
  };

  return { ...api, empty, onInput, mention: people.length > 0 ? { people, pick } : null };
}

export const quoteBlock = (text: string) => `<blockquote>${escapeHtml(text).replace(/\n/g, "<br>")}</blockquote><div><br></div>`;
