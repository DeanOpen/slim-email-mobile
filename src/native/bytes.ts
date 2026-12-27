import type { AttachmentPreview } from "@core/ipc/types";

/** The original file out of a preview, for the kinds whose preview is the file. */
export function bytesOf(preview: AttachmentPreview, type: string | null): Blob | null {
  if (preview.kind === "text" && !preview.truncated) return new Blob([preview.text], { type: type ?? "text/plain" });
  const base64 = preview.kind === "pdf" ? preview.base64 : preview.kind === "image" ? /^data:[^,]*;base64,(.*)$/s.exec(preview.dataUri)?.[1] : undefined;
  if (base64 == null) {
    // Drawn pictures come as plain text, not base64.
    const plain = preview.kind === "image" ? /^data:([^,;]*)[^,]*,(.*)$/s.exec(preview.dataUri) : null;
    return plain ? new Blob([decodeURIComponent(plain[2])], { type: plain[1] }) : null;
  }
  const raw = atob(base64);
  return new Blob([Uint8Array.from(raw, (c) => c.charCodeAt(0))], { type: type ?? (preview.kind === "pdf" ? "application/pdf" : "image/png") });
}
