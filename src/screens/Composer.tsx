import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Bold, ChevronDown, Clock, FileText, Italic, List, Paperclip, SendHorizontal, Trash2, X } from "lucide-react";
import i18n from "@core/i18n";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import type { Address, DraftAttachment, SaveDraftArgs } from "@core/ipc/types";
import { forwardHtml, replyRecipients } from "@core/lib/composeSource";
import { DraftSaves } from "@core/lib/draftSaves";
import { accountLabel, addressName, longTime } from "@core/lib/format";
import { htmlToText, isHtmlEmpty, textToHtml } from "@core/lib/richtext";
import { pickSignature, sanitizeSignatureHtml, wrapSignature } from "@core/lib/signatures";
import { forwardSubject, replySubject } from "@core/lib/subject";
import { deleteDrafts } from "@core/queries/actions";
import { queryClient } from "@core/queries/client";
import { useAccounts, useSettings } from "@core/queries/hooks";
import { savedComposer, useUi, type ComposerState } from "@core/stores/ui";
import { Button } from "@kit/button/button";
import { Select } from "@kit/select/select";
import type { Layout } from "../layout/layout";
import { dayAndTime } from "../lib/when";
import type { ThreadAction } from "../state/actions";
import { useMobile } from "../state/mobile";
import { cx, DeckButton, IconButton, TextButton } from "../ui/basics";
import { InDeck, useDeck } from "../ui/deck";
import { PeopleInput } from "../kit/people-input/people-input";

interface Fields {
  accountId: number | undefined;
  to: Address[];
  cc: Address[];
  bcc: Address[];
  subject: string;
  attachments: DraftAttachment[];
}
type Field = "to" | "cc" | "bcc";

function refreshLists() {
  for (const key of ["threads", "thread", "unreadCounts"]) void queryClient.invalidateQueries({ queryKey: [key] });
}

export function Composer({ state, layout }: { state: ComposerState; layout: Layout }) {
  const { data: accounts } = useAccounts();
  const { data: settings } = useSettings();
  // Own addresses and signature decide what a new message starts with.
  if (!accounts || !settings) return null;
  return <Editor state={state} layout={layout} />;
}

function Editor({ state, layout }: { state: ComposerState; layout: Layout }) {
  const { t } = useTranslation();
  const accounts = useAccounts().data!;
  const settings = useSettings().data!;
  const deck = useDeck();
  const source = state.replyTo;
  const [fields, setFields] = useState<Fields>(() => {
    const own = new Set(accounts.map((a) => a.email.toLowerCase()));
    const answer = source && state.mode !== "forward" ? replyRecipients(source, state.mode === "reply_all", own) : { to: [], cc: [] };
    return {
      accountId: state.accountId ?? source?.accountId ?? accounts[0]?.id,
      to: state.initial?.to ?? answer.to,
      cc: state.initial?.cc ?? answer.cc,
      bcc: state.initial?.bcc ?? [],
      subject: state.initial?.subject ??
        (source ? (state.mode === "forward" ? forwardSubject(source.subject, (subject) => i18n.t("compose:forwardPrefix", { subject }))
          : replySubject(source.subject, (subject) => i18n.t("compose:replyPrefix", { subject }))) : ""),
      attachments: state.initial?.attachments ?? [],
    };
  });
  const [typing, setTyping] = useState({ to: "", cc: "", bcc: "" });
  const [copies, setCopies] = useState(fields.cc.length > 0 || fields.bcc.length > 0);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [sending, setSending] = useState(false);
  const editor = useRef<HTMLDivElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);

  // The first body is set once; from then on the page owns the text, so no
  // render or resize can touch what is being written.
  const firstBody = useMemo(() => {
    if (state.initial) return sanitizeSignatureHtml(state.initial.bodyHtml ?? textToHtml(state.initial.body ?? ""));
    const signature = fields.accountId != null ? pickSignature(settings, fields.accountId, state.mode) : null;
    const start = state.prefillBody ? textToHtml(state.prefillBody) : "";
    return signature ? `${start}<div><br></div>${wrapSignature(sanitizeSignatureHtml(signature.html))}` : start;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [showQuote, setShowQuote] = useState(false);
  const quote = useMemo(() => {
    // A reopened draft already holds its quote.
    if (!source || state.initial) return "";
    if (state.mode === "forward") return forwardHtml(source);
    const head = i18n.t("compose:quoteHeader", { date: longTime(source.date), name: addressName(source.from), email: source.from.email });
    const body = source.htmlBody ? sanitizeSignatureHtml(source.htmlBody, { embeddedImagesOnly: true }) : textToHtml(source.textBody ?? "");
    return `<div>${textToHtml(head)}</div><blockquote>${body}</blockquote>`;
  }, [source, state]);

  const saves = useRef<DraftSaves>(undefined);
  saves.current ??= new DraftSaves(state.draftId ?? null);
  const finished = useRef(false);
  const body = useRef(firstBody);
  const latest = useRef(fields);
  latest.current = fields;

  const args = useCallback((draftId: number | null): SaveDraftArgs => {
    const f = latest.current;
    const html = body.current + (quote ? `<br>${quote}` : "");
    return {
      draftId,
      accountId: f.accountId!,
      to: f.to,
      cc: f.cc,
      bcc: f.bcc,
      subject: f.subject,
      bodyText: htmlToText(html),
      bodyHtml: html,
      mode: state.mode,
      inReplyToMessageId: source?.id ?? null,
      attachments: f.attachments,
    };
  }, [quote, state.mode, source]);
  const write = useCallback(
    () => saves.current!.save(async (id) => (await call("save_draft", { args: args(id) })).draftId),
    [args],
  );

  const timer = useRef(0);
  const touched = useCallback(() => {
    saves.current!.markDirty();
    setError(null);
    setStatus("saving");
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      write().then(
        () => setStatus(saves.current!.dirty ? "saving" : "saved"),
        () => setStatus("idle"),
      );
    }, 700);
  }, [write]);
  const change = (patch: Partial<Fields>) => {
    setFields((f) => ({ ...f, ...patch }));
    touched();
  };

  useEffect(() => {
    const el = editor.current!;
    el.innerHTML = firstBody;
    // Replies go straight to writing; a new message starts with who it is for.
    if (source && state.mode !== "forward") el.focus({ preventScroll: true });
    try {
      document.execCommand("styleWithCSS", false, "false");
    } catch {
      /* older engines always write tags */
    }
  }, [firstBody, source, state.mode]);

  // Closing by any route (button, back gesture, opening other mail) keeps the draft.
  useEffect(() => {
    finished.current = false;
    return () => {
      clearTimeout(timer.current);
      const s = saves.current!;
      if (finished.current || (s.id === state.draftId && !s.dirty) || (s.id == null && !s.dirty)) return;
      const keep = s.dirty ? write() : Promise.resolve(s.id!);
      keep.then((id) => {
        refreshLists();
        offerDiscard(id, args(null), state);
      }, (err) => useUi.getState().pushToast({ kind: "error", message: errorMessage(err) }));
    };
  }, [args, write, state]);

  const close = () => useUi.getState().closeComposer();

  const discard = async () => {
    finished.current = true;
    clearTimeout(timer.current);
    const kept = args(null);
    const s = saves.current!;
    const dirty = s.dirty || s.id != null;
    close();
    await s.pending?.catch(() => {});
    await dropDraft(s.id, kept, state, dirty);
  };

  const send = async (sendAt?: number) => {
    if (sending) return;
    if (typing.to.trim() || typing.cc.trim() || typing.bcc.trim()) return setError(t("compose:invalidRecipient"));
    if (fields.to.length + fields.cc.length + fields.bcc.length === 0) return setError(t("compose:addRecipient"));
    setSending(true);
    clearTimeout(timer.current);
    try {
      const draftId = await write();
      const { actionId, dispatchAt } = await call("queue_send", { args: { draftId, sendAt } });
      finished.current = true;
      close();
      refreshLists();
      const ui = useUi.getState();
      const undo = () => void call("cancel_send", { actionId }).then(async ({ cancelled }) => {
        if (!cancelled) return;
        ui.openComposer(savedComposer(await call("reopen_draft", { draftId }), source));
        refreshLists();
      }).catch((err) => ui.pushToast({ kind: "error", message: errorMessage(err) }));
      if (sendAt) {
        ui.pushToast({
          kind: "info",
          message: t("mobile:scheduled", { when: dayAndTime(sendAt) }),
          actionLabel: t("mobile:undo"), onAction: undo, durationMs: 8000,
        });
      } else {
        const wait = Math.max(0, dispatchAt - Date.now());
        ui.pushToast({
          kind: "info", message: t("compose:sendingInNoKey"), countdown: true, durationMs: wait,
          actionLabel: t("mobile:undo"), onAction: undo,
          secondaryLabel: t("compose:sendNow"), onSecondary: () => void call("send_now", { actionId }).then(refreshLists),
        });
        setTimeout(refreshLists, wait + 500);
      }
    } catch (err) {
      setSending(false);
      setError(t("compose:couldntSend", { error: errorMessage(err) }));
    }
  };
  const later = () => useMobile.getState().openSheet({ kind: "sendLater", onPick: (at) => void send(at) }, "composer");
  const attach = (files: Iterable<File>) => {
    // A browser never tells the real path; the native file picker will.
    const added = [...files].map((f) => ({ filePath: f.name, filename: f.name }));
    if (added.length > 0) change({ attachments: [...latest.current.attachments, ...added] });
  };
  const format = (command: string) => {
    editor.current?.focus();
    document.execCommand(command);
  };

  const recipients = (key: Field, label: string, trailing?: React.ReactNode) => (
    <PeopleInput
      label={label}
      people={fields[key]}
      text={typing[key]}
      accountId={fields.accountId}
      autoFocus={key === "to" && (!source || state.mode === "forward") && fields.to.length === 0}
      trailing={trailing}
      onPeople={(next) => change({ [key]: next })}
      onText={(next) => {
        setTyping((s) => ({ ...s, [key]: next }));
        setError(null);
      }}
    />
  );
  const actions: ThreadAction[] = [
    { id: "send", icon: SendHorizontal, label: t("mobile:send"), run: () => void send() },
    { id: "later", icon: Clock, label: t("mobile:sendLaterTitle"), run: later },
    { id: "attach", icon: Paperclip, label: t("mobile:attach"), run: () => filePicker.current?.click() },
    { id: "discard", icon: Trash2, label: t("mobile:discard"), danger: true, run: () => void discard() },
  ];

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
          e.preventDefault();
          void send();
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
      onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
      onDrop={(e) => {
        if (e.dataTransfer.files.length === 0) return;
        e.preventDefault();
        attach(e.dataTransfer.files);
      }}
    >
      <header
        className="flex shrink-0 items-center gap-2 px-3 pb-1"
        style={{ paddingTop: `calc(var(--safe-top) + ${layout.short ? 4 : 8}px)`, paddingRight: "calc(var(--safe-right) + 12px)" }}
      >
        <IconButton icon={X} label={t("mobile:close")} onClick={close} />
        <h1 className="min-w-0 flex-1 truncate px-1 text-lg font-medium">{t(`compose:modeTitles.${state.mode}`)}</h1>
        <span className="px-2 text-sm text-muted" role="status">
          {status === "saved" ? t("mobile:draftSaved") : status === "saving" ? t("mobile:saving") : ""}
        </span>
        {!deck && <IconButton icon={Trash2} label={t("mobile:discard")} onClick={() => void discard()} />}
      </header>

      <div className="scroll flex min-h-0 flex-1 flex-col" style={{ paddingRight: "var(--safe-right)" }}>
        {error && <p role="alert" className="mx-4 mb-1 rounded-2xl bg-danger/12 px-4 py-3 font-medium text-danger">{error}</p>}
        {accounts.length > 1 && (
          <div className="from-account flex shrink-0 items-center gap-2 border-b border-line-soft py-1 pl-4">
            <span className="w-9 shrink-0 text-muted" aria-hidden>{t("mobile:from")}</span>
            <Select
              className="w-full"
              label={t("mobile:from")}
              value={String(fields.accountId)}
              onValueChange={(next) => change({ accountId: Number(next) })}
              options={accounts.map((a) => ({ value: String(a.id), label: accountLabel(a) === a.email.split("@")[0] ? a.email : `${accountLabel(a)} (${a.email})` }))}
            />
          </div>
        )}
        {recipients("to", t("mobile:to_"), !copies && (
          <Button variant="ghost" className="mt-2 mr-1" onClick={() => setCopies(true)}>{t("mobile:ccBcc")}</Button>
        ))}
        {copies && recipients("cc", t("mobile:cc"))}
        {copies && recipients("bcc", t("mobile:bcc"))}
        {/* The hidden copy sets the height: one line, or two for a long subject. */}
        <div className="relative shrink-0 border-b border-line-soft py-4 leading-6 font-medium">
          <div aria-hidden className="invisible max-h-12 min-h-6 overflow-hidden px-4 break-words whitespace-pre-wrap">{fields.subject}</div>
          <textarea
          rows={1}
          aria-label={t("mobile:subject")}
          placeholder={t("mobile:subject")}
          value={fields.subject}
          onChange={(e) => change({ subject: e.target.value.replace(/\s*\n\s*/g, " ") })}
          enterKeyHint="next"
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.metaKey || e.ctrlKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            editor.current?.focus();
          }}
          className="scroll absolute inset-x-0 inset-y-4 resize-none bg-transparent px-4 break-words outline-none placeholder:font-normal"
          />
        </div>
        {fields.attachments.length > 0 && (
          <ul className="shrink-0 border-b border-line-soft py-1">
            {fields.attachments.map((f, i) => (
              <li key={`${f.filePath}-${i}`} className="flex items-center gap-3 pl-4">
                <FileText size={20} strokeWidth={1.75} className="shrink-0 text-accent" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{f.filename}</span>
                <IconButton icon={X} label={t("mobile:removeFile", { name: f.filename })} onClick={() => change({ attachments: fields.attachments.filter((_, n) => n !== i) })} />
              </li>
            ))}
          </ul>
        )}
        <div
          ref={editor}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline
          aria-label={t("mobile:message")}
          data-placeholder={t("mobile:message")}
          className="editor flex-1 px-4 py-4 text-lg leading-relaxed"
          onInput={(e) => {
            const el = e.currentTarget;
            // Browsers leave a stray <br> behind; clear it so the hint returns.
            if (isHtmlEmpty(el.innerHTML) && !el.querySelector("img, li")) el.innerHTML = "";
            body.current = el.innerHTML;
            touched();
          }}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text/plain");
            if (!text) return;
            e.preventDefault();
            document.execCommand("insertText", false, text);
          }}
        />
        {quote && (
          <div className="shrink-0 px-4 pt-2 pb-4">
            <Button variant="secondary" aria-expanded={showQuote} onClick={() => setShowQuote(!showQuote)}>
              {t(showQuote ? "mobile:hideOriginal" : "mobile:showOriginal")}
              <ChevronDown size={18} strokeWidth={1.75} aria-hidden className={cx("transition-transform motion-reduce:transition-none", showQuote && "rotate-180")} />
            </Button>
            {showQuote && <p className="mt-3 border-l-2 border-line pl-3 text-sm whitespace-pre-wrap text-soft select-text">{htmlToText(quote)}</p>}
          </div>
        )}
      </div>

      {!deck && (
        <div
          role="toolbar"
          aria-label={t("mobile:message")}
          className="flex shrink-0 items-center gap-2 border-t border-line-soft px-3 py-2"
          style={{ paddingBottom: "calc(var(--safe-bottom) + 8px)", paddingRight: "calc(var(--safe-right) + 12px)" }}
          // Tapping a tool must not close the on-screen keyboard.
          onPointerDown={(e) => e.preventDefault()}
        >
          <IconButton icon={Paperclip} label={t("mobile:attach")} onClick={() => filePicker.current?.click()} />
          <IconButton icon={Bold} label={t("mobile:bold")} onClick={() => format("bold")} />
          <IconButton icon={Italic} label={t("mobile:italic")} onClick={() => format("italic")} />
          <IconButton icon={List} label={t("mobile:bullets")} onClick={() => format("insertUnorderedList")} className={cx(layout.size === "compact" && "max-[359px]:hidden")} />
          <span className="flex-1" />
          <IconButton icon={Clock} label={t("mobile:sendLaterTitle")} onClick={later} />
          <TextButton primary disabled={sending} onClick={() => void send()}>
            {t("mobile:send")}
            <SendHorizontal size={20} strokeWidth={1.75} aria-hidden />
          </TextButton>
        </div>
      )}
      <InDeck>
        <div className="grid h-full max-h-60 grid-cols-2 gap-2 p-3">
          {actions.map((a, i) => <DeckButton key={a.id} action={a} primary={i === 0} />)}
        </div>
      </InDeck>
      <input
        ref={filePicker}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          attach(e.target.files ?? []);
          e.target.value = "";
        }}
      />
    </div>
  );
}

function offerDiscard(id: number, kept: SaveDraftArgs, state: ComposerState) {
  useUi.getState().pushToast({
    kind: "info",
    message: i18n.t("mobile:draftSaved"),
    actionLabel: i18n.t("compose:discard"),
    onAction: () => void dropDraft(id, kept, state, true),
  });
}

/** Delete a draft, with a way back: the same text reopens as a new draft. */
async function dropDraft(id: number | null, kept: SaveDraftArgs, state: ComposerState, offerUndo: boolean) {
  const ui = useUi.getState();
  try {
    if (id != null) await deleteDrafts([id]);
  } catch (err) {
    ui.pushToast({ kind: "error", message: i18n.t("compose:discardFailed", { detail: errorMessage(err) }) });
    return;
  }
  refreshLists();
  if (!offerUndo) return;
  ui.pushToast({
    kind: "info",
    message: i18n.t("mobile:draftDiscarded"),
    actionLabel: i18n.t("mobile:undo"),
    onAction: () => ui.openComposer(savedComposer(kept, state.replyTo, true)),
    durationMs: 8000,
  });
}
