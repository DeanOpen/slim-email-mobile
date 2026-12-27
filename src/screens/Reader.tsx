import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowRight,
  ArrowLeft, Bell, BellOff, ChevronDown, ChevronLeft, ChevronUp, Clock, Copy, MailOpen, MoreHorizontal, PenLine, Quote, Reply, Search, Sparkles, Star, X,
} from "lucide-react";
import type { MessageDetail, ThreadDetail } from "@core/ipc/types";
import { addressName, relativeTime } from "@core/lib/format";
import { opensLine } from "@core/lib/opens";
import { splitQuotedTail } from "@core/lib/quotes";
import { displaySubject } from "@core/lib/subject";
import { toggleMessageTranslation } from "@core/lib/translate";
import { isSetAside } from "@core/lib/aside";
import { latestUnsubscribeMessage, unsubscribeThread } from "@core/lib/unsubscribe";
import { fireComposerAction, threadSelectionText } from "@core/keyboard/commands";
import { queryClient } from "@core/queries/client";
import { useAccounts, useAiStatus, useLabels, useSettings, useThread } from "@core/queries/hooks";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import { useUi } from "@core/stores/ui";
import { Button } from "@kit/button/button";
import { Skeleton } from "@kit/skeleton/skeleton";
import { attachTouch, type TouchHandlers } from "../input/touch";
import type { Layout } from "../layout/layout";
import { act, answer, answerActions, continueDraft, markOpened, step, threadActions, type ThreadAction } from "../state/actions";
import { useLook } from "../state/look";
import { useMobile } from "../state/mobile";
import { useControls } from "../state/controls";
import { copyAndSay, openLink, print } from "../native";
import { dayAndTime } from "../lib/when";
import { Avatar, cx, DeckButton, Empty, IconButton, MainButton, TextButton } from "../ui/basics";
import { useBackButton } from "../input/useBackButton";
import { InDeck } from "../ui/deck";
import { ToolbarActions } from "../ui/ReaderToolbar";
import { InSide, SideBar, useSide } from "../ui/side";
import { MailFrame } from "./MailFrame";
import { QuoteToggle } from "./QuoteToggle";
import { Files } from "./reader/Files";
import { FindBar } from "./reader/Find";
import { Invites } from "./reader/Invite";
import { openMessage } from "./reader/MessageMenu";
import { summarize, Summary } from "./reader/Summary";
import { Translate } from "./reader/Translate";

export function Reader({ layout, hidden, theme }: { layout: Layout; hidden: boolean; theme: string }) {
  const { t } = useTranslation();
  const openId = useUi((s) => s.openThreadId);
  const last = useRef<number | null>(null);
  if (openId != null) last.current = openId;
  // While it slides away the email stays on it.
  const id = openId ?? (layout.panes === 1 ? last.current : null);
  if (id == null) return hidden ? null : <Empty icon={<MailOpen size={26} strokeWidth={1.75} />} title={t("mobile:readerEmpty")} />;
  return <Conversation key={id} id={id} layout={layout} theme={theme} live={openId != null} />;
}

function Conversation({ id, layout, theme, live }: { id: number; layout: Layout; theme: string; live: boolean }) {
  const { t } = useTranslation();
  const query = useThread(id);
  const detail = query.data;
  const composing = useUi((s) => s.composer != null);
  const newer = useUi((s) => s.visibleThreadIds[s.visibleThreadIds.indexOf(id) - 1]);
  const older = useUi((s) => (s.visibleThreadIds.includes(id) ? s.visibleThreadIds[s.visibleThreadIds.indexOf(id) + 1] : undefined));
  const scroller = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ x: number; armed: boolean } | null>(null);
  const deck = layout.posture === "tabletop";

  useKeepPlace(scroller);

  const unread = (detail?.thread.unreadCount ?? 0) > 0;
  useEffect(() => {
    if (live && unread) markOpened(id);
    // Only on opening: marking it unread later must stick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, detail != null]);

  const swipe = useMemo<TouchHandlers>(() => ({
    width: () => scroller.current?.offsetWidth ?? 360,
    onDrag: (dx, outcome) => {
      const target = step(dx > 0 ? -1 : 1);
      setDrag({ x: target == null ? dx * 0.12 : dx * 0.6, armed: target != null && outcome != null });
    },
    onDrop: (outcome) => {
      setDrag(null);
      const target = outcome && step(outcome === "right" ? -1 : 1);
      if (target) useUi.getState().openThread(target);
    },
  }), []);
  useEffect(() => attachTouch(scroller.current!, swipe), [swipe]);

  const actions = threadActions([id], "reader");
  const answers = answerActions(id);
  const toolbar = useLook((s) => s.toolbar);
  const names = useLook((s) => s.names) && !layout.short;
  const all: Record<string, ThreadAction> = { ...actions, ...answers };
  const openSheet = useMobile((s) => s.openSheet);
  const more: ThreadAction = {
    id: "more", icon: MoreHorizontal, label: t("mobile:more"), run: () => openSheet({ kind: "thread", ids: [id] }, "reader"),
  };
  const messages = detail?.messages ?? [];
  const last = messages.filter((m) => !m.isDraft).at(-1);
  const { data: settings } = useSettings();
  const [find, setFind] = useState(0);
  useBackButton(live && find > 0 ? 1 : 0, () => setFind(0));
  const [allOpen, setAllOpen] = useState<boolean | null>(null);
  const quote = (text: string) => {
    if (useUi.getState().composer) fireComposerAction("quote_selection", text);
    else if (last) answer(last, "reply_all", { prefillQuote: text });
  };
  useControls("reader", {
    find: () => setFind((n) => n + 1),
    expandAll: () => setAllOpen((all) => !(all ?? settings?.expandAllMessages ?? false)),
    message: (delta) => {
      const el = scroller.current!;
      const heads = [...el.querySelectorAll<HTMLElement>("[data-message]")];
      const y = (h: HTMLElement) => h.getBoundingClientRect().top - el.getBoundingClientRect().top;
      const next = delta > 0 ? heads.find((h) => y(h) > 8) : heads.reverse().find((h) => y(h) < -8);
      if (next) el.scrollBy({ top: y(next), behavior: "smooth" });
    },
    scroll: (delta) => scroller.current!.scrollBy({ top: delta * scroller.current!.clientHeight * 0.8, behavior: "smooth" }),
    summarize: () => void summarize(id),
    translate: () => last && toggleMessageTranslation(last, settings),
    quote: () => {
      const text = threadSelectionText();
      if (text) quote(text);
    },
    printMessage: () => last && void print(id, last.id),
  }, live);

  const side = useSide() != null;
  const close = () => useUi.getState().openThread(null);
  const starred = !!detail?.thread.isStarred;

  return (
    <>
      {side ? live && !composing && (
        <InSide>
          <SideBar
            label={t("mobile:more")}
            top={[
              [{ id: "back", icon: layout.panes > 1 ? X : ChevronLeft, label: t(layout.panes > 1 ? "mobile:close" : "mobile:back"), run: close }],
              // Beside the list a tap there does the same.
              ...(layout.panes > 1 ? [] : [[
                { id: "newer", icon: ChevronUp, label: t("mobile:newer"), disabled: newer == null, run: () => newer != null && useUi.getState().openThread(newer) },
                { id: "older", icon: ChevronDown, label: t("mobile:older"), disabled: older == null, run: () => older != null && useUi.getState().openThread(older) },
              ]]),
            ]}
            actions={[
              ...toolbar.map((x) => all[x]),
              { id: "star", icon: Star, label: t("mobile:star"), filled: starred, run: () => act(starred ? "unstar" : "star", [id]) },
              { id: "find", icon: Search, label: t("mobile:findHere"), disabled: !detail, run: () => setFind((n) => n + 1) },
            ].filter((a, i, list) => list.findIndex((b) => b.id === a.id) === i)}
            more={more}
            main={{ id: "reply", icon: Reply, label: t("mobile:reply"), disabled: !detail, run: answers.reply.run }}
          />
        </InSide>
      ) : <header
        className="flex shrink-0 items-center gap-2 px-3"
        style={{ paddingTop: `calc(var(--safe-top) + ${layout.short ? 4 : 8}px)`, paddingRight: "calc(var(--safe-right) + var(--beside) + 12px)", paddingBottom: "calc(4px + var(--under))" }}
      >
        <IconButton icon={layout.panes > 1 ? X : ArrowLeft} label={t(layout.panes > 1 ? "mobile:close" : "mobile:back")} onClick={close} />
        <span className={cx("min-w-0 flex-1 truncate px-1 font-medium", !layout.short && "invisible")} aria-hidden>
          {layout.short && displaySubject(detail?.thread.subject ?? "")}
        </span>
        <IconButton icon={Search} label={t("mobile:findHere")} disabled={!detail} aria-expanded={find > 0} onClick={() => setFind((n) => n + 1)} />
        <IconButton icon={ChevronUp} label={t("mobile:newer")} disabled={newer == null} onClick={() => newer != null && useUi.getState().openThread(newer)} />
        <IconButton icon={ChevronDown} label={t("mobile:older")} disabled={older == null} onClick={() => older != null && useUi.getState().openThread(older)} />
        <Button
          variant="ghost"
          aria-pressed={!!detail?.thread.isStarred}
          aria-label={t("mobile:star")}
          title={t("mobile:star")}
          onClick={() => act(detail?.thread.isStarred ? "unstar" : "star", [id])}
          className="w-10 shrink-0 rounded-full! p-0!"
        >
          <Star size={20} strokeWidth={1.75} aria-hidden className={detail?.thread.isStarred ? "fill-star text-star" : ""} />
        </Button>
      </header>}
      {side && <div className="shrink-0" style={{ height: `calc(var(--safe-top) + ${layout.short ? 6 : 14}px)` }} />}

      {find > 0 && <FindBar scroller={scroller} signal={find} onClose={() => setFind(0)} />}
      <QuoteSelection scroller={scroller} onQuote={quote} />
      <div
        ref={scroller}
        className="scroll min-h-0 flex-1 touch-pan-y"
        style={{ transform: drag ? `translateX(${drag.x}px)` : undefined, opacity: drag?.armed ? 0.55 : 1, transition: drag ? "none" : "transform 240ms var(--ease-standard)" }}
      >
        <article className="mx-auto max-w-3xl px-4 pb-8" style={{ paddingRight: "max(1rem, var(--safe-right))" }}>
          {query.isError ? (
            <Empty title={t("mobile:loadFailed")}>
              <TextButton onClick={() => void query.refetch()}>{t("mobile:retry")}</TextButton>
            </Empty>
          ) : (
            <>
              <h1 className={cx("pb-2 font-display font-medium tracking-tight break-words", layout.short ? "pt-1 text-lg" : "pt-2 text-xl")}>
                {detail && (displaySubject(detail.thread.subject) || t("thread:noSubject"))}
              </h1>
              {query.isPending && <Skeleton avatar lines={4} className="pt-4" label={t("common:loading")} />}
              {detail && <About detail={detail} last={last} />}
              <Summary threadId={id} last={last} />
              <Messages messages={messages} theme={theme} swipe={swipe} all={allOpen ?? settings?.expandAllMessages ?? false} />
            </>
          )}
        </article>
      </div>

      {!deck && !side && !composing && (
        <div
          role="toolbar"
          aria-label={t("mobile:more")}
          className="flex shrink-0 items-center gap-1 border-t border-line-soft bg-bg1 px-2 py-1"
          style={{ paddingBottom: "calc(var(--safe-bottom) + 4px)", paddingLeft: "max(8px, calc(50% - 24rem))", paddingRight: "max(calc(var(--safe-right) + 8px), calc(50% - 24rem))" }}
        >
          <ToolbarActions actions={toolbar.map((x) => all[x])} more={more} bare={!names} />
          <MainButton icon={Reply} label={t("mobile:reply")} names={names} className="ml-auto" disabled={!detail} onClick={answers.reply.run} />
        </div>
      )}
      {live && !composing && (
        <InDeck>
          <div className="grid h-full auto-rows-fr grid-cols-4 gap-2 p-3">
            <DeckButton action={answers.reply} primary />
            {[answers.replyAll, answers.forward, actions.archive, actions.snooze, actions.trash, actions.read, more].map((a) => <DeckButton key={a.id} action={a} />)}
          </div>
        </InDeck>
      )}
    </>
  );
}

const CHIP = "h-8! min-h-8! rounded-full! px-3! text-xs!";

/** What this conversation is and what it offers, in one row under the subject. */
function About({ detail: { thread, messages }, last }: { detail: ThreadDetail; last: MessageDetail | undefined }) {
  const { t } = useTranslation();
  const ai = useAiStatus().data?.configured;
  const summarized = useUi((s) => !!s.aiSummaries[thread.id]);
  const waits = thread.snoozedUntil;
  const { data: labels } = useLabels();
  const cancelReminder = async () => {
    try {
      await call("cancel_follow_up", { threadId: thread.id });
      for (const key of ["thread", "threads"]) void queryClient.invalidateQueries({ queryKey: [key] });
      useUi.getState().pushToast({ kind: "info", message: t("common:followUp.cancelled") });
    } catch (err) {
      useUi.getState().pushToast({ kind: "error", message: errorMessage(err) });
    }
  };
  return (
    <div data-find-skip className="flex flex-wrap items-center gap-2 pb-2 empty:hidden">
      {ai && last && !summarized && (
        <Button variant="secondary" className={CHIP} onClick={() => void summarize(thread.id)}><Sparkles size={16} strokeWidth={1.75} aria-hidden />{t("thread:aiSummary.summarize")}</Button>
      )}
      {latestUnsubscribeMessage(messages) && (
        <Button variant="secondary" className={CHIP} onClick={() => void unsubscribeThread(thread.id)}><BellOff size={16} strokeWidth={1.75} aria-hidden />{t("thread:unsubscribe")}</Button>
      )}
      {waits != null && (
        <Button variant="secondary" className={CHIP} title={t("mobile:unsnooze")} onClick={() => act("unsnooze", [thread.id])}>
          <Clock size={16} strokeWidth={1.75} aria-hidden />
          {isSetAside(waits) ? t("thread:asideBadge") : t("mobile:snoozedUntil", { when: dayAndTime(waits) })}
          <X size={14} strokeWidth={1.75} aria-hidden />
        </Button>
      )}
      {thread.followUpAt != null && (
        <Button variant="secondary" className={CHIP} title={t("common:followUp.cancel")} onClick={() => void cancelReminder()}>
          <Bell size={16} strokeWidth={1.75} aria-hidden />
          {thread.followUpDue ? t("common:followUp.noReply") : t("common:followUp.badge", { when: dayAndTime(thread.followUpAt) })}
          <X size={14} strokeWidth={1.75} aria-hidden />
        </Button>
      )}
      {(labels ?? []).filter((l) => thread.labels.includes(l.id)).map((label) => (
        <span key={label.id} className="flex items-center gap-1.5 text-sm text-soft">
          <span className="size-2 rounded-full bg-accent" style={label.color ? { background: label.color } : undefined} aria-hidden />
          {label.name}
        </span>
      ))}
    </div>
  );
}

/** Words picked in an email can start the reply. */
function QuoteSelection({ scroller, onQuote }: { scroller: React.RefObject<HTMLDivElement | null>; onQuote: (text: string) => void }) {
  const { t } = useTranslation("mobile");
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let timer = 0;
    const look = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const focus = document.getSelection()?.anchorNode;
        const here = document.activeElement?.tagName === "IFRAME" || (focus && scroller.current?.contains(focus));
        setText(here ? threadSelectionText() : null);
      }, 250);
    };
    document.addEventListener("selectionchange", look);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", look);
    };
  }, [scroller]);
  if (!text) return null;
  return (
    // Over the text, so nothing moves under a selection that is still being made.
    <div className="relative z-10 flex h-0 justify-center">
      <Button variant="secondary" className="mt-2 rounded-full! shadow-md!" onPointerDown={(e) => e.preventDefault()} onClick={() => { setText(null); onQuote(text); }}>
        <Quote size={18} strokeWidth={1.75} aria-hidden />
        {t("quoteReply")}
      </Button>
    </div>
  );
}

/** Text reflows when the pane changes width; stay at the same place in it. */
function useKeepPlace(ref: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = ref.current!;
    let width = el.clientWidth;
    let place = 0;
    let holding = 0;
    const onScroll = () => {
      if (el.clientWidth !== width || performance.now() < holding) return;
      place = el.scrollTop / Math.max(1, el.scrollHeight);
    };
    const restore = () => {
      if (el.clientWidth !== width) {
        width = el.clientWidth;
        holding = performance.now() + 500;
      }
      if (performance.now() < holding) el.scrollTop = place * el.scrollHeight;
    };
    const ro = new ResizeObserver(restore);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", onScroll);
    };
  }, [ref]);
}

function Messages({ messages, theme, swipe, all }: { messages: MessageDetail[]; theme: string; swipe: TouchHandlers; /** Everything open, unless closed by hand since. */ all: boolean }) {
  const { t } = useTranslation();
  const firstUnread = useRef<number | null>(null);
  const [toggled, setToggled] = useState<Record<number, boolean>>({});
  const [showAll, setShowAll] = useState(false);
  const before = useRef(all);
  if (before.current !== all) {
    before.current = all;
    setToggled({});
  }
  const lastRead = messages.filter((m) => !m.isDraft).at(-1);
  if (firstUnread.current == null) firstUnread.current = messages.find((m) => !m.isRead && !m.isDraft)?.id ?? null;
  const firstIndex = messages.findIndex((m) => m.id === firstUnread.current);
  const open = (m: MessageDetail, i: number) => toggled[m.id] ?? (all || m.id === lastRead?.id || (firstIndex >= 0 && i >= firstIndex));

  // Long threads: only the first and what is open, the rest behind one tap.
  const hidden = showAll ? [] : messages.filter((m, i) => i > 0 && i < messages.length - 1 && !open(m, i) && !m.isDraft);
  const folded = hidden.length > 2 ? new Set(hidden.map((m) => m.id)) : new Set<number>();
  return messages.map((m, i) => {
    if (folded.has(m.id)) {
      return m.id !== hidden[0].id ? null : (
        <div key={m.id} className="border-t border-line-soft py-2">
          <Button variant="secondary" className="w-full" onClick={() => setShowAll(true)}>{t("mobile:earlier", { count: hidden.length })}</Button>
        </div>
      );
    }
    if (m.isDraft) return <Draft key={m.id} message={m} replyTo={lastRead} />;
    return (
      <Message
        key={m.id}
        message={m}
        first={i === 0}
        open={open(m, i)}
        onToggle={messages.length > 1 ? () => setToggled((s) => ({ ...s, [m.id]: !open(m, i) })) : undefined}
        theme={theme}
        swipe={swipe}
      />
    );
  });
}

function Draft({ message, replyTo }: { message: MessageDetail; replyTo?: MessageDetail }) {
  const { t } = useTranslation();
  const editing = useUi((s) => s.composer?.draftId === message.id);
  if (editing) return null;
  const { sendState: state, sendAt } = message;
  const failed = state === "failed" || state === "unconfirmed";
  const badge = failed ? t("thread:sendFailedBadge")
    : state === "queued" && sendAt && sendAt > Date.now() + 60_000 ? t("mobile:scheduled", { when: dayAndTime(sendAt) })
      : state ? message.sendFrom === "waiting" ? t("mobile:outboxScreen.waitingGroup") : t("thread:sendingBadge") : t("thread:draftBadge");
  return (
    <section className="flex items-center gap-3 border-t border-line-soft py-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-bg2 text-danger" aria-hidden><PenLine size={18} /></span>
      <div className="min-w-0 flex-1">
        <p className={cx("font-medium", (failed || !state) && "text-danger")}>{badge}</p>
        <p className="truncate text-sm text-muted">{message.snippet}</p>
      </div>
      {state == null
        ? <IconButton icon={ArrowRight} label={t("mobile:continueDraft")} variant="secondary" onClick={() => void continueDraft(message.id, replyTo)} />
        : <TextButton onClick={() => useMobile.getState().setTab("outbox")}>{t("mobile:nav.outbox")}</TextButton>}
    </section>
  );
}

function Message({
  message: m, first, open, onToggle, theme, swipe,
}: { message: MessageDetail; first: boolean; open: boolean; onToggle?: () => void; theme: string; swipe: TouchHandlers }) {
  const { t } = useTranslation();
  const { data: accounts } = useAccounts();
  const self = new Set((accounts ?? []).map((a) => a.email.toLowerCase()));
  const names = [...m.to, ...m.cc].map((a) => (self.has(a.email.toLowerCase()) ? null : addressName(a)));
  const to = names.length === 1 && names[0] == null ? t("mobile:toYou") : t("mobile:to", { names: names.map((n) => n ?? "me").join(", ") });
  const files = m.attachments.filter((a) => !a.isInline);
  const viaDomain = m.via?.split("@").at(-1);
  const opens = open ? opensLine(m.opens) : null;
  const Head = onToggle ? "button" : "div";
  return (
    <section className={cx(!first && "border-t border-line-soft")} data-message aria-label={addressName(m.from)}>
      <div data-find-skip className="flex items-start">
        <Head
          {...(onToggle && { type: "button" as const, onClick: onToggle, "aria-expanded": open })}
          className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2.5 text-left"
        >
          <Avatar person={m.from} size={40} />
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline gap-2">
              <span className="min-w-0 truncate font-medium">{addressName(m.from)}</span>
              <span className="ml-auto shrink-0 text-sm text-muted tabular-nums">{relativeTime(m.date)}</span>
            </span>
            <span className="block truncate text-sm text-muted">{open ? [to, viaDomain && `${t("thread:details.via")} ${viaDomain}`].filter(Boolean).join(", ") : m.snippet}</span>
            {opens && <span className="block truncate text-sm text-muted">{opens.text}</span>}
          </span>
        </Head>
        {open && (
          <IconButton
            icon={MoreHorizontal}
            label={t("mobile:messageMenu", { name: addressName(m.from) })}
            aria-haspopup="dialog"
            className="mt-3 -mr-2.5"
            onClick={() => openMessage(m)}
          />
        )}
      </div>
      {open && (
        <div className="pb-6">
          {m.verificationCode && (
            <div data-find-skip className="mb-4 flex items-center gap-3 rounded-2xl bg-bg2 p-2 pl-4">
              <p className="min-w-0 flex-1 text-sm text-muted">
                {t("thread:verificationCode.found")}
                <span className="block text-lg font-medium text-ink tabular-nums select-text">{m.verificationCode}</span>
              </p>
              <TextButton onClick={() => void copyAndSay(m.verificationCode!, t("thread:verificationCode.copied"))}>
                <Copy size={18} strokeWidth={1.75} aria-hidden />
                {t("thread:verificationCode.copy")}
              </TextButton>
            </div>
          )}
          {m.automationNote && (
            <div className="mb-4 rounded-2xl bg-bg2 px-4 py-3 select-text">
              <h3 className="text-sm text-muted">{t("thread:automationNote")}</h3>
              <p className="whitespace-pre-line">{m.automationNote}</p>
            </div>
          )}
          <Invites messageId={m.id} />
          <Translate message={m}>
            <div className="select-text">
              {m.htmlBody ? (
                <MailFrame html={m.htmlBody} theme={theme} swipe={swipe} />
              ) : m.textBody ? (
                <PlainText text={m.textBody} />
              ) : (
                <p className="text-muted">{t(m.bodyState === "cached" ? "mobile:noBody" : "mobile:bodyLoading")}</p>
              )}
            </div>
          </Translate>
          <Files files={files} />
        </div>
      )}
    </section>
  );
}

const LINK = /(https?:\/\/[^\s<>"')\]]+[^\s<>"')\].,;:!?])/g;

function PlainText({ text }: { text: string }) {
  const [quoted, setQuoted] = useState(false);
  const [body, quote] = useMemo(() => splitQuotedTail(text), [text]);
  const shown = quoted || !quote ? text : body;
  return (
    <>
      <div className="leading-relaxed break-words whitespace-pre-wrap">
        {shown.trimEnd().split(LINK).map((part, i) =>
          i % 2 ? (
            <a key={i} href={part} className="text-accent underline underline-offset-2" onClick={(e) => { e.preventDefault(); openLink(part); }}>{part}</a>
          ) : part,
        )}
      </div>
      {quote && <QuoteToggle open={quoted} onToggle={() => setQuoted(!quoted)} />}
    </>
  );
}
