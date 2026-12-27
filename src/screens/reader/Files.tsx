import { useTranslation } from "react-i18next";
import { Archive, AudioLines, File, FileImage, FileSpreadsheet, FileText, FileVideo, Presentation, type LucideIcon } from "lucide-react";
import type { AttachmentMeta } from "@core/ipc/types";
import { fileKind } from "@core/lib/fileKind";
import { formatSize } from "@core/lib/format";
import { useMobile } from "../../state/mobile";

const ICONS: Partial<Record<ReturnType<typeof fileKind>["family"], LucideIcon>> = {
  image: FileImage, sheet: FileSpreadsheet, csv: FileSpreadsheet, slides: Presentation, video: FileVideo, audio: AudioLines, archive: Archive, other: File,
};

export function FileIcon({ file, size = 22 }: { file: Pick<AttachmentMeta, "filename" | "mimeType">; size?: number }) {
  const kind = fileKind(file.filename, file.mimeType);
  const Icon = ICONS[kind.family] ?? FileText;
  return <Icon size={size} strokeWidth={1.75} className="shrink-0" style={{ color: kind.color }} aria-hidden />;
}

export function Files({ files }: { files: AttachmentMeta[] }) {
  const { t } = useTranslation();
  if (files.length === 0) return null;
  return (
    <div className="pt-5">
      <h2 className="pb-1 text-sm font-medium text-muted">{t("mobile:attachments", { count: files.length })}</h2>
      <ul className="grid gap-x-4 sm:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]">
        {files.map((f, index) => (
          <li key={f.id}>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => useMobile.getState().view(files, index)}
              className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-2xl px-2 text-left active:bg-bg2 over:bg-bg2"
            >
              <FileIcon file={f} />
              <span className="min-w-0 flex-1 truncate">{f.filename ?? t("thread:attachment.fallbackName")}</span>
              {f.size != null && <span className="shrink-0 text-sm text-muted">{formatSize(f.size)}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
