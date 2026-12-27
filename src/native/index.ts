import i18n from "@core/i18n";
import { call } from "@core/ipc/commands";
import { errorMessage, parseError } from "@core/ipc/errors";
import type { AttachmentMeta, DraftAttachment, Settings } from "@core/ipc/types";
import { printThread } from "@core/lib/print";
import { queryClient } from "@core/queries/client";
import { useUi } from "@core/stores/ui";
import { DEMO } from "../demo/mode";
import { LINKS } from "../links";
import { bytesOf } from "./bytes";
import { REAL, shell } from "./shell";

export { haptic } from "./haptic";

/**
 * The one door to everything the phone does and a web page can't: files,
 * sharing, vibration, other apps, paper. Each has a version that works in a
 * plain browser, so nothing on screen is ever a dead end.
 */
const inApp = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
/** Not in the demo: its files and accounts don't exist, so it behaves like the browser version. */
export const isNative = inApp && !DEMO;

const say = (kind: "info" | "error", message: string) => void useUi.getState().pushToast({ kind, message, durationMs: 3500 });

/** Hand an address to the system. Mail comes from strangers: web, mail and phone links only. */
export function openLink(href: string) {
  if (/^mailto:/i.test(href)) return writeTo(href);
  if (!/^(https?|tel):/i.test(href)) return;
  // Addresses in the sample mail belong to nobody. Only the app's own pages open.
  if (DEMO && !Object.values<string>(LINKS).includes(href)) return say("info", i18n.t("mobile:demo.link"));
  const inBrowser = () => void window.open(href, "_blank", "noopener,noreferrer");
  if (!inApp) return inBrowser();
  void import("@tauri-apps/plugin-opener").then((m) => m.openUrl(href)).catch(inBrowser);
}

/** A mail address in an email starts a message here, not in some other app. */
function writeTo(href: string) {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return;
  }
  const list = (raw: string | null) => (raw ?? "").split(",").map((x) => x.trim()).filter(Boolean).map((email) => ({ name: null, email }));
  const to = list(decodeURIComponent(url.pathname));
  useUi.getState().openComposer({
    mode: "new",
    initial: { to, cc: list(url.searchParams.get("cc")), subject: url.searchParams.get("subject") ?? "", body: url.searchParams.get("body") ?? "" },
  });
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Web views without permission for the clipboard still copy a selection.
    const area = document.createElement("textarea");
    area.value = text;
    area.style.cssText = "position:fixed;opacity:0";
    document.body.append(area);
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    return copied;
  }
}

export async function copyAndSay(text: string, message: string) {
  if (await copyText(text)) say("info", message);
  else say("error", i18n.t("thread:details.copyFailed"));
}

/** The system's share sheet; where there is none the text is copied instead. */
export async function shareText(title: string, text: string) {
  if (navigator.share) {
    try {
      return await navigator.share({ title, text });
    } catch (err) {
      if ((err as DOMException).name === "AbortError") return;
    }
  }
  await copyAndSay(text, i18n.t("mobile:native.copiedToShare"));
}

/** Files to attach. The app gets real paths; a browser never tells them, only names. */
export async function pickFiles(): Promise<DraftAttachment[]> {
  if (isNative) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const picked = await open({ multiple: true });
    return Promise.all([picked ?? []].flat().map(copyIn));
  }
  return new Promise((done) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.hidden = true;
    const finish = () => {
      done(fromFiles(input.files ?? []));
      input.remove();
    };
    input.addEventListener("change", finish);
    input.addEventListener("cancel", finish);
    document.body.append(input);
    input.click();
  });
}

/** Android hands out an address, not a file: `plugins/picked-files` makes it one, with its real name. */
async function copyIn(picked: string): Promise<DraftAttachment> {
  if (!picked.startsWith("content://")) return { filePath: picked, filename: nameOf(picked) };
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<DraftAttachment>("plugin:picked-files|copy_in", { uri: picked });
}

/** Files dropped or pasted: only the browser version of the app gets these. */
export const fromFiles = (files: Iterable<File>): DraftAttachment[] => [...files].map((f) => ({ filePath: f.name, filename: f.name }));

const nameOf = (path: string) => decodeURIComponent(path.split(/[\\/]/).at(-1) ?? path).replace(/^.*[:/]/, "");

/** Another app opens the file; in a browser it lands in the downloads. */
export async function openFile(file: AttachmentMeta) {
  if (!isNative) return saveFile(file);
  // The name and type tell the other app what it gets; the shell refuses files that would run something.
  await invokeOpen(file).catch((err) =>
    say("error", parseError(err).code === "no_app" ? i18n.t("mobile:attachment.noApp") : i18n.t("thread:attachment.openFailed", { detail: errorMessage(err) })));
}

export async function saveFile(file: AttachmentMeta) {
  const name = file.filename || i18n.t("thread:attachment.fallbackName");
  if (DEMO) return say("info", i18n.t("mobile:demo.file"));
  try {
    if (isNative) {
      // The iPhone's own sheet has "Save to Files", and there is no picker for a new file.
      if (/iPhone|iPad|Macintosh/.test(navigator.userAgent)) return await shareFile(file);
      const { save } = await import("@tauri-apps/plugin-dialog");
      const dest = await save({ defaultPath: name });
      if (!dest) return;
      await call("save_attachment", { attachmentId: file.id, dest });
    } else {
      const blob = await contentOf(file);
      if (!blob) return say("info", i18n.t("mobile:native.needsApp"));
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    }
    say("info", i18n.t("thread:attachment.preview.downloaded", { name }));
  } catch (err) {
    say("error", errorMessage(err));
  }
}

const invokeOpen = (file: AttachmentMeta) => call("open_attachment", { attachmentId: file.id, filename: file.filename, mimeType: file.mimeType } as { attachmentId: number });

/** Share the file itself where the system can take one, else save it. */
export async function shareFile(file: AttachmentMeta) {
  const name = file.filename || i18n.t("thread:attachment.fallbackName");
  if (isNative && REAL) return shell("share_attachment", { attachmentId: file.id, filename: name, mimeType: file.mimeType ?? null }).then(() => {}, (err) => say("error", errorMessage(err)));
  const blob = await contentOf(file).catch(() => null);
  if (blob && navigator.canShare) {
    const shared = new File([blob], name, { type: file.mimeType ?? blob.type });
    if (navigator.canShare({ files: [shared] })) {
      try {
        return await navigator.share({ files: [shared], title: name });
      } catch (err) {
        if ((err as DOMException).name === "AbortError") return;
      }
    }
  }
  await saveFile(file);
}

async function contentOf(file: AttachmentMeta): Promise<Blob | null> {
  return bytesOf(await call("preview_attachment", { attachmentId: file.id }), file.mimeType);
}

export async function print(threadId: number, messageId?: number) {
  try {
    const settings = queryClient.getQueryData<Settings>(["settings"]);
    await printThread(threadId, { messageId, loadRemoteImages: settings?.loadRemoteImages === true });
  } catch (err) {
    say("error", errorMessage(err));
  }
}
