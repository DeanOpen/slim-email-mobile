import { createContext, useContext } from "react";
import type { Rect } from "../../layout/layout";

/** Where sheets opened from the current screen may rise. */
export const SheetRegion = createContext<Rect | null>(null);

export function useSheetRegion(): Rect {
  return useContext(SheetRegion) ?? { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
}
