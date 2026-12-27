import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useConnection } from "./onboarding/connection";
import { useTranslation } from "react-i18next";
import {
  Archive, Bell, BookmarkPlus, CalendarClock, ChevronDown, Clock, Ellipsis, Eye, Paperclip, PenLine, Send, SendHorizontal, Sparkles, TextQuote, Trash2, Type, Video, X,
} from "lucide-react";
import i18n from "@core/i18n";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import type { CalendarEvent, Address, AttachmentMeta, DraftAttachment, SaveDraftArgs, Snippet } from "@core/ipc/types";
import { onComposerAction } from "@core/keyboard/commands";
import { calendarPrefill } from "@core/lib/calendarSuggestion";
import { forwardHtml, replyRecipients } from "@core/lib/composeSource";
import { DraftSaves } from "@core/lib/draftSaves";
import { accountLabel, addressName, longTime } from "@core/lib/format";
import { htmlToText, textToHtml } from "@core/lib/richtext";
import { describeSendFailure } from "@core/lib/sendError";
import { fillSnippet } from "@core/lib/snippetFill";
import { playSound } from "@core/lib/sound";
import { pickSignature, replaceSignature, sanitizeSignatureHtml, signaturesForAccount, stripSignature } from "@core/lib/signatures";
import { forwardSubject, replySubject } from "@core/lib/subject";
import { deleteDrafts, performThreadAction } from "@core/queries/actions";
import { queryClient } from "@core/queries/client";
import { useAccounts, useAiStatus, useSettings, useSnippets } from "@core/queries/hooks";
import { reportEventSync, useMeetingProviders } from "@core/queries/meetings";
import { useOpenTracking } from "@core/queries/server";
import { meetingBlock } from "@core/lib/meeting";
import { savedComposer, useUi, type ComposerState } from "@core/stores/ui";
import { Button } from "@kit/button/button";
import { Select } from "@kit/select/select";
import type { Layout } from "../layout/layout";
import { dayAndTime } from "../lib/when";
import { leave, newEvent, type ThreadAction } from "../state/actions";
import { closeSheet, openPanel, useMobile } from "../state/mobile";
import { forgetDraft, noteDraft, onLeaving } from "../state/openDraft";
import { fromFiles, pickFiles } from "../native";
import { ActionRows } from "../ui/Sheet";
import { Switch } from "@kit/switch/switch";
import { cleanBody, quoteBlock, useBody } from "./compose/body";
import { FormatBar, Mentions, QuickReplies, ResultBar, WriteBar } from "./compose/bars";
import { Availability, Signatures, Snippets } from "./compose/panels";
import { Meeting } from "./compose/Meeting";
import { useWriter } from "./compose/writer";
import { FileIcon } from "./reader/Files";
import { useLook } from "../state/look";
import { cx, DeckButton, IconButton, TextButton, MainButton } from "../ui/basics";
import { InDeck, useDeck } from "../ui/deck";
import { InSide, SideBar, useSide } from "../ui/side";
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
  const [tool, setTool] = useState<"format" | "write" | null>(null);
  const [plan, setPlan] = useState(state.plannedSend ?? null);
  const [remindAt, setRemindAt] = useState<number | null>(null);
  // Null or undefined follows the setting, which is read again when the mail goes out.
  const canTrack = useOpenTracking().data?.available === true;
  const [trackOpens, setTrackOpens] = useState(state.trackOpens);
  const tracked = canTrack && (trackOpens ?? settings.openTracking);
  const [copying, setCopying] = useState<{ left: number; failed: AttachmentMeta[] }>({ left: 0, failed: [] });
  const [quick, setQuick] = useState<{ list: string[]; written: boolean } | null>(null);
  const { data: snippets } = useSnippets();
  const ai = useAiStatus().data?.configured === true;
  const reply = state.mode === "reply" || state.mode === "reply_all";
  const editor = useRef<HTMLDivElement>(null);
  /** The caret is in the text. With the keyboard up, a low window has no room for suggestions as well. */
  const [writing, setWriting] = useState(false);
  const names = useLook((s) => s.names);
  /** Which signature, until another account is chosen: undefined follows the settings. */
  const [chosenSignature, setChosenSignature] = useState<string | null | undefined>(undefined);
  const signatures = fields.accountId != null ? signaturesForAccount(settings, fields.accountId) : [];
  const signature = chosenSignature === undefined
    ? (fields.accountId != null ? pickSignature(settings, fields.accountId, state.mode) : null)
    : signatures.find((x) => x.id === chosenSignature) ?? null;
  const signatureHtml = (signature?.html ?? "").trim();

  // The first body is set once; from then on the page owns the text, so no
  // render or resize can touch what is being written.
  const firstBody = useMemo(() => {
    if (state.initial) return cleanBody(state.initial.bodyHtml ?? textToHtml(state.initial.body ?? ""));
    const start = state.prefillBody ? textToHtml(state.prefillBody) : state.prefillQuote ? quoteBlock(state.prefillQuote) : "";
    return signatureHtml ? replaceSignature(start, signatureHtml) : start;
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
  const mounted = useRef(true);
  const latest = useRef(fields);
  latest.current = fields;
  const planned = useRef(plan);
  planned.current = plan;
  const tracking = useRef(trackOpens);
  tracking.current = trackOpens;
  const text = useRef<() => string>(() => firstBody);

  const args = useCallback((draftId: number | null): SaveDraftArgs => {
    const f = latest.current;
    const html = text.current() + (quote ? `<br>${quote}` : "");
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
      plannedSendAt: planned.current?.at ?? null,
      plannedDone: planned.current?.done ?? false,
      trackOpens: tracking.current,
    };
  }, [quote, state.mode, source]);
  const write = useCallback(
    () => saves.current!.save(async (id) => {
      const { draftId } = await call("save_draft", { args: args(id) });
      if (mounted.current && !finished.current) noteDraft(draftId, source);
      return draftId;
    }),
    [args, source],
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

  const account = accounts.find((a) => a.id === fields.accountId);
  const people = () => ({ to: latest.current.to[0] ?? null, from: account ? { name: account.displayName, email: account.email } : null });
  const fromSnippet = (x: Snippet) => {
    void call("use_snippet", { snippetId: x.id });
    return fillSnippet(x.bodyText, people());
  };
  const body = useBody(editor, firstBody, {
    changed: touched,
    accountId: settings.contactSuggestAllAccounts ? undefined : fields.accountId,
    expand: (name) => {
      const found = snippets?.find((x) => x.shortcut?.toLowerCase() === name.toLowerCase());
      return found ? fromSnippet(found) : null;
    },
    // Whoever is named in the text should also get it.
    mentioned: (person) => {
      const f = latest.current;
      if ([...f.to, ...f.cc, ...f.bcc].some((p) => p.email.toLowerCase() === person.email.toLowerCase())) return;
      if (f.to.length === 0) return change({ to: [person] });
      setCopies(true);
      change({ cc: [...f.cc, person] });
    },
  });
  text.current = body.html;
  const writer = useWriter({ body, replyTo: source, signature: signatureHtml, sender: account ? (account.displayName ?? account.email) : null });
  const voiced = writer.voice ?? settings.voiceDrafting;

  // Another account or another pick: the block is swapped, what is written stays.
  const shownSignature = useRef(signatureHtml);
  useEffect(() => {
    if (shownSignature.current === signatureHtml) return;
    shownSignature.current = signatureHtml;
    body.set(replaceSignature(body.html(), signatureHtml));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signatureHtml]);

  // New mail starts from the account that last wrote to this person, until one is picked by hand.
  const picked = useRef(state.accountId != null || state.mode !== "new" || state.draftId != null || accounts.length < 2);
  const firstTo = fields.to[0]?.email.toLowerCase();
  useEffect(() => {
    if (picked.current || !firstTo) return;
    let live = true;
    void call("last_sending_account", { email: firstTo }).then((id) => {
      if (live && !picked.current && id != null && accounts.some((a) => a.id === id)) setFields((f) => ({ ...f, accountId: id }));
    }, () => {});
    return () => {
      live = false;
    };
  }, [firstTo, accounts]);

  // A forward takes the original's files along.
  const copyFiles = (files: AttachmentMeta[]) => {
    if (files.length === 0) return;
    setCopying({ left: files.length, failed: [] });
    for (const file of files) {
      const name = file.filename ?? t("thread:attachment.fallbackName");
      call("get_attachment", { attachmentId: file.id }).then(
        (filePath) => {
          if (!mounted.current) return;
          setFields((f) => (f.attachments.some((x) => x.filePath === filePath) ? f : { ...f, attachments: [...f.attachments, { filePath, filename: name }] }));
          setCopying((c) => ({ ...c, left: c.left - 1 }));
          if (saves.current!.id != null || saves.current!.dirty) touched();
        },
        (err) => {
          if (!mounted.current) return;
          setCopying((c) => ({ left: c.left - 1, failed: [...c.failed, file] }));
          useUi.getState().pushToast({ kind: "error", message: t("compose:forwardAttachFailed", { name, detail: errorMessage(err) }) });
        },
      );
    }
  };
  useEffect(() => {
    mounted.current = true;
    writer.enter();
    if (state.mode === "forward" && !state.initial && !state.draftId) copyFiles((source?.attachments ?? []).filter((a) => !a.isInline));
    return () => {
      mounted.current = false;
      writer.leave();
    };
    // Once per message being written.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Short answers to pick from: the model's own for this email, or the usual three.
  const threadId = source?.threadId;
  const { aiQuickReplies } = settings;
  const aiKnown = useAiStatus().isSuccess;
  useEffect(() => {
    if (!reply || state.initial || threadId == null || !aiKnown) return;
    const usual = { list: [1, 2, 3].map((n) => i18n.t(`compose:quickReply${n}`)), written: false };
    if (!ai || !aiQuickReplies) return setQuick(usual);
    let live = true;
    call("ai_quick_replies", { threadId }).then(
      (list) => live && setQuick(list.length ? { list, written: true } : usual),
      () => live && setQuick(usual),
    );
    return () => {
      live = false;
    };
  }, [reply, state.initial, threadId, ai, aiKnown, aiQuickReplies]);

  useEffect(() => {
    const el = editor.current!;
    el.innerHTML = firstBody;
    // Replies go straight to writing; a new message starts with who it is for.
    if (source && state.mode !== "forward") {
      el.focus({ preventScroll: true });
      // After a quote or a suggested text, before the signature.
      const start = el.querySelector("blockquote + div");
      if (state.prefillQuote && start) document.getSelection()?.setPosition(start, 0);
    }
    try {
      document.execCommand("styleWithCSS", false, "false");
    } catch {
      /* older engines always write tags */
    }
  }, [firstBody, source, state.mode, state.prefillQuote]);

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

  // The system may end the app as soon as it is out of sight, so nothing waits for the timer then.
  useEffect(() => onLeaving(() => {
    if (finished.current || !saves.current!.dirty) return;
    clearTimeout(timer.current);
    write().then(() => setStatus("saved"), () => {});
  }), [write]);
  useEffect(() => {
    if (state.draftId != null) noteDraft(state.draftId, source);
    return forgetDraft;
  }, [state, source]);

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

  const send = async (how: { at?: number; done?: boolean; instant?: boolean } = {}) => {
    if (sending) return;
    if (typing.to.trim() || typing.cc.trim() || typing.bcc.trim()) return setError(t("compose:invalidRecipient"));
    if (fields.to.length + fields.cc.length + fields.bcc.length === 0) return setError(t("compose:addRecipient"));
    if (copying.left > 0) return setError(t("compose:forwardAttaching"));
    // A time kept with the draft counts once Send is tapped; one that has passed means now.
    const kept = how.at == null && !how.instant ? plan : null;
    const done = how.done || kept?.done === true;
    const sendAt = how.instant ? Date.now() : how.at ?? (kept && kept.at > Date.now() + 60_000 ? kept.at : undefined);
    const scheduled = sendAt != null && !how.instant;
    // Kept on the draft, so opening it again from the outbox brings the time back.
    if (scheduled) planned.current = { at: sendAt, done };
    setSending(true);
    clearTimeout(timer.current);
    // Browsers only allow sound straight from a tap.
    playSound("send");
    try {
      const draftId = await write();
      forgetDraft();
      const { actionId, dispatchAt, sendFrom } = await call("queue_send", { args: { draftId, sendAt, followUpAt: remindAt ?? undefined } });
      finished.current = true;
      close();
      refreshLists();
      const ui = useUi.getState();
      const archived = done && threadId != null;
      if (threadId != null && (done || settings.leaveAfterReply)) leave([threadId]);
      if (archived) void performThreadAction("archive", [threadId]);
      const undo = () => void call("cancel_send", { actionId }).then(async ({ cancelled }) => {
        if (!cancelled) return;
        if (archived) void performThreadAction("unarchive", [threadId]);
        ui.openComposer(savedComposer(await call("reopen_draft", { draftId }), source));
        refreshLists();
      }).catch((err) => ui.pushToast({ kind: "error", message: errorMessage(err) }));
      if (how.instant) {
        ui.pushToast({ kind: "info", message: t("compose:queued") });
        setTimeout(refreshLists, 500);
      } else if (scheduled) {
        ui.pushToast({
          kind: "info",
          // Said at once when the server doesn't have it yet: a phone that stays offline sends nothing.
          message: sendFrom === "waiting" ? t("server:waitingToast", { date: dayAndTime(sendAt) }) : t("mobile:scheduled", { when: dayAndTime(sendAt) }),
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
      const raw = errorMessage(err);
      const why = describeSendFailure(raw);
      setSending(false);
      if (saves.current!.id != null) noteDraft(saves.current!.id, source);
      setError(why.kind === "adminDisabledSmtp" ? t("thread:sendError.smtpDisabled") : t("compose:couldntSend", { error: why.reason || raw }));
    }
  };
  const later = () => {
    const choice = { done: plan?.done ?? false, hold: false };
    useMobile.getState().openSheet({
      kind: "sendLater",
      extra: <LaterOptions reply={reply} choice={choice} />,
      onPick: (at) => {
        if (!choice.hold) return void send({ at, done: choice.done });
        setPlan({ at, done: choice.done });
        touched();
      },
    }, "composer");
  };
  const track = (on: boolean) => {
    tracking.current = on;
    setTrackOpens(on);
    touched();
  };
  const remind = () => useMobile.getState().openSheet({ kind: "sendLater", title: t("compose:followUp.title"), remind: true, onPick: setRemindAt }, "composer");
  const add = (added: DraftAttachment[]) => {
    const fresh = added.filter((f) => !latest.current.attachments.some((x) => x.filePath === f.filePath));
    if (fresh.length > 0) change({ attachments: [...latest.current.attachments, ...fresh] });
  };
  const attach = () => void pickFiles().then(add, (err) => setError(t("compose:couldntPickFiles", { error: errorMessage(err) })));
  const insertSnippet = (x: Snippet) => {
    if (x.subject && !latest.current.subject) change({ subject: x.subject });
    body.insertText(fromSnippet(x));
  };
  const saveSnippet = async () => {
    const words = htmlToText(stripSignature(body.html())).trim();
    const subject = fields.subject.trim();
    const { pushToast } = useUi.getState();
    try {
      await call("save_snippet", { snippet: { id: null, name: subject || words.split("\n")[0].slice(0, 40), shortcut: null, subject: subject || null, bodyText: words } });
      void queryClient.invalidateQueries({ queryKey: ["snippets"] });
      pushToast({ kind: "info", message: t("compose:snippetSaved") });
    } catch (err) {
      pushToast({ kind: "error", message: errorMessage(err) });
    }
  };
  const providers = useMeetingProviders()(fields.accountId ?? null);
  const meet = () => {
    const seen = new Set([account?.email.toLowerCase()]);
    const guests = [...latest.current.to, ...latest.current.cc].filter((p) => !seen.has(p.email.toLowerCase()) && seen.add(p.email.toLowerCase()));
    const created = (event: CalendarEvent) => {
      closeSheet();
      const waiting = reportEventSync(event);
      if (!event.joinUrl) return;
      body.insertHtml(meetingBlock({ title: event.summary ?? "", startsAt: event.startsAt, endsAt: event.endsAt ?? event.startsAt, joinUrl: event.joinUrl }, t("compose:meeting.join")));
      if (!waiting) useUi.getState().pushToast({ kind: "info", message: t("compose:meeting.created") });
    };
    openPanel("meeting", t("compose:meeting.title"), <Meeting accountId={fields.accountId!} providers={providers} subject={latest.current.subject} guests={guests} onCreated={created} />, "composer");
  };
  const showSnippets = () => openPanel("snippets", t("commands:title.insertSnippet").replace("…", ""), <Snippets onPick={insertSnippet} />, "composer");
  const showTimes = () => openPanel("availability", t("calendar:availability.title"), <Availability onInsert={body.insertHtml} />, "composer");
  const groups: ThreadAction[][] = [
    [
      { id: "later", icon: Clock, label: t("mobile:sendLaterTitle"), run: later },
      ...(reply ? [{ id: "done", icon: Archive, label: t("mobile:sendArchive"), run: () => void send({ done: true }) }] : []),
      { id: "instant", icon: Send, label: t("mobile:sendInstant"), run: () => void send({ instant: true }) },
      { id: "remind", icon: Bell, label: t("compose:followUp.title"), run: remind },
      ...(canTrack && !tracked ? [{ id: "track", icon: Eye, label: t("server:opens.composeOff"), run: () => track(true) }] : []),
    ],
    [
      { id: "snippet", icon: TextQuote, label: t("commands:title.insertSnippet").replace("…", ""), run: showSnippets },
      { id: "times", icon: CalendarClock, label: t("calendar:availability.title"), run: showTimes },
      ...(signatures.length > 0 ? [{
        id: "signature", icon: PenLine, label: t("compose:signature.label"),
        run: () => openPanel("signature", t("compose:signature.label"), <Signatures list={signatures} active={signature?.id ?? null} onPick={setChosenSignature} />, "composer"),
      }] : []),
      ...(providers.length > 0 ? [{ id: "meeting", icon: Video, label: t(providers.length > 1 ? "compose:meeting.title" : `compose:meeting.${providers[0]}`), run: meet }] : []),
      ...(body.empty ? [] : [{ id: "save", icon: BookmarkPlus, label: t("compose:saveAsSnippet"), run: () => void saveSnippet() }]),
    ],
    [{ id: "discard", icon: Trash2, label: t("mobile:discard"), danger: true, run: () => void discard() }],
  ];
  const more = () => openPanel("write", t("mobile:moreTools"), <ActionRows groups={groups} />, "composer");

  // Shortcuts and the command menu reach the message being written through here.
  const doIt = useRef<Parameters<typeof onComposerAction>[0]>(() => {});
  doIt.current = (action, words) => {
    if (sending) return;
    if (action === "send") void send();
    else if (action === "send_done") void send({ done: true });
    else if (action === "instant_send") void send({ instant: true });
    else if (action === "send_later") later();
    else if (action === "attach") attach();
    else if (action === "snippet") showSnippets();
    else if (action === "share_availability") showTimes();
    else if (action === "discard") void discard();
    else if (action === "quote_selection") body.insertHtml(quoteBlock(words ?? ""));
    else if (!ai) useUi.getState().pushToast({ kind: "info", message: t("mobile:aiOff") });
    else if (action === "proofread") void writer.proofread();
    else setTool("write");
  };
  useEffect(() => onComposerAction((action, words) => doIt.current(action, words)), []);

  const answerWith = (words: string) => {
    if (!quick?.written) return body.insertText(words);
    // The model's options are the gist; the whole email is written from one.
    void writer.run({ instruction: `Write the reply. The gist the user picked: "${words}". Turn it into a complete email.` }, voiced);
  };

  const recipients = (key: Field, label: string, trailing?: React.ReactNode) => (
    <PeopleInput
      label={label}
      people={fields[key]}
      text={typing[key]}
      accountId={settings.contactSuggestAllAccounts ? undefined : fields.accountId}
      autoFocus={key === "to" && (!source || state.mode === "forward") && fields.to.length === 0}
      trailing={trailing}
      onPeople={(next) => change({ [key]: next })}
      onText={(next) => {
        setTyping((s) => ({ ...s, [key]: next }));
        setError(null);
      }}
    />
  );
  const side = useSide() != null;
  const actions: ThreadAction[] = [
    { id: "send", icon: SendHorizontal, label: t("mobile:send"), run: () => void send() },
    { id: "later", icon: Clock, label: t("mobile:sendLaterTitle"), run: later },
    { id: "attach", icon: Paperclip, label: t("mobile:attach"), run: attach },
    ...(ai ? [{ id: "write", icon: Sparkles, label: t(body.empty ? "compose:ai.write" : "compose:ai.edit"), run: () => setTool("write") }] : []),
    { id: "discard", icon: Trash2, label: t("mobile:discard"), danger: true, run: () => void discard() },
    { id: "more", icon: Ellipsis, label: t("mobile:more"), run: more },
  ];

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
      onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
      onDrop={(e) => {
        if (e.dataTransfer.files.length === 0) return;
        e.preventDefault();
        add(fromFiles(e.dataTransfer.files));
      }}
    >
      <header
        className="flex shrink-0 items-center gap-2 px-3"
        style={{ paddingTop: `calc(var(--safe-top) + ${layout.short ? 4 : 8}px)`, paddingRight: "calc(var(--safe-right) + var(--beside) + 12px)", paddingBottom: "calc(4px + var(--under))" }}
      >
        <IconButton icon={X} label={t("mobile:close")} onClick={close} />
        <h1 className="min-w-0 flex-1 truncate px-1 text-lg font-medium">{t(`compose:modeTitles.${state.mode}`)}</h1>
        <span className="px-2 text-sm text-muted" role="status">
          {status === "saved" ? t("mobile:draftSaved") : status === "saving" ? t("mobile:saving") : ""}
        </span>
        {!deck && <IconButton icon={Trash2} label={t("mobile:discard")} onClick={() => void discard()} />}
      </header>

      <div className="scroll flex min-h-0 flex-1 flex-col" style={{ paddingRight: "var(--safe-right)" }}>
        {/* Lines stay readable however wide the pane is. */}
        <div className="mx-auto flex w-full max-w-3xl shrink-0 grow flex-col">
        {error && <p role="alert" className="mx-4 mb-1 rounded-2xl bg-danger/12 px-4 py-3 font-medium text-danger">{error}</p>}
        {accounts.length > 1 && (
          <div className="from-account flex shrink-0 items-center gap-2 border-b border-line-soft py-1 pl-4">
            <span className="w-9 shrink-0 text-muted" aria-hidden>{t("mobile:from")}</span>
            <Select
              className="w-full"
              label={t("mobile:from")}
              value={String(fields.accountId)}
              onValueChange={(next) => {
                picked.current = true;
                setChosenSignature(undefined);
                change({ accountId: Number(next) });
              }}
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
                <FileIcon file={{ filename: f.filename, mimeType: null }} size={20} />
                <span className="min-w-0 flex-1 truncate">{f.filename}</span>
                <IconButton icon={X} label={t("mobile:removeFile", { name: f.filename })} onClick={() => change({ attachments: fields.attachments.filter((_, n) => n !== i) })} />
              </li>
            ))}
          </ul>
        )}
        {copying.left > 0 && <p role="status" className="shrink-0 border-b border-line-soft px-4 py-3 text-sm text-muted">{t("compose:forwardAttachingCount", { count: copying.left })}</p>}
        {copying.failed.length > 0 && (
          <div className="flex shrink-0 items-center gap-2 border-b border-line-soft py-1 pl-4 text-sm">
            <span className="min-w-0 flex-1 truncate text-danger">{copying.failed.map((f) => f.filename).join(", ")}</span>
            <TextButton onClick={() => copyFiles(copying.failed)}>{t("mobile:retry")}</TextButton>
            <IconButton icon={X} label={t("mobile:close")} onClick={() => setCopying({ left: 0, failed: [] })} />
          </div>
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
          onInput={body.onInput}
          onFocus={() => setWriting(true)}
          onBlur={() => setWriting(false)}
          onPaste={(e) => {
            const files = fromFiles(e.clipboardData.files);
            if (files.length > 0) {
              e.preventDefault();
              return add(files);
            }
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
      </div>

      <div className="mx-auto w-full max-w-3xl shrink-0">
      {body.mention ? <Mentions mention={body.mention} />
        : tool === "write" && !writer.busy ? <WriteBar writer={writer} empty={body.empty} reply={reply} voiced={voiced} onClose={() => { setTool(null); body.focus(); }} />
          : writer.busy || writer.result || writer.offers.length > 0 ? (
            <ResultBar
              writer={writer}
              voiced={voiced}
              onEvent={(offer) => {
                const prefill = calendarPrefill(offer);
                if (prefill) newEvent({ ...prefill, accountId: fields.accountId, attendees: [...fields.to, ...fields.cc] });
              }}
            />
          ) : quick && reply && body.empty && !(layout.short && writing) && <QuickReplies list={quick.list} onPick={answerWith} />}
      {tool === "format" && <FormatBar body={body} />}
      {(plan || remindAt || tracked) && (
        <div className="flex shrink-0 flex-wrap gap-2 border-t border-line-soft px-3 py-2">
          {plan && <Button variant="secondary" className="h-9! rounded-full! px-3! text-sm!" title={t("compose:plannedClear")} onClick={() => { setPlan(null); touched(); }}><Clock size={16} strokeWidth={1.75} aria-hidden />{t("mobile:plannedFor", { when: dayAndTime(plan.at) })}<X size={14} strokeWidth={1.75} aria-hidden /></Button>}
          {remindAt && <Button variant="secondary" className="h-9! rounded-full! px-3! text-sm!" title={t("compose:followUp.clear")} onClick={() => setRemindAt(null)}><Bell size={16} strokeWidth={1.75} aria-hidden />{t("compose:followUp.set", { when: dayAndTime(remindAt) })}<X size={14} strokeWidth={1.75} aria-hidden /></Button>}
          {tracked && <Button variant="secondary" className="h-9! rounded-full! px-3! text-sm!" aria-label={t("mobile:trackingOff")} onClick={() => track(false)}><Eye size={16} strokeWidth={1.75} aria-hidden />{t("server:opens.composeOn")}<X size={14} strokeWidth={1.75} aria-hidden /></Button>}
        </div>
      )}
      </div>
      {side && (
        <InSide>
          <SideBar
            keep
            label={t("mobile:message")}
            actions={[
              { id: "attach", icon: Paperclip, label: t("mobile:attach"), run: attach },
              { id: "format", icon: Type, label: t("mobile:formatting"), active: tool === "format", run: () => setTool(tool === "format" ? null : "format") },
              ...(ai ? [{ id: "write", icon: Sparkles, label: t(body.empty ? "compose:ai.write" : "compose:ai.edit"), active: tool === "write", run: () => setTool(tool === "write" ? null : "write") }] : []),
              { id: "later", icon: Clock, label: t("mobile:sendLaterTitle"), run: later },
            ]}
            more={{ id: "more", icon: Ellipsis, label: t("mobile:moreTools"), run: more }}
            main={{ id: "send", icon: SendHorizontal, label: t("mobile:send"), disabled: sending, run: () => void send() }}
          />
        </InSide>
      )}
      {!deck && !side && (
        // Measured by its own width: beside the fold this pane is narrower than most phones.
        <div className="@container shrink-0">
        <div
          role="toolbar"
          aria-label={t("mobile:message")}
          className="flex items-center gap-2 border-t border-line-soft px-3 py-2 @max-[26rem]:gap-0"
          style={{ paddingBottom: "calc(var(--safe-bottom) + 8px)", paddingLeft: "max(12px, calc(50% - 24rem))", paddingRight: "max(calc(var(--safe-right) + 12px), calc(50% - 24rem))" }}
          // Tapping a tool must not close the on-screen keyboard.
          onPointerDown={(e) => e.preventDefault()}
        >
          <IconButton icon={Paperclip} label={t("mobile:attach")} onClick={attach} />
          <IconButton icon={Type} label={t("mobile:formatting")} aria-expanded={tool === "format"} active={tool === "format"} onClick={() => setTool(tool === "format" ? null : "format")} />
          {ai && <IconButton icon={Sparkles} label={t(body.empty ? "compose:ai.write" : "compose:ai.edit")} aria-expanded={tool === "write"} active={tool === "write"} onClick={() => setTool(tool === "write" ? null : "write")} />}
          <IconButton icon={Ellipsis} label={t("mobile:moreTools")} aria-haspopup="dialog" onClick={more} />
          <span className="flex-1" />
          <IconButton icon={Clock} label={t("mobile:sendLaterTitle")} onClick={later} className="@max-[26rem]:hidden" />
          <MainButton icon={SendHorizontal} label={t("mobile:send")} names={names} disabled={sending} onClick={() => void send()} />
        </div>
        </div>
      )}
      <InDeck>
        <div className="grid h-full max-h-60 grid-cols-3 gap-2 p-3">
          {actions.map((a, i) => <DeckButton key={a.id} action={a} primary={i === 0} />)}
        </div>
      </InDeck>
    </div>
  );
}

/** Two choices below the times; they only matter once a time is tapped. */
function LaterOptions({ reply, choice }: { reply: boolean; choice: { done: boolean; hold: boolean } }) {
  const { t } = useTranslation();
  const alone = useConnection((c) => c.mode !== "server");
  const [, draw] = useState(0);
  const row = (key: "done" | "hold", label: string) => (
    <label className="flex min-h-13 items-center gap-4">
      <span className="flex-1">{label}</span>
      <Switch
        aria-label={label}
        checked={choice[key]}
        onCheckedChange={(on) => {
          choice[key] = on;
          draw((n) => n + 1);
        }}
      />
    </label>
  );
  return (
    <div className="mt-2 border-t border-line-soft pt-2">
      {reply && row("done", t("compose:laterDone"))}
      {row("hold", t("mobile:holdLater"))}
      {alone && <p className="m-0 pt-2 text-sm text-soft">{t("mobile:sendLaterOpen")}</p>}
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
