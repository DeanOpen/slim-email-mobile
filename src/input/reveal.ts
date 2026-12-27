/** Space kept between the caret and the edge of what is visible. */
const GAP = 12;

/**
 * How far to scroll so the line being written shows. Positions are measured from
 * the top of the visible area; the field starts at its top when the line fits there too.
 */
export function scrollFor(line: { top: number; bottom: number }, fieldTop: number, height: number): number {
  if (line.top >= GAP && line.bottom <= height - GAP) return 0;
  if (line.bottom - fieldTop <= height - GAP) return fieldTop;
  return line.top < GAP ? line.top - GAP : line.bottom - height + GAP;
}

function scroller(el: Element): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  }
  return null;
}

/** The line the caret is on; in an empty field that is its first one. */
function lineIn(field: HTMLElement): { top: number; bottom: number } {
  const box = field.getBoundingClientRect();
  if (!field.isContentEditable) return box;
  const selection = document.getSelection();
  if (selection?.rangeCount && field.contains(selection.focusNode)) {
    const caret = document.createRange();
    caret.setStart(selection.focusNode!, selection.focusOffset);
    const at = caret.getClientRects()[0];
    if (at) return at;
    // Between two blocks a caret has no size of its own, but what it stands before does.
    const next = selection.focusNode!.childNodes[selection.focusOffset] ?? selection.focusNode;
    if (next instanceof Element && next !== field) {
      const { top } = next.getBoundingClientRect();
      return { top, bottom: top + 28 };
    }
  }
  const top = box.top + (parseFloat(getComputedStyle(field).paddingTop) || 0);
  return { top, bottom: top + 28 };
}

function reveal() {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement) || !(field.isContentEditable || field.matches("input, textarea"))) return;
  const area = scroller(field);
  if (!area) return;
  const { top } = area.getBoundingClientRect();
  const line = lineIn(field);
  const by = scrollFor({ top: line.top - top, bottom: line.bottom - top }, field.getBoundingClientRect().top - top, area.clientHeight - (parseFloat(getComputedStyle(area).scrollPaddingBottom) || 0));
  if (by) area.scrollTop += by;
}

/** Keeps what is being typed in sight: as the keyboard opens, the phone unfolds and the text grows. */
export function keepTypingInView(): () => void {
  let frame = 0;
  // After the layout has followed the new size.
  const soon = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => (frame = requestAnimationFrame(reveal)));
  };
  window.addEventListener("resize", soon);
  window.visualViewport?.addEventListener("resize", soon);
  document.addEventListener("focusin", soon);
  document.addEventListener("input", soon);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("resize", soon);
    window.visualViewport?.removeEventListener("resize", soon);
    document.removeEventListener("focusin", soon);
    document.removeEventListener("input", soon);
  };
}
