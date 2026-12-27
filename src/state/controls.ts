import { useEffect, useRef } from "react";

/** What an open screen lets shortcuts and the command menu do. Each registers itself while it is there. */
export interface Controls {
  reader: {
    find: () => void;
    expandAll: () => void;
    message: (delta: 1 | -1) => void;
    scroll: (delta: 1 | -1) => void;
    summarize: () => void;
    translate: () => void;
    quote: () => void;
    printMessage: () => void;
  };
  calendar: {
    step: (delta: 1 | -1) => void;
    today: () => void;
    view: (mode: "agenda" | "day" | "week" | "month") => void;
    add: () => void;
    calendars: () => void;
  };
}

export const controls: { [K in keyof Controls]: Controls[K] | null } = { reader: null, calendar: null };

export function useControls<K extends keyof Controls>(kind: K, impl: Controls[K], on = true) {
  const latest = useRef(impl);
  latest.current = impl;
  useEffect(() => {
    if (!on) return;
    // Always the newest version, without registering again on every render.
    const proxy = Object.fromEntries(
      Object.keys(latest.current).map((name) => [name, (...args: unknown[]) => (latest.current[name as keyof Controls[K]] as (...a: unknown[]) => void)(...args)]),
    ) as unknown as Controls[K];
    const slots = controls as Record<K, Controls[K] | null>;
    slots[kind] = proxy;
    return () => {
      if (slots[kind] === proxy) slots[kind] = null;
    };
  }, [kind, on]);
}
