import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Camera as CameraIcon, CameraOff, ShieldCheck } from "lucide-react";
import { Button } from "@kit/button/button";
import { cameraState, openAppSettings, scanCode, type Camera } from "../../native/scan";
import { PaneSheet } from "../calendar/PaneSheet";
import { useSheetRegion } from "../../kit/bottom-sheet/region";

/**
 * Says what the camera is for, then opens it. The system's own question comes only
 * after "Use the camera"; whoever has allowed it already goes straight to the camera.
 * `onCode` answers whether the code was one of ours.
 */
export function ScanCode({ onCode, onClose }: { onCode: (text: string) => boolean; onClose: () => void }) {
  const { t } = useTranslation("mobile");
  const region = useSheetRegion();
  const [camera, setCamera] = useState<Camera | null>(null);
  const [wrong, setWrong] = useState(false);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  const scan = async () => {
    setBusy(true);
    setWrong(false);
    const result = await scanCode({ hint: t("scan.hint"), close: t("close"), light: t("scan.light") });
    setBusy(false);
    if (result.end === "read") {
      setCamera("allowed");
      if (onCode(result.text)) onClose();
      else setWrong(true);
    } else if (result.end === "closed") onClose();
    else setCamera(result.end);
  };

  useEffect(() => {
    const look = () => void cameraState().then((now) => {
      // "Ask" says nothing new to someone who has just said no.
      setCamera((was) => (was === "denied" && now === "ask" ? was : now));
      if (now !== "allowed" || started.current) return;
      started.current = true;
      void scan();
    });
    look();
    // Back from the system's settings.
    const back = () => document.visibilityState === "visible" && look();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const off = camera === "denied" || camera === "none";
  const Icon = off ? CameraOff : CameraIcon;
  return (
    <PaneSheet title={t("scan.title")} region={region} onClose={onClose}>
      {(close) => (
        <div className="grid justify-items-center gap-4 pb-2 text-center">
          <span className="grid size-16 place-items-center rounded-full bg-chosen text-accent"><Icon size={28} strokeWidth={1.75} aria-hidden /></span>
          <p className="m-0 max-w-[36ch]">{t(camera === "denied" ? "scan.denied" : camera === "none" ? "scan.none" : "scan.why")}</p>
          {!off && <p className="m-0 flex max-w-[36ch] items-center gap-2 text-sm text-soft"><ShieldCheck size={18} strokeWidth={1.75} className="shrink-0" aria-hidden />{t("scan.private")}</p>}
          {wrong && <p role="alert" className="m-0 text-danger">{t("onboarding.server.badCode")}</p>}
          <div className="grid w-full max-w-sm gap-2">
            {camera === "denied" && <Button type="button" size="lg" onClick={() => void openAppSettings()}>{t("scan.settings")}</Button>}
            {!off && <Button type="button" size="lg" loading={busy || camera == null} onClick={() => void scan()}>{t(wrong ? "scan.again" : "scan.allow")}</Button>}
            <Button type="button" size="lg" variant={camera === "none" ? "primary" : "ghost"} onClick={close}>{t("scan.type")}</Button>
          </div>
        </div>
      )}
    </PaneSheet>
  );
}
