import { useTranslation } from "react-i18next";
import { CalendarPlus, Reply, Sparkles, X } from "lucide-react";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import { subscribeEvent } from "@core/ipc/events";
import type { AiCalendarSuggestion, MessageDetail } from "@core/ipc/types";
import { calendarPrefill } from "@core/lib/calendarSuggestion";
import { parsePartialAiSummary } from "@core/lib/summaryStream";
import { useUi } from "@core/stores/ui";
import { TextShimmer } from "@kit/text-shimmer/text-shimmer";
import { answer, newEvent } from "../../state/actions";
import { IconButton, TextButton } from "../../ui/basics";

const put = (id: number, entry: { pending: boolean; summary?: NonNullable<ReturnType<typeof useUi.getState>["aiSummaries"][number]["summary"]> } | null) => {
  const { [id]: _old, ...rest } = useUi.getState().aiSummaries;
  useUi.getState().set({ aiSummaries: entry ? { ...rest, [id]: entry } : rest });
};
const entryOf = (id: number) => useUi.getState().aiSummaries[id];

/** The summary appears at once and fills in as it is written; closing it stops that for good. */
export async function summarize(threadId: number) {
  if (entryOf(threadId)?.pending) return;
  put(threadId, { pending: true });
  let raw = "";
  let stop = () => {};
  try {
    stop = await subscribeEvent("ai:summary:token", (e) => {
      if (e.threadId !== threadId || !entryOf(threadId)?.pending) return;
      raw += e.delta;
      const summary = parsePartialAiSummary(raw);
      if (summary) put(threadId, { pending: true, summary });
    });
    const summary = await call("ai_summarize", { threadId });
    if (entryOf(threadId)) put(threadId, { pending: false, summary });
  } catch (err) {
    const visible = !!entryOf(threadId);
    put(threadId, null);
    if (visible) useUi.getState().pushToast({ kind: "error", message: errorMessage(err) });
  } finally {
    stop();
  }
}

export function addToCalendar(suggestion: AiCalendarSuggestion, accountId?: number) {
  const prefill = calendarPrefill(suggestion);
  if (prefill) newEvent({ ...prefill, accountId });
}

export function Summary({ threadId, last }: { threadId: number; last: MessageDetail | undefined }) {
  const { t } = useTranslation("thread");
  const entry = useUi((s) => s.aiSummaries[threadId]);
  if (!entry) return null;
  const { summary, pending } = entry;
  const empty = !!summary && !summary.timeline.length && !summary.keyPoints.length && !summary.nextAction;
  const event = !pending && summary?.calendarSuggestion && calendarPrefill(summary.calendarSuggestion) ? summary.calendarSuggestion : null;
  return (
    <section aria-label={t("aiSummary.title")} aria-busy={pending} data-find-skip className="mb-3 rounded-2xl bg-bg2 p-4 pt-2">
      <div className="flex items-center gap-2">
        <Sparkles size={18} strokeWidth={1.75} className="text-accent" aria-hidden />
        <h2 className="flex-1 font-medium">{pending ? <TextShimmer>{t("aiSummary.pending")}</TextShimmer> : t("aiSummary.title")}</h2>
        <IconButton icon={X} label={t("aiSummary.dismiss")} className="-mr-2" onClick={() => put(threadId, null)} />
      </div>
      {empty && !pending && <p className="text-muted">{t("aiSummary.empty")}</p>}
      <div className="flex flex-col gap-3 select-text">
        {!!summary?.keyPoints.length && (
          <ul className="list-disc space-y-1 pl-5">{summary.keyPoints.map((x, i) => <li key={i}>{x}</li>)}</ul>
        )}
        {!!summary?.timeline.length && (
          <div>
            <h3 className="text-sm font-medium text-muted">{t("aiSummary.timeline")}</h3>
            <ul className="space-y-1 pt-1">{summary.timeline.map((x, i) => <li key={i}><span className="font-medium">{x.actor}</span> {x.event}</li>)}</ul>
          </div>
        )}
        {summary?.nextAction && (
          <div>
            <h3 className="text-sm font-medium text-muted">{t("aiSummary.nextAction")}</h3>
            <p className="pt-1">{summary.nextAction}</p>
          </div>
        )}
        {event && (
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-40 flex-1"><span className="block text-sm font-medium text-muted">{t("aiSummary.calendarSuggestion")}</span>{event.title}</p>
            <TextButton onClick={() => addToCalendar(event, last?.accountId)}><CalendarPlus size={18} strokeWidth={1.75} aria-hidden />{t("aiSummary.createEvent")}</TextButton>
          </div>
        )}
        {!pending && summary?.proposedReply && last && (
          <div className="flex flex-col items-start gap-2">
            <h3 className="text-sm font-medium text-muted">{t("aiSummary.proposedReply")}</h3>
            <p className="whitespace-pre-line">{summary.proposedReply}</p>
            <TextButton onClick={() => answer(last, "reply_all", { prefillBody: summary.proposedReply! })}><Reply size={18} strokeWidth={1.75} aria-hidden />{t("aiSummary.useReply")}</TextButton>
          </div>
        )}
      </div>
    </section>
  );
}
