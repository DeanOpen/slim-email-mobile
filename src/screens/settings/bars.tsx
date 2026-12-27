import { useState } from "react";
import { css } from "./parts";

/** One series over time. A tap, the mouse or the arrow keys read out a bar;
 *  screen readers get every value as the bar's name. */
export function Bars({ label, bars }: { label: string; bars: { key: string; value: number; text: string }[] }) {
  const [at, setAt] = useState<number | null>(null);
  const top = Math.max(1, ...bars.map((b) => b.value));
  const step = (e: React.KeyboardEvent, i: number) => {
    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : null;
    if (to == null || !bars[to]) return;
    e.preventDefault();
    (e.currentTarget.parentElement?.children[to] as HTMLElement).focus();
  };
  return (
    <figure style={{ margin: 0 }}>
      <figcaption className={css.readout}>{(at != null && bars[at]?.text) || label}</figcaption>
      <div role="group" aria-label={label} className={css.bars} style={bars.length > 45 ? { gap: 1 } : undefined} onPointerLeave={() => setAt(null)}>
        {bars.map((b, i) => (
          <button
            key={i}
            type="button"
            tabIndex={i === (at ?? bars.length - 1) ? 0 : -1}
            aria-label={b.text}
            data-on={at === i || undefined}
            onPointerEnter={() => setAt(i)}
            onFocus={() => setAt(i)}
            onClick={() => setAt(i)}
            onKeyDown={(e) => step(e, i)}
          >
            <span style={{ height: `${(b.value / top) * 100}%` }} />
          </button>
        ))}
      </div>
      <p className={css.ends}><span>{bars[0]?.key}</span><span>{bars.at(-1)?.key}</span></p>
    </figure>
  );
}
