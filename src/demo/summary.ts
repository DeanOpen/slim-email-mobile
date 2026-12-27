import type { AiThreadSummary, MessageDetail } from "@core/ipc/types";

type Mail = Pick<MessageDetail, "from" | "textBody" | "isOutgoing" | "isDraft">;

const SENTENCE = /(?<=[.!?])\s+(?=[\p{Lu}\d"'(])/u;
const ASKS = /\b(can|could|would|will) you\b|\bplease\b|\blet me know\b|\bneeds? your\b/i;
const MATTERS = /\b(need|deadline|due|before|by|agreed|decided|confirmed|plan|attached|move|cost|total|start|ship|sign)\b/i;

const short = (text: string, max = 170) => (text.length <= max ? text : `${text.slice(0, text.lastIndexOf(" ", max)).replace(/[,;:]$/, "")}…`);

/** The sentences that say something: no greeting, no sign-off, no bare link. */
export function sentences(body: string): string[] {
  return body
    .split("\n")
    .filter((line) => !/^\s*>/.test(line))
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").replace(/\s+/g, " ").trim())
    .flatMap((line) => line.split(SENTENCE))
    .filter((s) => s.split(" ").length >= 4 && !/https?:\/\//.test(s) && !/^(hi|hey|hello|dear|bonjour|thanks|cheers|best)\b[^.!?]{0,25}[,.!]?$/i.test(s));
}

/** The demo's AI. It writes nothing of its own: it picks what the emails already say. */
export function summarizeThread(messages: Mail[]): AiThreadSummary {
  const sent = messages.filter((m) => !m.isDraft);
  const said = sent.flatMap((m, at) => sentences(m.textBody ?? "").map((text, i) => ({
    text,
    weight: (i === 0 ? 2 : 0) + (/\d/.test(text) ? 2 : 0) + (MATTERS.test(text) ? 1 : 0) + (at === sent.length - 1 ? 1 : 0),
  })));
  const best = new Set([...said].sort((a, b) => b.weight - a.weight).slice(0, 3));
  const last = sent.at(-1);
  const waiting = last && !last.isOutgoing ? last : undefined;
  const question = waiting && sentences(waiting.textBody ?? "").findLast((s) => s.endsWith("?") || ASKS.test(s));
  return {
    keyPoints: said.filter((s) => best.has(s)).map((s) => short(s.text)),
    timeline: sent.length < 2 ? [] : sent.slice(-5).flatMap((m) => {
      const [first] = sentences(m.textBody ?? "");
      return first ? [{ actor: m.isOutgoing ? "You" : (m.from.name ?? m.from.email), event: short(first, 110) }] : [];
    }),
    nextAction: question ? `${waiting.from.name ?? waiting.from.email}: "${short(question)}"` : null,
    proposedReply: question ? "Thanks for this. It works for me, and I'll get back to you with the details today." : null,
    calendarSuggestion: null,
  };
}
