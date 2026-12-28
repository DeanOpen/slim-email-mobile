import { useRef, useState } from "react";
import i18n from "@core/i18n";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import { subscribeEvent } from "@core/ipc/events";
import type { AiDraftAction, MessageDetail, ReplyTone } from "@core/ipc/types";
import { proofread as correct } from "@core/lib/proofread";
import { decodeEntities, htmlToText, isHtmlEmpty, textToHtml } from "@core/lib/richtext";
import { replaceSignature, stripSignature } from "@core/lib/signatures";
import { useUi } from "@core/stores/ui";
import type { Body } from "./body";
import { withoutSignoff } from "./signoff";

export interface Ask { instruction: string; tone?: ReplyTone }

/** Writing with AI: the draft streams into the body, and what was there before is one tap away. */
export function useWriter({ body, replyTo, signature, sender }: {
  body: Body;
  replyTo: MessageDetail | undefined;
  signature: string;
  sender: string | null;
}) {
  const [busy, setBusy] = useState<"draft" | "proofread" | null>(null);
  const [previous, setPrevious] = useState<string | null>(null);
  const [last, setLast] = useState<{ ask: Ask; base: string } | null>(null);
  const [offers, setOffers] = useState<AiDraftAction[]>([]);
  const [voice, setVoice] = useState<boolean | null>(null);
  const gone = useRef(false);
  const say = (kind: "info" | "error", message: string) => void useUi.getState().pushToast({ kind, message });

  const run = async (ask: Ask, voiced: boolean, base = body.html()) => {
    if (busy || !ask.instruction.trim()) return;
    setBusy("draft");
    setOffers([]);
    const requestId = crypto.randomUUID();
    const threadId = replyTo?.threadId ?? null;
    let words = "";
    let frame = 0;
    const show = (text: string) => !gone.current && body.set(replaceSignature(textToHtml(text), signature));
    const stop = await subscribeEvent("ai:draft:token", (e) => {
      if (e.requestId !== requestId) return;
      words += e.delta;
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        show(words.trimStart());
      });
    });
    try {
      const text = await call("ai_draft", {
        threadId,
        replyToMessageId: replyTo?.id ?? null,
        instruction: ask.instruction.trim(),
        currentDraft: htmlToText(stripSignature(base)).trim() || null,
        senderName: sender,
        voice: voiced,
        hasSignature: signature !== "",
        tone: ask.tone,
        requestId,
      });
      cancelAnimationFrame(frame);
      if (!text.trim()) throw new Error(i18n.t("compose:replyDraft.empty"));
      const final = signature ? withoutSignoff(text) : text;
      show(final);
      setPrevious((p) => p ?? base);
      setLast({ ask, base });
      // Something in it that belongs in the calendar; nice to have, never an error.
      call("ai_draft_actions", { threadId, draft: final }).then((found) => !gone.current && setOffers(found), () => {});
      return true;
    } catch (err) {
      cancelAnimationFrame(frame);
      if (words && !gone.current) body.set(base);
      say("error", errorMessage(err));
    } finally {
      stop();
      setBusy(null);
    }
  };

  const proofread = async () => {
    const base = body.html();
    if (busy || isHtmlEmpty(base)) return;
    setBusy("proofread");
    try {
      const fixed = await correct(base);
      if (gone.current) return;
      if (!fixed || fixed === base) return say("info", i18n.t("compose:proofreadClean"));
      setPrevious((p) => p ?? base);
      setLast(null);
      // A model that dropped the markup answers in plain words.
      body.set(/<[a-z][^>]*>/i.test(fixed) ? fixed : textToHtml(decodeEntities(fixed)));
    } catch (err) {
      say("error", errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const settle = () => {
    setPrevious(null);
    setLast(null);
  };
  return {
    busy, run, proofread, offers, voice, setVoice,
    /** Shown until it is kept or undone. */
    result: previous != null,
    retry: last && ((voiced: boolean) => void run(last.ask, voiced, last.base)),
    keep: settle,
    restore: () => {
      if (previous != null) body.set(previous);
      setOffers([]);
      settle();
    },
    dropOffer: (offer: AiDraftAction) => setOffers((all) => all.filter((x) => x !== offer)),
    leave: () => {
      gone.current = true;
    },
    enter: () => {
      gone.current = false;
    },
  };
}
