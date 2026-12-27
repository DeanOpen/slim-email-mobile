import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft, ChevronDown, ChevronUp, FileText, Forward, MailOpen, MoreHorizontal, PenLine, Reply, ReplyAll, Star, X,
} from "lucide-react";
import type { MessageDetail, ThreadDetail } from "@core/ipc/types";
import { addressName, formatSize, longTime, relativeTime } from "@core/lib/format";
import { splitQuotedTail } from "@core/lib/quotes";
import { displaySubject } from "@core/lib/subject";
import { useAccounts, useThread } from "@core/queries/hooks";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import { useUi } from "@core/stores/ui";
import { Button } from "@kit/button/button";
import { Skeleton } from "@kit/skeleton/skeleton";
import { attachTouch, type TouchHandlers } from "../input/touch";
import type { Layout } from "../layout/layout";
import { act, answerThread, continueDraft, markOpened, step, threadActions, type ThreadAction } from "../state/actions";
import { useMobile } from "../state/mobile";
import { Avatar, BarButton, cx, DeckButton, Empty, IconButton, TextButton } from "../ui/basics";
import { InDeck } from "../ui/deck";
import { MailFrame, openLink } from "./MailFrame";
import { QuoteToggle } from "./QuoteToggle";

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
  const replies = replyActions(detail, t);
  const openSheet = useMobile((s) => s.openSheet);
  const more: ThreadAction = {
    id: "more", icon: MoreHorizontal, label: t("mobile:more"), run: () => openSheet({ kind: "thread", ids: [id] }, "reader"),
  };
  const messages = detail?.messages ?? [];

  return (
    <>
      <header
        className="flex shrink-0 items-center gap-2 px-3 pb-1"
        style={{ paddingTop: `calc(var(--safe-top) + ${layout.short ? 4 : 8}px)`, paddingRight: "calc(var(--safe-right) + 12px)" }}
      >
        <IconButton icon={layout.panes > 1 ? X : ArrowLeft} label={t(layout.panes > 1 ? "mobile:close" : "mobile:back")} onClick={() => useUi.getState().openThread(null)} />
        <span className={cx("min-w-0 flex-1 truncate px-1 font-medium", !layout.short && "invisible")} aria-hidden>
          {layout.short && displaySubject(detail?.thread.subject ?? "")}
        </span>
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
      </header>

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
              <Messages messages={messages} theme={theme} swipe={swipe} />
            </>
          )}
        </article>
      </div>

      {!deck && !composing && (
        <div
          role="toolbar"
          aria-label={t("mobile:more")}
          className="flex shrink-0 items-center gap-1 border-t border-line-soft bg-bg1 px-2 py-1"
          style={{ paddingBottom: "calc(var(--safe-bottom) + 4px)", paddingRight: "calc(var(--safe-right) + 8px)" }}
        >
          <div className="flex min-w-0 flex-1">
            {[actions.archive, actions.trash, actions.snooze, more].map((a) => <BarButton key={a.id} action={a} bare={layout.short} className="max-w-18" />)}
          </div>
          <TextButton primary className="ml-auto px-5!" disabled={!detail} onClick={replies[0].run}>
            <Reply size={20} strokeWidth={1.75} aria-hidden />
            {t("mobile:reply")}
          </TextButton>
        </div>
      )}
      {live && !composing && (
        <InDeck>
          <div className="grid h-full auto-rows-fr grid-cols-4 gap-2 p-3">
            <DeckButton action={replies[0]} primary />
            {[replies[1], replies[2], actions.archive, actions.snooze, actions.trash, actions.read, more].map((a) => <DeckButton key={a.id} action={a} />)}
          </div>
        </InDeck>
      )}
    </>
  );
}

function replyActions(detail: ThreadDetail | undefined, t: (k: string) => string): ThreadAction[] {
  return [
    { id: "reply", icon: Reply, label: t("mobile:reply"), run: () => answerThread(detail, "reply") },
    { id: "replyAll", icon: ReplyAll, label: t("mobile:replyAll"), run: () => answerThread(detail, "reply_all") },
    { id: "forward", icon: Forward, label: t("mobile:forward"), run: () => answerThread(detail, "forward") },
  ];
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

function Messages({ messages, theme, swipe }: { messages: MessageDetail[]; theme: string; swipe: TouchHandlers }) {
  const { t } = useTranslation();
  const firstUnread = useRef<number | null>(null);
  const [toggled, setToggled] = useState<Record<number, boolean>>({});
  const [showAll, setShowAll] = useState(false);
  const lastRead = messages.filter((m) => !m.isDraft).at(-1);
  if (firstUnread.current == null) firstUnread.current = messages.find((m) => !m.isRead && !m.isDraft)?.id ?? null;
  const firstIndex = messages.findIndex((m) => m.id === firstUnread.current);
  const open = (m: MessageDetail, i: number) => toggled[m.id] ?? (m.id === lastRead?.id || (firstIndex >= 0 && i >= firstIndex));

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
  return (
    <section className="flex items-center gap-3 border-t border-line-soft py-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-bg2 text-danger" aria-hidden><PenLine size={18} /></span>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-danger">{t("thread:draftBadge")}</p>
        <p className="truncate text-sm text-muted">{message.snippet}</p>
      </div>
      {message.sendState == null && (
        <TextButton onClick={() => void continueDraft(message.id, replyTo)}>{t("mobile:continueDraft")}</TextButton>
      )}
    </section>
  );
}

function Message({
  message: m, first, open, onToggle, theme, swipe,
}: { message: MessageDetail; first: boolean; open: boolean; onToggle?: () => void; theme: string; swipe: TouchHandlers }) {
  const { t } = useTranslation();
  const { data: accounts } = useAccounts();
  const [details, setDetails] = useState(false);
  const self = new Set((accounts ?? []).map((a) => a.email.toLowerCase()));
  const names = [...m.to, ...m.cc].map((a) => (self.has(a.email.toLowerCase()) ? null : addressName(a)));
  const to = names.length === 1 && names[0] == null ? t("mobile:toYou") : t("mobile:to", { names: names.map((n) => n ?? "me").join(", ") });
  const files = m.attachments.filter((a) => !a.isInline);
  const Head = onToggle ? "button" : "div";
  return (
    <section className={cx(!first && "border-t border-line-soft")} aria-label={addressName(m.from)}>
      <div className="flex items-start">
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
            <span className="block truncate text-sm text-muted">{open ? to : m.snippet}</span>
          </span>
        </Head>
        {open && (
          <IconButton
            icon={details ? ChevronUp : ChevronDown}
            label={t("thread:details.toggle")}
            aria-expanded={details}
            className="mt-3 -mr-2.5"
            onClick={() => setDetails(!details)}
          />
        )}
      </div>
      {open && (
        <div className="pb-6">
          {details && (
            <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 rounded-2xl bg-bg2 p-4 text-sm break-words select-text">
              {([["from", [m.from]], ["to_", m.to], ["cc", m.cc]] as const).map(([key, list]) => list.length > 0 && (
                <div key={key} className="contents">
                  <dt className="text-muted">{t(`mobile:${key}`)}</dt>
                  <dd className="min-w-0">{list.map((a) => (a.name ? `${a.name} <${a.email}>` : a.email)).join(", ")}</dd>
                </div>
              ))}
              <dt className="sr-only">{t("mobile:done")}</dt>
              <dd className="col-start-2 text-muted">{longTime(m.date)}</dd>
            </dl>
          )}
          <div className="select-text">
            {m.htmlBody ? (
              <MailFrame html={m.htmlBody} theme={theme} swipe={swipe} />
            ) : m.textBody ? (
              <PlainText text={m.textBody} />
            ) : (
              <p className="text-muted">{t(m.bodyState === "cached" ? "mobile:noBody" : "mobile:bodyLoading")}</p>
            )}
          </div>
          {files.length > 0 && (
            <div className="pt-5">
              <h2 className="pb-1 text-sm font-medium text-muted">{t("mobile:attachments", { count: files.length })}</h2>
              <ul className="grid gap-x-4 sm:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]">
                {files.map((f) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      onClick={() => void call("open_attachment", { attachmentId: f.id }).catch((err) =>
                        useUi.getState().pushToast({ kind: "error", message: errorMessage(err) }))}
                      className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-2xl px-2 text-left active:bg-bg2 over:bg-bg2"
                    >
                      <FileText size={22} strokeWidth={1.75} className="shrink-0 text-accent" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{f.filename}</span>
                      {f.size != null && <span className="shrink-0 text-sm text-muted">{formatSize(f.size)}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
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
