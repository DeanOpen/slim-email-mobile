import type { ReactNode } from "react";
import css from "./assistant.module.css";

/** The small part of Markdown answers use. Citations are marks, not buttons:
 *  the sources listed below are the full-size targets. */
export function Answer({ text, sources }: { text: string; sources: number }) {
  // A number with no source behind it would send people looking for nothing.
  const inline = (part: string) => format(part, sources);
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let lines: string[] = [];
  const flush = () => {
    const para = lines.join("\n");
    // A paragraph wholly in _underscores_ is an aside, such as what was searched.
    const aside = /^_(.+)_$/s.exec(para);
    if (para) blocks.push(<p key={blocks.length} data-aside={aside ? "" : undefined}>{inline(aside ? aside[1] : para)}</p>);
    if (list) {
      const Tag = list.ordered ? "ol" : "ul";
      blocks.push(<Tag key={blocks.length}>{list.items.map((x, i) => <li key={i}>{inline(x)}</li>)}</Tag>);
    }
    lines = [];
    list = null;
  };
  for (const line of text.split("\n")) {
    const item = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(line);
    if (item) {
      const ordered = item[1] != null;
      if (!list || list.ordered !== ordered) {
        flush();
        list = { ordered, items: [] };
      }
      list.items.push(item[2]);
    } else if (!line.trim()) flush();
    else {
      if (list) flush();
      lines.push(line.replace(/^#{1,4}\s+/, ""));
    }
  }
  flush();
  return <div className={css.answer}>{blocks}</div>;
}

function format(text: string, sources: number): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[\d{1,3}\]|\n)/).map((part, i) => {
    if (part === "\n") return <br key={i} />;
    if (/^\[\d+\]$/.test(part)) {
      const n = Number(part.slice(1, -1));
      return n >= 1 && n <= sources ? <span key={i} className={css.cite}>{n}</span> : null;
    }
    if (/^`.+`$/.test(part)) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.startsWith("**") && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>;
    return part;
  });
}
