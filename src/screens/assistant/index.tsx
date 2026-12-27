import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowUp, Ellipsis, Flag, History, PenLine, Pencil, Plus, Square, Trash2, Undo2 } from "lucide-react";
import { Button } from "@kit/button/button";
import i18n from "@core/i18n";
import { CopyButton } from "@kit/copy-button/copy-button";
import { Input } from "@kit/input/input";
import { TextShimmer } from "@kit/text-shimmer/text-shimmer";
import { Textarea } from "@kit/textarea/textarea";
import { ToolCallGroup } from "@kit/tool-call/tool-call";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import { onEvent } from "@core/ipc/events";
import type { AskCitation, AssistantChat, AssistantStep, AssistantTurn } from "@core/ipc/types";
import { displaySubject } from "@core/lib/subject";
import { performThreadAction } from "@core/queries/actions";
import { queryClient } from "@core/queries/client";
import { assistantChatsKey, isBusy, useAssistant } from "@core/stores/assistant";
import { useUi } from "@core/stores/ui";
import { SUPPORT_EMAIL } from "../../links";
import { InDeck } from "../../ui/deck";
import type { ScreenProps } from "../Plugged";
import { IconButton } from "../../ui/basics";
import { css as shared, LinkRow, PaneSheet, RegionContext, useScreen } from "../settings/parts";
import { Answer } from "./Answer";
import { ApprovalCard } from "./Approval";
import { cited, stepTitles, summary, toCall, undoOf } from "./steps";
import css from "./assistant.module.css";

let listening = false;
/** Once for the life of the app: an answer keeps arriving while the person
 *  reads mail or looks at another tab. */
function listen() {
  if (listening) return;
  listening = true;
  onEvent("ai:chat", (ev) => {
    useAssistant.getState().apply(ev);
    if (ev.kind === "step" && ev.step.approval?.approved && ev.step.status === "done") {
      void queryClient.invalidateQueries({ queryKey: ["threads"] });
      void queryClient.invalidateQueries({ queryKey: ["thread"] });
    }
  });
}

export function AssistantScreen({ onOpenThread, onCompose, onBack }: Pick<ScreenProps, "onOpenThread" | "onCompose"> & { onBack?: () => void }) {
  const { t } = useTranslation(["mobile", "common"]);
  const screen = useScreen();
  const { chatId, turns, citations, reasoning, loading, sendError, open } = useAssistant();
  const [history, setHistory] = useState(false);
  const { data: chats } = useQuery({ queryKey: assistantChatsKey, queryFn: () => call("assistant_list", {}) });
  useEffect(listen, []);

  const scroller = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  useLayoutEffect(() => {
    if (following.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [turns, screen.keyboard]);

  const last = turns.at(-1);
  const waiting = last?.steps.find((s) => s.status === "waiting" && s.approval);
  const title = chats?.find((c) => c.id === chatId)?.title ?? turns[0]?.question ?? t("mobile:assistant.title");
  const go = (id: string | null) => {
    following.current = true;
    setHistory(false);
    void open(id);
  };
  const ask = (text: string) => {
    following.current = true;
    void useAssistant.getState().send(text, useUi.getState().accountFilter);
  };
  const openDraft = (s: AssistantStep) => (s.threadId ? onOpenThread(s.threadId) : onCompose(s.draftId!));

  const dock = last && waiting
    ? <Decide key={waiting.id} turn={last} step={waiting} />
    : <Composer busy={isBusy(last)} followUp={turns.length > 0} onSend={ask} />;
  const chatList = <Chats chats={chats} current={chatId} onOpen={go} />;

  return (
    <RegionContext.Provider value={screen.region}>
      <div className={shared.screen}>
        {screen.split && (
          <div className={shared.fixed} style={{ width: screen.leftWidth, marginLeft: screen.leftX, marginRight: screen.gap }}>
            <section className={shared.page} aria-label={t("mobile:assistant.history")}>
              <header className={shared.head} data-short={screen.layout.short || undefined}>
                {onBack && <IconButton icon={ArrowLeft} label={t("mobile:assistant.back")} onClick={onBack} />}
                <h2 className={shared.title} data-sub={onBack ? "" : undefined}>{t("mobile:assistant.history")}</h2>
                <IconButton icon={Plus} label={t("common:assistant.newChat")} onClick={() => go(null)} />
              </header>
              <div className={shared.scroll}>
                <RegionContext.Provider value={screen.listRegion}>{chatList}</RegionContext.Provider>
              </div>
            </section>
          </div>
        )}
        <section
          aria-label={t("mobile:assistant.title")}
          className={`${css.pane} ${css.main} ${css.safe} ${shared.grow} ${screen.split ? shared.divided : ""}`}
          style={screen.keyboard ? { paddingBottom: screen.keyboard } : undefined}
        >
          <header className={shared.head} data-short={screen.layout.short || undefined}>
            {onBack && !screen.split && <IconButton icon={ArrowLeft} label={t("mobile:assistant.back")} onClick={onBack} />}
            <h1 className={shared.title} data-sub={onBack || screen.split || turns.length > 0 ? "" : undefined} style={onBack && !screen.split ? undefined : { paddingInlineStart: 8 }}>{title}</h1>
            {!screen.split && (
              <>
                <IconButton icon={History} label={t("mobile:assistant.history")} onClick={() => setHistory(true)} />
                <IconButton icon={Plus} label={t("common:assistant.newChat")} disabled={turns.length === 0} onClick={() => go(null)} />
              </>
            )}
          </header>
          <div
            ref={scroller}
            className={css.scroll}
            onScroll={(e) => {
              const el = e.currentTarget;
              following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
            }}
          >
            {turns.length === 0 && !loading ? <Intro onAsk={ask} /> : (
              <div className={css.thread}>
                {turns.map((turn, i) => (
                  <Turn
                    key={i}
                    turn={turn}
                    citations={citations}
                    thought={reasoning[turn.id]}
                    onOpenThread={onOpenThread}
                    onOpenDraft={openDraft}
                    onRetry={i === turns.length - 1 ? () => ask(turn.question) : undefined}
                  />
                ))}
              </div>
            )}
          </div>
          {sendError && <p role="alert" className={`${shared.error} ${css.dock}`}>{sendError}</p>}
          {screen.deck
            ? <InDeck><div className={shared.screen}><div className={`${css.dock} ${shared.grow}`} data-deck=""><div className={css.dockIn}>{dock}</div></div></div></InDeck>
            : <div className={css.dock}><div className={css.dockIn}>{dock}</div></div>}
          <p className="sr-only" role="status">{last ? t(`common:assistant.status.${last.status}`) : ""}</p>
        </section>
        {history && !screen.split && (
          <PaneSheet title={t("mobile:assistant.history")} onClose={() => setHistory(false)}>{chatList}</PaneSheet>
        )}
      </div>
    </RegionContext.Provider>
  );
}

function Intro({ onAsk }: { onAsk: (text: string) => void }) {
  const { t } = useTranslation(["mobile", "common"]);
  const ideas = [t("common:assistant.suggestions.s1"), t("common:assistant.suggestions.s3"), t("mobile:assistant.suggest.reply"), t("mobile:assistant.suggest.archive")];
  return (
    <div className={css.intro}>
      <div>
        <h2>{t("common:assistant.introTitle")}</h2>
        <p>{t("common:assistant.intro")}</p>
      </div>
      <div className={shared.group}>{ideas.map((x) => <LinkRow key={x} label={x} onClick={() => onAsk(x)} />)}</div>
    </div>
  );
}

function Turn({
  turn, citations, thought, onOpenThread, onOpenDraft, onRetry,
}: {
  turn: AssistantTurn;
  citations: AskCitation[];
  thought?: string;
  onOpenThread: (id: number) => void;
  onOpenDraft: (s: AssistantStep) => void;
  onRetry?: () => void;
}) {
  const { t } = useTranslation(["mobile", "common"]);
  const busy = isBusy(turn);
  const steps = turn.steps.filter((s) => s.status !== "waiting");
  const running = steps.find((s) => s.status === "running");
  const sources = busy ? [] : cited(turn.answer).flatMap((n) => (citations[n - 1]?.threadId ? [{ n, c: citations[n - 1] }] : []));
  const drafts = turn.steps.filter((s) => s.status === "done" && s.draftId != null && s.tool !== "send_draft");
  return (
    <article className={css.turn} aria-busy={busy || undefined}>
      <p className={css.question}>{turn.question}</p>
      {steps.length > 0 && (
        <ToolCallGroup
          className={css.steps}
          calls={steps.map((s) => toCall(s, t))}
          active={turn.status === "working"}
          heading={running ? stepTitles(running, t).running : summary({ ...turn, steps }, t)}
        />
      )}
      {turn.status === "working" && steps.length === 0 && !turn.answer && (
        <TextShimmer>{thought?.trim().split("\n").at(-1) || t("common:assistant.thinking")}</TextShimmer>
      )}
      {turn.steps.filter((s) => s.status === "waiting" && s.approval).map((s) => <ApprovalCard key={s.id} step={s} />)}
      {turn.answer && <Answer text={turn.answer} sources={citations.length} />}
      {turn.status === "error" && <p role="alert" className={shared.error}>{turn.error || t("common:assistant.failed")}</p>}
      {turn.status === "stopped" && <p className={shared.hint}>{t("common:assistant.status.stopped")}</p>}
      {sources.length > 0 && (
        <section aria-label={t("common:assistant.sources")} className={shared.group}>
          {sources.map(({ n, c }) => (
            <LinkRow key={n} icon={<span className={css.cite}>{n}</span>} label={displaySubject(c.subject)} hint={c.from} onClick={() => onOpenThread(c.threadId)} />
          ))}
        </section>
      )}
      {!busy && (
        <div className={css.actions}>
          {drafts.map((s) => (
            <Button key={s.id} data-solid="" variant="secondary" onClick={() => onOpenDraft(s)}>
              <PenLine size={18} strokeWidth={1.75} aria-hidden />
              {t("common:assistant.openDraft")}
            </Button>
          ))}
          {turn.steps.map((s) => <PutBack key={s.id} step={s} />)}
          {turn.answer && <CopyButton value={turn.answer} variant="plain" label={t("common:assistant.copy")} />}
          {turn.answer && SUPPORT_EMAIL && <IconButton icon={Flag} label={t("mobile:assistant.report")} onClick={() => report(turn)} />}
          {onRetry && turn.status !== "done" && <Button variant="ghost" onClick={onRetry}>{t("common:assistant.retry")}</Button>}
        </div>
      )}
    </article>
  );
}

/** Opens an email with the answer in it. The person reads it, changes it and sends it, or doesn't. */
function report(turn: AssistantTurn) {
  const t = i18n.getFixedT(null, "mobile");
  useUi.getState().openComposer({
    mode: "new",
    initial: { to: [{ name: null, email: SUPPORT_EMAIL }], cc: [], subject: t("assistant.reportSubject"), body: t("assistant.reportBody", { question: turn.question, answer: turn.answer }) },
  });
}

/** Undo for mail an approved step archived, deleted, snoozed or marked spam. */
function PutBack({ step }: { step: AssistantStep }) {
  const { t } = useTranslation("mobile");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const undo = undoOf(step);
  if (!undo) return null;
  return (
    <Button
      data-solid=""
      variant="secondary"
      loading={state === "busy"}
      disabled={state === "done"}
      onClick={async () => {
        setState("busy");
        const ok = await performThreadAction(undo.kind, undo.ids);
        void queryClient.invalidateQueries({ queryKey: ["threads"] });
        setState(ok ? "done" : "idle");
      }}
    >
      <Undo2 size={18} strokeWidth={1.75} aria-hidden />
      {t(state === "done" ? "assistant.restored" : "undo")}
    </Button>
  );
}

/** Takes the composer's place while the assistant waits for an answer. */
function Decide({ turn, step }: { turn: AssistantTurn; step: AssistantStep }) {
  const { t } = useTranslation(["mobile", "common"]);
  const [noting, setNoting] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const decide = async (approve: boolean) => {
    setNoting(false);
    setBusy(true);
    try {
      await useAssistant.getState().decide(turn.id, step.id, approve, approve ? undefined : note);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <>
      <p className={css.decideNote}>{t("mobile:assistant.waiting")}</p>
      {error && <p role="alert" className={shared.error}>{error}</p>}
      <div className={css.decide}>
        <Button variant="secondary" size="lg" disabled={busy} onClick={() => setNoting(true)}>{t("common:assistant.approval.reject")}</Button>
        <Button size="lg" loading={busy} onClick={() => void decide(true)}>
          {t(step.approval!.preview.kind === "send" ? "common:assistant.approval.approveSend" : "common:assistant.approval.approve")}
        </Button>
      </div>
      {noting && (
        <PaneSheet title={t("common:assistant.approval.sendBack")} onClose={() => setNoting(false)}>
          <Textarea label={t("mobile:assistant.noteLabel")} description={t("mobile:assistant.noteHint")} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          <Button size="lg" onClick={() => void decide(false)}>{t("common:assistant.approval.sendBack")}</Button>
        </PaneSheet>
      )}
    </>
  );
}

function Composer({ busy, followUp, onSend }: { busy: boolean; followUp: boolean; onSend: (text: string) => void }) {
  const { t } = useTranslation(["common", "mobile"]);
  const [text, setText] = useState("");
  const send = () => {
    if (!text.trim() || busy) return;
    onSend(text);
    setText("");
  };
  return (
    <>
      <form
        className={css.composer}
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          rows={1}
          value={text}
          enterKeyHint="enter"
          aria-label={t("assistant.placeholder")}
          placeholder={t(followUp ? "common:assistant.placeholderFollowUp" : "mobile:assistant.ask")}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // On a touch keyboard Enter is a new line. With a mouse and
            // keyboard it sends, and Shift+Enter is the new line.
            const desk = document.documentElement.dataset.pointer === "mouse";
            if (e.key === "Enter" && !e.nativeEvent.isComposing && !e.shiftKey && (desk || e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              send();
            }
          }}
        />
        {busy ? (
          <Button type="button" variant="secondary" aria-label={t("assistant.stop")} onClick={() => void useAssistant.getState().stop()}>
            <Square size={14} strokeWidth={1.75} fill="currentColor" aria-hidden />
          </Button>
        ) : (
          <Button type="submit" aria-label={t("assistant.send")} disabled={!text.trim()}>
            <ArrowUp size={20} strokeWidth={1.75} aria-hidden />
          </Button>
        )}
      </form>
      <p className={css.small}>{t("assistant.disclaimer")}</p>
    </>
  );
}

/** Chats deleted from the list whose Undo is still showing. */
const leaving = new Set<string>();

function deleteChat(chat: AssistantChat, onGone: () => void) {
  const ui = useUi.getState();
  const refresh = () => queryClient.invalidateQueries({ queryKey: assistantChatsKey });
  leaving.add(chat.id);
  onGone();
  void refresh();
  const timer = setTimeout(() => {
    ui.dismissToast(toast);
    void call("assistant_delete", { chatId: chat.id })
      .catch((err) => ui.pushToast({ kind: "error", message: errorMessage(err) }))
      .finally(() => {
        leaving.delete(chat.id);
        void refresh();
      });
  }, 6000);
  const toast = ui.pushToast({
    kind: "info",
    message: i18n.t("mobile:assistant.deleted"),
    actionLabel: i18n.t("mobile:undo"),
    onAction: () => {
      clearTimeout(timer);
      leaving.delete(chat.id);
      void refresh();
    },
    durationMs: 6000,
  });
}

function Chats({ chats, current, onOpen }: { chats?: AssistantChat[]; current: string | null; onOpen: (id: string | null) => void }) {
  const { t } = useTranslation(["mobile", "common"]);
  const [menu, setMenu] = useState<AssistantChat | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [, redraw] = useState(0);
  const close = () => {
    setMenu(null);
    setName(null);
  };
  const shown = chats?.filter((c) => !leaving.has(c.id)) ?? [];
  const day = (at: number) => new Date(at).toLocaleDateString(i18n.language, { month: "short", day: "numeric" });
  if (shown.length === 0) return <p className={css.empty}>{t("common:assistant.noChats")}</p>;
  return (
    <>
      <div className={shared.group}>
        {shown.map((c) => (
          <div key={c.id} className={css.chat} data-active={c.id === current || undefined}>
            <LinkRow label={c.title} hint={day(c.updatedAt)} active={c.id === current} onClick={() => onOpen(c.id)} />
            <IconButton icon={Ellipsis} label={t("mobile:assistant.options", { title: c.title })} onClick={() => setMenu(c)} />
          </div>
        ))}
      </div>
      {menu && (
        <PaneSheet key={name == null ? "menu" : "name"} title={name == null ? menu.title : t("mobile:assistant.renameTitle")} onClose={close}>
          {name == null ? (
            <div className={shared.group}>
              <LinkRow icon={<Pencil size={20} strokeWidth={1.75} />} label={t("mobile:assistant.rename")} onClick={() => setName(menu.title)} />
              <LinkRow
                tone="danger"
                icon={<Trash2 size={20} strokeWidth={1.75} />}
                label={t("mobile:assistant.delete")}
                onClick={() => {
                  close();
                  deleteChat(menu, () => (menu.id === current ? onOpen(null) : redraw((n) => n + 1)));
                }}
              />
            </div>
          ) : (
            <form
              className={shared.inline}
              onSubmit={async (e) => {
                e.preventDefault();
                const title = name.trim();
                close();
                if (title) await call("assistant_rename", { chatId: menu.id, title });
                void queryClient.invalidateQueries({ queryKey: assistantChatsKey });
              }}
            >
              <Input label={t("mobile:assistant.name")} value={name} onChange={(e) => setName(e.target.value)} />
              <Button type="submit">{t("mobile:assistant.save")}</Button>
            </form>
          )}
        </PaneSheet>
      )}
    </>
  );
}
