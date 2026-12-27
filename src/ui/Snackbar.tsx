import { useEffect, useState } from "react";
import { useUi, type ToastItem } from "@core/stores/ui";
import { useTranslation } from "react-i18next";
import { Button } from "@kit/button/button";
import { closeSheet, openPanel } from "../state/mobile";
import { UndoToast } from "../kit/undo-toast/undo-toast";

/** The latest message from the shared store, just above the bar it came from. A screen with a bar of its own sets `--own-bar`. */
export function Snackbar({ left, width, bottom }: { left: number; width: number; bottom: number }) {
  const { t } = useTranslation("mobile");
  const latest = useUi((s) => s.toasts.at(-1));
  // A titled message is a letter, not a note: the bar names it, a sheet has the text.
  const toast = latest?.title ? { ...latest, title: undefined, message: latest.title, actionLabel: t("readNotice"), onAction: () => openPanel("notice", latest.title!, <Letter toast={latest} />, "list") } : latest;
  const [, tick] = useState(0);
  const counts = !!toast?.message.includes("{s}");
  useEffect(() => {
    if (!counts) return;
    const timer = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(timer);
  }, [counts]);
  const seconds = toast ? Math.max(0, Math.ceil((toast.expiresAt - Date.now()) / 1000)) : 0;
  return (
    <div className="pointer-events-none absolute z-30" style={{ left, width, bottom: `calc(${bottom}px + var(--own-bar, 0px))` }}>
      <UndoToast
        toast={toast && { ...toast, message: toast.message.replace("{s}", String(seconds)) }}
        onDismiss={(id) => useUi.getState().dismissToast(id)}
      />
    </div>
  );
}

function Letter({ toast }: { toast: ToastItem }) {
  const { t } = useTranslation("mobile");
  return (
    <div className="flex flex-col gap-5">
      <p className="whitespace-pre-line text-soft">{toast.message}</p>
      <div className="flex flex-wrap justify-end gap-2">
        {toast.actionLabel && <Button variant="secondary" onClick={() => toast.onAction?.()}>{toast.actionLabel}</Button>}
        <Button onClick={closeSheet}>{t("done")}</Button>
      </div>
    </div>
  );
}
