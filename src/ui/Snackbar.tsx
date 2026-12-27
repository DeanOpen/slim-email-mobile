import { useEffect, useState } from "react";
import { useUi } from "@core/stores/ui";
import { UndoToast } from "../kit/undo-toast/undo-toast";

/** The latest message from the shared store, just above the bar it came from. */
export function Snackbar({ left, width, bottom }: { left: number; width: number; bottom: number }) {
  const toast = useUi((s) => s.toasts.at(-1));
  const [, tick] = useState(0);
  const counts = !!toast?.message.includes("{s}");
  useEffect(() => {
    if (!counts) return;
    const timer = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(timer);
  }, [counts]);
  const seconds = toast ? Math.max(0, Math.ceil((toast.expiresAt - Date.now()) / 1000)) : 0;
  return (
    <div className="pointer-events-none absolute z-30" style={{ left, width, bottom }}>
      <UndoToast
        toast={toast && { ...toast, message: toast.message.replace("{s}", String(seconds)) }}
        onDismiss={(id) => useUi.getState().dismissToast(id)}
      />
    </div>
  );
}
