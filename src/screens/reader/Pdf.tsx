import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Skeleton } from "@kit/skeleton/skeleton";
import { Empty } from "../../ui/basics";
import { Zoom } from "./Zoom";

export default function Pdf({ base64, zoom, onZoom }: { base64: string; zoom: number; onZoom: (zoom: number) => void }) {
  const { t } = useTranslation("thread");
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    let stop = () => {};
    void (async () => {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
      const task = pdfjs.getDocument({ data: Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)) });
      stop = () => void task.destroy();
      const loaded = await task.promise;
      if (live) setDoc(loaded);
      else stop();
    })().catch(() => live && setFailed(true));
    return () => {
      live = false;
      stop();
    };
  }, [base64]);
  if (failed) return <Empty title={t("attachment.preview.pdfFailed")} body={t("attachment.preview.pdfFailedBody")} />;
  if (!doc) return <Skeleton lines={8} className="p-4" label={t("attachment.preview.loading")} />;
  return (
    <Zoom zoom={zoom} onZoom={onZoom}>
      <div className="mx-auto flex max-w-[calc(100%-1.5rem)] flex-col gap-3 py-3" style={{ width: `${zoom * 52}rem` }}>
        {Array.from({ length: doc.numPages }, (_, i) => <Page key={i} doc={doc} number={i + 1} zoom={zoom} />)}
      </div>
    </Zoom>
  );
}

/** Drawn when it comes near the screen, and again once a zoom has settled. */
function Page({ doc, number, zoom }: { doc: PDFDocumentProxy; number: number; zoom: number }) {
  const { t } = useTranslation("thread");
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  const [ratio, setRatio] = useState(1.414);
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: "600px" });
    seen.observe(canvas.current!);
    return () => seen.disconnect();
  }, []);
  useEffect(() => {
    if (!near) return;
    let stop = () => {};
    const timer = setTimeout(async () => {
      const page = await doc.getPage(number);
      const el = canvas.current;
      if (!el) return;
      const base = page.getViewport({ scale: 1 });
      setRatio(base.height / base.width);
      // Sharp on dense screens, but never a picture too large for a phone's memory.
      const width = Math.min(el.clientWidth * Math.min(devicePixelRatio, 3), 3000);
      const viewport = page.getViewport({ scale: width / base.width });
      const sheet = document.createElement("canvas");
      sheet.width = viewport.width;
      sheet.height = viewport.height;
      const task = page.render({ canvas: sheet, viewport });
      stop = () => task.cancel();
      await task.promise;
      el.width = sheet.width;
      el.height = sheet.height;
      el.getContext("2d")!.drawImage(sheet, 0, 0);
    }, 150);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [near, doc, number, zoom]);
  return <canvas ref={canvas} role="img" aria-label={t("attachment.preview.goToPage", { n: number })} className="block w-full rounded-sm bg-white shadow-sm" style={{ aspectRatio: `1 / ${ratio}` }} />;
}
