import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Bold, CalendarPlus, Check, Italic, Link, List, ListOrdered, RemoveFormatting, RotateCcw, Sparkles, Strikethrough, TextQuote, Underline, Undo2, X, type LucideIcon } from "lucide-react";
import type { AiDraftAction } from "@core/ipc/types";
import { Button } from "@kit/button/button";
import { TextShimmer } from "@kit/text-shimmer/text-shimmer";
import { Avatar, IconButton, TextButton } from "../../ui/basics";
import { addressName } from "@core/lib/format";
import type { Body } from "./body";
import type { Ask, useWriter } from "./writer";

/** Rows above the tools. A tap on them must not close the on-screen keyboard. */
export const Bar = ({ label, children }: { label: string; children: ReactNode }) => (
  <div
    role="toolbar"
    aria-label={label}
    className="scroll flex shrink-0 items-center gap-1 overflow-x-auto border-t border-line-soft px-3 py-1.5"
    onPointerDown={(e) => !(e.target as Element).closest("input, textarea") && e.preventDefault()}
  >
    {children}
  </div>
);

const Chip = (props: Parameters<typeof Button>[0]) => <Button variant="secondary" {...props} className="h-9! shrink-0 rounded-full! px-3! text-sm!" />;

const STYLES: [LucideIcon, string, string, string?][] = [
  [Bold, "compose:fmt.bold", "bold"], [Italic, "compose:fmt.italic", "italic"], [Underline, "compose:fmt.underline", "underline"],
  [Strikethrough, "compose:fmt.strike", "strikeThrough"], [List, "compose:fmt.bullets", "insertUnorderedList"],
  [ListOrdered, "mobile:numbers", "insertOrderedList"], [TextQuote, "compose:fmt.quote", "formatBlock", "blockquote"],
];

/** People type addresses without the start; anything but web and mail is refused. */
const asLink = (raw: string) => {
  const text = raw.trim();
  if (/^(https?:\/\/|mailto:)/i.test(text)) return text;
  return /^[\w-]+(\.[\w-]+)+/.test(text) ? `https://${text}` : null;
};

export function FormatBar({ body }: { body: Body }) {
  const { t } = useTranslation();
  const [link, setLink] = useState<string | null>(null);
  if (link != null) {
    const url = asLink(link);
    const apply = () => {
      if (!url) return;
      setLink(null);
      if (body.selected()) body.format("createLink", url);
      else body.insertHtml(`<a href="${url.replace(/"/g, "%22")}">${url.replace(/[<>&]/g, "")}</a>&nbsp;`);
    };
    return (
      <Bar label={t("compose:fmt.link")}>
        <input
          autoFocus
          type="url"
          inputMode="url"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" && e.key !== "Escape") return;
            e.preventDefault();
            e.stopPropagation();
            if (e.key === "Enter") apply();
            else setLink(null);
          }}
          aria-label={t("compose:fmt.link")}
          placeholder={t("compose:fmt.linkPlaceholder")}
          className="h-10 min-w-0 flex-1 rounded-xl bg-bg2 px-3 outline-none"
        />
        <TextButton disabled={!url} onClick={apply}>{t("compose:fmt.linkApply")}</TextButton>
        <IconButton icon={X} label={t("mobile:cancel")} onClick={() => setLink(null)} />
      </Bar>
    );
  }
  return (
    <Bar label={t("mobile:formatting")}>
      {STYLES.map(([icon, label, command, value]) => <IconButton key={command} icon={icon} label={t(label)} onClick={() => body.format(command, value)} />)}
      <IconButton icon={Link} label={t("compose:fmt.link")} onClick={() => setLink("")} />
      <IconButton icon={RemoveFormatting} label={t("compose:fmt.clear")} onClick={() => { body.format("removeFormat"); body.format("unlink"); }} />
    </Bar>
  );
}

export function Mentions({ mention }: { mention: NonNullable<Body["mention"]> }) {
  const { t } = useTranslation("mobile");
  return (
    <Bar label={t("mentions")}>
      {mention.people.map((p) => (
        <Chip key={p.email} onClick={() => mention.pick(p)}><Avatar person={p} size={22} />{addressName(p)}</Chip>
      ))}
    </Bar>
  );
}

export function QuickReplies({ list, onPick }: { list: string[]; onPick: (text: string) => void }) {
  const { t } = useTranslation("compose");
  return (
    <Bar label={t("replyDraft.suggestions")}>
      {list.map((x) => <Chip key={x} onClick={() => onPick(x)}>{x}</Chip>)}
    </Bar>
  );
}

type Writer = ReturnType<typeof useWriter>;

/* The model gets its instructions in English, like the rest of its prompts. */
const EDITS: [string, string][] = [
  ["compose:ai.improve", "Improve the writing: clarity, flow and grammar, keeping the meaning."],
  ["compose:ai.shorten", "Make it shorter and more concise, keeping the meaning and tone."],
  ["compose:ai.lengthen", "Make it a little longer with more helpful detail, keeping the tone."],
  ["compose:replyDraft.tone_friendly", "Rewrite it in a friendly, warm tone, keeping the meaning."],
  ["compose:replyDraft.tone_formal", "Rewrite it in a formal, professional tone, keeping the meaning."],
];

export function WriteBar({ writer, empty, reply, voiced, onClose }: { writer: Writer; empty: boolean; reply: boolean; voiced: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const run = (ask: Ask) => void writer.run(ask, voiced).then((done) => {
    if (!done) return;
    setText("");
    onClose();
  });
  const label = t(empty ? "compose:ai.write" : "compose:ai.edit");
  return (
    <section aria-label={label} className="shrink-0 border-t border-line-soft">
      <div className="flex items-end gap-2 px-3 pt-2">
        <textarea
          autoFocus
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              onClose();
            } else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.stopPropagation();
              run({ instruction: text });
            }
          }}
          aria-label={label}
          placeholder={t("compose:aiPlaceholder")}
          className="scroll max-h-28 min-h-11 min-w-0 flex-1 resize-none rounded-xl bg-bg2 px-3 py-2.5 leading-6 outline-none [field-sizing:content]"
        />
        <TextButton disabled={!text.trim() || !!writer.busy} onClick={() => run({ instruction: text })}>
          <Sparkles size={18} strokeWidth={1.75} aria-hidden />
          {t("compose:ai.generate")}
        </TextButton>
        <IconButton icon={X} label={t("mobile:close")} onClick={onClose} />
      </div>
      <div className="scroll flex items-center gap-1.5 overflow-x-auto px-3 py-2">
        {empty && reply && <Chip disabled={!!writer.busy} onClick={() => run({ instruction: "Write a reply to this email." })}>{t("compose:replyDraft.draft")}</Chip>}
        {empty && reply && (["friendly", "concise", "formal"] as const).map((tone) => (
          <Chip key={tone} disabled={!!writer.busy} onClick={() => run({ instruction: "Write a reply to this email.", tone })}>{t(`compose:replyDraft.tone_${tone}`)}</Chip>
        ))}
        {!empty && <Chip disabled={!!writer.busy} onClick={() => void writer.proofread().then(onClose)}>{t("compose:proofread")}</Chip>}
        {!empty && EDITS.map(([name, instruction]) => <Chip key={name} disabled={!!writer.busy} onClick={() => run({ instruction })}>{t(name)}</Chip>)}
        <Button
          variant="secondary"
          aria-pressed={voiced}
          title={t("compose:ai.voiceTip")}
          className={`h-9! shrink-0 rounded-full! px-3! text-sm! ${voiced ? "bg-chosen! text-accent!" : ""}`}
          onClick={() => writer.setVoice(!voiced)}
        >
          {voiced && <Check size={16} strokeWidth={1.75} aria-hidden />}
          {t("compose:aiVoice")}
        </Button>
      </div>
    </section>
  );
}

/** What the model just did, and the way back. */
export function ResultBar({ writer, voiced, onEvent }: { writer: Writer; voiced: boolean; onEvent: (offer: AiDraftAction) => void }) {
  const { t } = useTranslation("compose");
  if (writer.busy) {
    return <Bar label={t("replyDraft.cardTitle")}><span role="status" className="px-1 py-2"><TextShimmer>{t(writer.busy === "draft" ? "drafting" : "replyDraft.reading")}</TextShimmer></span></Bar>;
  }
  if (!writer.result && writer.offers.length === 0) return null;
  return (
    <Bar label={t("replyDraft.cardTitle")}>
      {writer.result && (
        <>
          <Chip onClick={writer.keep}><Check size={16} strokeWidth={1.75} aria-hidden />{t("ai.accept")}</Chip>
          {writer.retry && <Chip onClick={() => writer.retry!(voiced)}><RotateCcw size={16} strokeWidth={1.75} aria-hidden />{t("ai.retry")}</Chip>}
          <Chip onClick={writer.restore}><Undo2 size={16} strokeWidth={1.75} aria-hidden />{t("restorePrevious")}</Chip>
        </>
      )}
      {writer.offers.map((offer, i) => (
        <Chip key={i} title={offer.title} onClick={() => { writer.dropOffer(offer); onEvent(offer); }}><CalendarPlus size={16} strokeWidth={1.75} aria-hidden />{t("ai.addToCalendar")}</Chip>
      ))}
    </Bar>
  );
}
