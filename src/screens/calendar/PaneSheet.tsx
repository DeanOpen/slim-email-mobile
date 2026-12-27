import { useState, type ReactNode } from "react";
import { BottomSheet } from "../../kit/bottom-sheet/bottom-sheet";
import type { Rect } from "../../layout/layout";

/** The kit's bottom sheet, mounted while open. `children` gets the function that closes it. */
export function PaneSheet({
  title, region, detents, actions, onClose, children,
}: { title: string; actions?: (close: () => void) => ReactNode; region: Rect; detents?: number[]; onClose: () => void; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(true);
  const close = () => {
    setOpen(false);
    // Let it slide away before the screen forgets what it was showing.
    setTimeout(onClose, 320);
  };
  return (
    <BottomSheet title={title} open={open} onOpenChange={(next) => !next && close()} region={region} detents={detents} actions={actions?.(close)}>
      {children(close)}
    </BottomSheet>
  );
}
