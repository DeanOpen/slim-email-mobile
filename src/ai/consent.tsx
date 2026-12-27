import { useTranslation } from "react-i18next";
import { FileText, Send, ShieldCheck, type LucideIcon } from "lucide-react";
import { create } from "zustand";
import { Button } from "@kit/button/button";
import i18n from "@core/i18n";
import type { AiStatus, Settings } from "@core/ipc/types";
import { useUi } from "@core/stores/ui";
import { DEMO } from "../demo/mode";
import { closeSheet, openPanel, useMobile } from "../state/mobile";
import css from "./consent.module.css";
import { outsideHost, providerName } from "./providers";

/**
 * Who the person allowed to get text from their emails, on this device: host to
 * the moment they agreed. Kept here and not in the shared settings, so a
 * settings file from another device never agrees for them.
 */
const KEY = "slimemail.aiConsent";
type Agreed = Record<string, number>;

function saved(): Agreed {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Agreed;
  } catch {
    return {};
  }
}
export const useConsent = create<{ agreed: Agreed }>(() => ({ agreed: saved() }));

function keep(agreed: Agreed) {
  useConsent.setState({ agreed });
  try {
    localStorage.setItem(KEY, JSON.stringify(agreed));
  } catch {
    /* it asks again next time */
  }
}
const agree = (host: string) => keep({ ...useConsent.getState().agreed, [host]: Date.now() });
export function withdraw(host: string) {
  const { [host]: _gone, ...rest } = useConsent.getState().agreed;
  keep(rest);
}

const DECISIONS = { openrouter: "https://openrouter.ai", openai: "https://api.openai.com" } as const;

/** Everyone outside this device that these settings would send mail to. */
export function recipients(s: Settings): string[] {
  const urls = [s.aiBaseUrl];
  if (s.decisionProvider !== "off") {
    for (const d of [{ provider: s.decisionProvider, baseUrl: s.decisionBaseUrl }, ...(s.decisionBackups ?? [])]) {
      urls.push(d.provider === "custom" ? d.baseUrl : DECISIONS[d.provider]);
    }
  }
  return [...new Set(urls.map(outsideHost).filter((h) => h != null))];
}

/** Of those, the ones that could really be asked now: they have a key. */
export function active(s: Settings, status: AiStatus): string[] {
  const chat = outsideHost(s.aiBaseUrl);
  return recipients(s).filter((h) => (h === chat ? status.configured : status.decisionConfigured));
}

/** The demo's AI is part of the app: nothing leaves, so there is nothing to agree to. */
export const missing = (hosts: string[]) => (DEMO ? [] : hosts.filter((h) => !useConsent.getState().agreed[h]));

const PANEL = "aiConsent";
let asking: Promise<unknown> = Promise.resolve();

/** Asks for each one not agreed to yet, one sheet after the other. Closing the sheet means not now. */
export function askConsent(hosts: string[]): Promise<boolean> {
  const next = asking.then(async () => {
    for (const host of missing(hosts)) if (!(await askOne(host))) return false;
    return true;
  });
  asking = next.catch(() => {});
  return next;
}

function askOne(host: string): Promise<boolean> {
  return new Promise((done) => {
    let settled = false;
    const settle = (yes: boolean) => {
      if (settled) return;
      settled = true;
      stop();
      if (yes) agree(host);
      closeSheet();
      done(yes);
    };
    const ui = useUi.getState();
    const from = ui.composer ? "composer" : ui.openThreadId != null ? "reader" : "list";
    openPanel(PANEL, i18n.t("mobile:aiConsent.title", { name: providerName(host) }), <Consent host={host} onAnswer={settle} />, from);
    const stop = useMobile.subscribe(({ sheet }) => {
      if (sheet?.kind === "panel" && sheet.id === PANEL) return;
      settled = true;
      stop();
      done(false);
    });
  });
}

const POINTS: [LucideIcon, "what" | "why" | "how"][] = [[FileText, "what"], [Send, "why"], [ShieldCheck, "how"]];

function Consent({ host, onAnswer }: { host: string; onAnswer: (yes: boolean) => void }) {
  const { t } = useTranslation("mobile");
  const name = providerName(host);
  return (
    <div className={css.consent}>
      <ul>
        {POINTS.map(([Icon, key]) => (
          <li key={key}><Icon size={20} strokeWidth={1.75} aria-hidden /><span>{t(`aiConsent.${key}`, { name })}</span></li>
        ))}
      </ul>
      {name !== host && <p>{t("aiConsent.address", { host })}</p>}
      <div className={css.answers}>
        <Button size="lg" onClick={() => onAnswer(true)}>{t("aiConsent.agree")}</Button>
        <Button size="lg" variant="secondary" onClick={() => onAnswer(false)}>{t("aiConsent.notNow")}</Button>
      </div>
    </div>
  );
}
