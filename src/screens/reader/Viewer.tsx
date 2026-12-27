import { lazy, Suspense, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, Download, ExternalLink, Share, X, ZoomIn, ZoomOut } from "lucide-react";
import { errorMessage } from "@core/ipc/errors";
import type { AttachmentMeta, AttachmentPreview } from "@core/ipc/types";
import { formatSize } from "@core/lib/format";
import { prefetchAttachmentPreview, useAttachmentPreview } from "@core/queries/hooks";
import { Button } from "@kit/button/button";
import { Skeleton } from "@kit/skeleton/skeleton";
import { isNative, openFile, saveFile, shareFile } from "../../native";
import { useMobile } from "../../state/mobile";
import { cx, Empty, IconButton, TextButton } from "../../ui/basics";
import { FileIcon } from "./Files";
import { clampZoom, Zoom } from "./Zoom";

const Pdf = lazy(() => import("./Pdf"));

/** An attachment over the whole window, with the email's other files a tap away. */
export function Viewer() {
  const viewing = useMobile((s) => s.viewing);
  const { view, closeView } = useMobile.getState();
  const file = viewing?.files[viewing.index];
  const next = viewing?.files[viewing.index + 1];
  useEffect(() => {
    if (next) prefetchAttachmentPreview(next.id);
  }, [next]);
  const go = (delta: 1 | -1) => viewing?.files[viewing.index + delta] && view(viewing.files, viewing.index + delta);
  return (
    <Dialog.Root open={!!viewing} onOpenChange={(open) => !open && closeView()}>
      <Dialog.Portal>
        {file && (
          <Dialog.Content
            aria-describedby={undefined}
            className="file-view fixed inset-0 z-50 flex flex-col bg-bg1 text-ink outline-none"
            style={{ paddingLeft: "var(--safe-left)", paddingRight: "var(--safe-right)" }}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") go(1);
              else if (e.key === "ArrowLeft") go(-1);
            }}
          >
            <Shown key={file.id} file={file} index={viewing.index} total={viewing.files.length} go={go} />
          </Dialog.Content>
        )}
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Shown({ file, index, total, go }: { file: AttachmentMeta; index: number; total: number; go: (delta: 1 | -1) => void }) {
  const { t } = useTranslation("thread");
  const [zoom, setZoom] = useState(1);
  const { data, isPending, isError, error, refetch } = useAttachmentPreview(file.id);
  const zooms = data?.kind === "image" || data?.kind === "pdf";
  const name = file.filename ?? t("attachment.fallbackName");
  return (
    <>
      <header className="flex shrink-0 items-center gap-2 border-b border-line-soft px-3 pb-2" style={{ paddingTop: "calc(var(--safe-top) + 8px)" }}>
        <Dialog.Close asChild><IconButton icon={X} label={t("mobile:close")} /></Dialog.Close>
        <FileIcon file={file} />
        <div className="min-w-0 flex-1">
          <Dialog.Title className="truncate font-medium">{name}</Dialog.Title>
          <p className="truncate text-sm text-muted">
            {[file.size != null && formatSize(file.size), total > 1 && t("attachment.preview.counter", { n: index + 1, total })].filter(Boolean).join(", ")}
          </p>
        </div>
        {total > 1 && (
          <>
            <IconButton icon={ChevronLeft} label={t("attachment.preview.prevFile")} disabled={index === 0} onClick={() => go(-1)} />
            <IconButton icon={ChevronRight} label={t("attachment.preview.nextFile")} disabled={index === total - 1} onClick={() => go(1)} />
          </>
        )}
      </header>
      <div className="min-h-0 flex-1 bg-bg0">
        {isPending ? <Skeleton lines={6} className="p-4" label={t("attachment.preview.loading")} />
          : isError ? (
            <Empty title={t("attachment.preview.failedTitle")} body={errorMessage(error)}>
              <TextButton onClick={() => void refetch()}>{t("mobile:retry")}</TextButton>
            </Empty>
          ) : <Content file={file} preview={data} zoom={zoom} onZoom={setZoom} />}
      </div>
      <footer className="flex shrink-0 items-center gap-2 border-t border-line-soft px-3 pt-2" style={{ paddingBottom: "calc(var(--safe-bottom) + 8px)" }}>
        {zooms && (
          <>
            <IconButton icon={ZoomOut} label={t("attachment.preview.zoomOut")} disabled={zoom <= 1} onClick={() => setZoom(clampZoom(zoom / 1.5))} />
            <IconButton icon={ZoomIn} label={t("attachment.preview.zoomIn")} disabled={zoom >= 5} onClick={() => setZoom(clampZoom(zoom * 1.5))} />
          </>
        )}
        <span className="flex-1" />
        <IconButton icon={Share} label={t("mobile:share")} onClick={() => void shareFile(file)} />
        {isNative && <IconButton icon={ExternalLink} label={t("attachment.preview.openExternally")} onClick={() => void openFile(file)} />}
        <TextButton onClick={() => void saveFile(file)}><Download size={18} strokeWidth={1.75} aria-hidden />{t("attachment.preview.download")}</TextButton>
      </footer>
    </>
  );
}

function Content({ file, preview: p, zoom, onZoom }: { file: AttachmentMeta; preview: AttachmentPreview; zoom: number; onZoom: (zoom: number) => void }) {
  const { t } = useTranslation("thread");
  switch (p.kind) {
    case "image":
      return (
        <Zoom zoom={zoom} onZoom={onZoom} center>
          {/* As large as fits; zooming widens the frame around it. */}
          <img src={p.dataUri} alt={file.filename ?? ""} draggable={false} className="max-w-full p-3" style={{ maxHeight: `calc((100dvh - 9rem) * ${zoom})`, width: zoom > 1 ? "100%" : undefined, objectFit: "contain" }} />
        </Zoom>
      );
    case "pdf":
      return <Suspense fallback={<Skeleton lines={8} className="p-4" label={t("attachment.preview.loading")} />}><Pdf base64={p.base64} zoom={zoom} onZoom={onZoom} /></Suspense>;
    case "html":
      return (
        <iframe
          title={t("attachment.preview.documentTitle")}
          sandbox=""
          referrerPolicy="no-referrer"
          className="h-full w-full border-0 bg-white"
          srcDoc={`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><meta name="viewport" content="width=device-width"><style>body{font:1rem/1.6 system-ui,sans-serif;color:#202124;max-width:46rem;margin:0 auto;padding:16px;overflow-wrap:break-word}img,table{max-width:100%}</style>${p.html}`}
        />
      );
    case "sheet":
      return <Sheets sheets={p.sheets} />;
    case "slides":
      return (
        <ol className="scroll mx-auto flex h-full max-w-3xl flex-col gap-3 p-3 select-text">
          {p.slides.map((slide, i) => (
            <li key={i} className="shrink-0 rounded-2xl bg-bg1 p-4">
              <h2 className="pb-1 text-sm font-medium text-muted">{t("attachment.preview.slide", { n: i + 1 })}</h2>
              {slide.lines.length ? slide.lines.map((line, n) => <p key={n} className={cx(n === 0 && "font-medium")}>{line}</p>) : <p className="text-muted">{t("attachment.preview.emptySlide")}</p>}
            </li>
          ))}
        </ol>
      );
    case "text":
      return (
        <div className="scroll h-full">
          <pre className="mx-auto max-w-3xl p-4 text-sm leading-relaxed break-words whitespace-pre-wrap select-text">{p.text}</pre>
          {p.truncated && <p className="px-4 pb-4 text-center text-sm text-muted">{t("attachment.preview.truncated")}</p>}
        </div>
      );
    case "unsupported": {
      const large = p.reason === "tooLarge";
      return <Empty icon={<FileIcon file={file} size={26} />} title={t(`attachment.preview.${large ? "tooLargeTitle" : "noPreviewTitle"}`)} body={t(`attachment.preview.${large ? "tooLarge" : "unsupported"}`)} />;
    }
  }
}

function Sheets({ sheets }: { sheets: Extract<AttachmentPreview, { kind: "sheet" }>["sheets"] }) {
  const { t } = useTranslation("thread");
  const [open, setOpen] = useState(0);
  const sheet = sheets[open];
  return (
    <div className="flex h-full flex-col">
      {sheets.length > 1 && (
        <div role="tablist" className="scroll flex shrink-0 gap-1 overflow-x-auto p-2">
          {sheets.map((x, i) => (
            <Button key={i} role="tab" aria-selected={i === open} variant={i === open ? "secondary" : "ghost"} className="shrink-0" onClick={() => setOpen(i)}>{x.name || t("attachment.preview.sheetFallback", { n: i + 1 })}</Button>
          ))}
        </div>
      )}
      <div className="scroll min-h-0 flex-1 overflow-auto bg-bg1">
        <table className="border-collapse text-sm select-text">
          <tbody>
            {sheet?.rows.map((row, r) => (
              <tr key={r}>
                <th scope="row" className="sticky left-0 border border-line-soft bg-bg2 px-2 font-normal text-muted tabular-nums">{r + 1}</th>
                {row.map((cell, n) => <td key={n} className="max-w-72 min-w-20 truncate border border-line-soft px-3 py-2">{cell}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {sheet?.truncated && <p className="p-4 text-sm text-muted">{t("attachment.preview.truncated")}</p>}
      </div>
    </div>
  );
}
