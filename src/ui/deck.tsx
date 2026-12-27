import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** The lower half of a half-open device. Whichever screen is on top draws its
 *  controls there; null when the device is flat. */
export const DeckContext = createContext<HTMLElement | null>(null);

export function useDeck() {
  return useContext(DeckContext);
}

export function InDeck({ children }: { children: ReactNode }) {
  const deck = useDeck();
  return deck ? createPortal(children, deck) : null;
}
