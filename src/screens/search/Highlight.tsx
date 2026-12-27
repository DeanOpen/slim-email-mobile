import { fold } from "@core/components/search/searchSyntax";
import css from "./search.module.css";

/** `text` with every searched word marked, accents and capitals ignored. */
export function Highlight({ text, terms }: { text: string; terms: string[] }) {
  const words = terms.map(fold).filter(Boolean);
  if (words.length === 0) return text;
  // Folded one character at a time, so positions still line up with the text.
  const plain = [...text].map((c) => {
    const f = fold(c);
    return f.length === c.length ? f : c;
  }).join("");
  const spans: [number, number][] = [];
  for (const word of words) {
    for (let at = plain.indexOf(word); at >= 0; at = plain.indexOf(word, at + word.length)) spans.push([at, at + word.length]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  const out = [];
  let done = 0;
  for (const [from, to] of spans) {
    if (to <= done) continue;
    const start = Math.max(from, done);
    out.push(text.slice(done, start), <mark key={start} className={css.mark}>{text.slice(start, to)}</mark>);
    done = to;
  }
  return <>{out}{text.slice(done)}</>;
}
