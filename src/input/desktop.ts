import { useEffect } from "react";

/**
 * The mouse and keyboard layer. Nothing here is needed to use the app: it
 * switches on when a mouse moves or a shortcut (commands.ts) is pressed: a docked
 * phone, a tablet with a keyboard. Touching the screen switches it off again.
 */
export function useDesktopInput() {
  useEffect(() => {
    const root = document.documentElement;
    const pointer = (e: PointerEvent) => {
      root.dataset.pointer = e.pointerType === "mouse" ? "mouse" : "touch";
      if (e.type === "pointerdown") delete root.dataset.keys;
    };
    window.addEventListener("pointermove", pointer, { passive: true });
    window.addEventListener("pointerdown", pointer, { passive: true });
    return () => {
      window.removeEventListener("pointermove", pointer);
      window.removeEventListener("pointerdown", pointer);
    };
  }, []);
}
