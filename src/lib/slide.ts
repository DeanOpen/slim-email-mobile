/** Bring something in from the side it comes from: 1 from the right, -1 from the left, 0 not at all. */
export function slideIn(el: Element | null | undefined, from: number, distance = 28) {
  if (!el || !from || calm()) return;
  el.animate(
    [{ transform: `translateX(${Math.sign(from) * distance}px)`, opacity: 0 }, { transform: "none", opacity: 1 }],
    { duration: 280, easing: "cubic-bezier(.16,1,.3,1)" },
  );
}

export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
