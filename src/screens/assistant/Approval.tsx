import { useTranslation } from "react-i18next";
import { Archive, CalendarDays, PenLine, Send } from "lucide-react";
import i18n from "@core/i18n";
import type { ApprovalPreview, AssistantStep } from "@core/ipc/types";
import { displaySubject } from "@core/lib/subject";
import { stepTitles } from "./steps";
import css from "./assistant.module.css";

function when(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(i18n.language, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

const ICONS: Record<ApprovalPreview["kind"], typeof Send> = { draft: PenLine, send: Send, threads: Archive, event: CalendarDays, rsvp: CalendarDays };

/** What will happen, laid out like the thing it makes. The buttons sit at the
 *  bottom of the screen, where the thumb is. */
export function ApprovalCard({ step }: { step: AssistantStep }) {
  const { t } = useTranslation();
  const p = step.approval!.preview;
  const Icon = ICONS[p.kind];
  const a = (key: string, vars?: object) => t(`common:assistant.approval.${key}`, { ...vars });
  const rows: [string, string | null | undefined][] =
    p.kind === "draft" || p.kind === "send"
      ? [[a("to"), p.to.join(", ")], [a("cc"), p.cc.join(", ")], [a("subject"), p.subject || a("noSubject")]]
      : p.kind === "event"
        ? [[a("title"), p.title], [a("when"), `${when(p.start)} to ${when(p.end)}`], [a("where"), p.location], [a("invites"), p.attendees.join(", ")]]
        : p.kind === "rsvp"
          ? [[a("title"), p.title], [a("response"), t(`common:assistant.rsvp.${p.response}`, { defaultValue: p.response })]]
          : [];
  const shown = rows.filter(([, v]) => v);
  const note =
    p.kind === "draft" ? t("mobile:assistant.draftNote")
    : p.kind === "send" ? a("sendNote", { seconds: p.undoSeconds })
    : p.kind === "event" && p.attendees.length > 0 ? a("inviteNote")
    : null;
  const title = p.kind === "threads"
    ? t(`common:assistant.threadAction.${p.action}`, { target: p.target ?? "", until: p.until ? when(p.until) : "", defaultValue: p.action.replace(/_/g, " ") })
    : stepTitles(step, t).running;
  return (
    <section className={css.card} aria-label={title}>
      <header className={css.cardHead}>
        <Icon size={20} strokeWidth={1.75} aria-hidden />
        <h3>{title}</h3>
      </header>
      {shown.length > 0 && (
        <dl className={css.fields}>
          {shown.map(([label, value]) => [<dt key={label}>{label}</dt>, <dd key={`${label}-value`}>{value}</dd>])}
        </dl>
      )}
      {(p.kind === "draft" || p.kind === "send") && <pre className={css.mail}>{p.body}</pre>}
      {p.kind === "threads" && (
        <ul className={css.threads}>
          {p.threads.map((th, i) => (
            <li key={i}>
              <span>{displaySubject(th.subject) || a("noSubject")}</span>
              <span>{th.from}</span>
            </li>
          ))}
        </ul>
      )}
      {note && <p className={css.cardFoot}>{note}</p>}
    </section>
  );
}
