import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, BellRing, CircleCheck, Laptop, Server, ShieldCheck, Smartphone, TriangleAlert, type LucideIcon } from "lucide-react";
import { Button } from "@kit/button/button";
import { useAccounts } from "@core/queries/hooks";
import { useBackButton } from "../../input/useBackButton";
import { RadioCards } from "../../kit/radio-cards/radio-cards";
import type { Rect } from "../../layout/layout";
import { useFold } from "../../layout/posture";
import { useLayout } from "../../layout/useLayout";
import { IconButton } from "../../ui/basics";
import { css as shared, RegionContext } from "../settings/parts";
import { AddAccount } from "./AddAccount";
import { ConnectServer } from "./ConnectServer";
import { useConnection } from "./connection";
import css from "./onboarding.module.css";
import "./strings";

type Mode = "direct" | "server";
type Step = "mode" | "server" | "account" | "done";

const FACT_ICONS: Record<Mode, LucideIcon[]> = { direct: [BellRing, Smartphone], server: [Laptop, ShieldCheck, TriangleAlert] };

/** First run. Fills the whole window: there is nothing to navigate to yet. */
export function OnboardingScreen({ onDone, onBack }: { onDone: () => void; onBack?: () => void }) {
  const { t } = useTranslation("mobile");
  const connection = useConnection();
  const { data: accounts } = useAccounts();
  const [step, setStep] = useState<Step>("mode");
  const [mode, setMode] = useState<Mode | null>(connection.mode);
  const steps: Step[] = mode === "server" ? ["mode", "server", "account"] : ["mode", "account"];
  const at = steps.indexOf(step);
  const back = () => setStep(step === "done" ? "account" : steps[Math.max(0, at - 1)]);
  useBackButton(step === "mode" ? 0 : 1, back);

  const next = () => {
    if (mode === "server") return setStep("server");
    connection.set({ mode: "direct", server: null });
    setStep("account");
  };
  const intro = (title: string, body?: string, first?: boolean) => (
    <div className={css.intro}>
      {first && <p className={css.brand}><img src="/logo.svg" alt="" width={40} height={40} />Slim Email</p>}
      <h1>{title}</h1>
      {body && <p>{body}</p>}
    </div>
  );
  const facts = mode && (
    <section className={css.facts} aria-live="polite">
      <h2>{t("onboarding.mode.about")}</h2>
      <ul>
        {FACT_ICONS[mode].map((Icon, i) => (
          <li key={i}>
            <Icon size={20} strokeWidth={1.75} aria-hidden />
            <span>{t(`onboarding.mode.${mode}Facts.f${i + 1}`)}</span>
          </li>
        ))}
      </ul>
    </section>
  );

  const view: Record<Step, { lead: ReactNode; body: ReactNode; foot?: ReactNode }> = {
    mode: {
      lead: intro(t("onboarding.mode.title"), t("onboarding.mode.body"), true),
      body: (
        <>
          <RadioCards
            className={css.cards}
            layout="list"
            aria-label={t("onboarding.mode.title")}
            value={mode}
            onValueChange={(v) => setMode(v as Mode)}
            options={[
              { value: "direct", label: t("onboarding.mode.direct"), description: t("onboarding.mode.directText"), icon: <Smartphone strokeWidth={1.75} /> },
              { value: "server", label: t("onboarding.mode.server"), description: t("onboarding.mode.serverText"), icon: <Server strokeWidth={1.75} /> },
            ]}
          />
          {facts}
        </>
      ),
      foot: <Button size="lg" disabled={!mode} onClick={next}>{t("onboarding.continue")}</Button>,
    },
    server: {
      lead: intro(t("onboarding.server.title"), t("onboarding.server.body")),
      body: <ConnectServer onConnected={() => setStep("account")} />,
    },
    account: {
      lead: intro(t("onboarding.account.title")),
      body: <AddAccount onAdded={() => setStep("done")} />,
    },
    done: {
      lead: intro(t("onboarding.done.title"), t("onboarding.done.body")),
      body: (
        <div className={shared.group}>
          {accounts?.map((a) => (
            <div key={a.id} className={shared.fact}>
              <span className={shared.words}>
                <span>{a.email}</span>
                <span className={shared.hint}>
                  {connection.mode === "server" && connection.server ? t("onboarding.done.server", { name: connection.server.name }) : t("onboarding.done.direct")}
                </span>
              </span>
              <CircleCheck size={22} strokeWidth={1.75} className={css.ok} aria-hidden />
            </div>
          ))}
        </div>
      ),
      foot: (
        <div className={css.tight}>
          <Button size="lg" onClick={onDone}>{t("onboarding.done.open")}</Button>
          <Button variant="ghost" onClick={() => setStep("account")}>{t("onboarding.done.another")}</Button>
        </div>
      ),
    },
  };
  const { lead, body, foot } = view[step];
  const top = (
    <div className={css.top}>
      {(step !== "mode" || onBack) && <IconButton icon={ArrowLeft} label={t("back")} onClick={step === "mode" ? onBack : back} />}
      {step !== "done" && <span>{t("onboarding.step", { n: at + 1, total: steps.length })}</span>}
    </div>
  );
  return <Stage key={step} top={top} lead={lead} foot={foot}>{body}</Stage>;
}

/** The heading and the controls: one column, or one on each side of a fold. */
function Stage({ top, lead, children, foot }: { top: ReactNode; lead: ReactNode; children: ReactNode; foot?: ReactNode }) {
  const { layout, win } = useLayout({ thread: false, composer: "none" });
  const { hinge } = useFold();
  const whole: Rect = { x: 0, y: 0, width: win.width, height: win.height };
  const footer = foot && <div className={css.foot}>{foot}</div>;
  const across = layout.posture === "tabletop";
  const beside = !across && (layout.posture === "book" || layout.size === "expanded" || (layout.short && layout.size === "medium"));
  const room = win.keyboard ? { height: win.height - win.keyboard } : undefined;

  if (!across && !beside) {
    return (
      <div className={shared.screen} style={room}>
        <RegionContext.Provider value={whole}>
          <div className={css.page}>
            {top}
            <div className={css.scroll}><div className={css.pad}>{lead}{children}</div></div>
            {footer}
          </div>
        </RegionContext.Provider>
      </div>
    );
  }
  const total = across ? win.height : win.width;
  const cut = across
    ? { at: hinge?.y ?? total / 2, gap: hinge?.height ?? 0 }
    : layout.posture === "book"
      ? { at: hinge?.x ?? total / 2, gap: hinge?.width ?? 0 }
      : { at: Math.round(total * 0.42), gap: 0 };
  const start = cut.at + cut.gap;
  const region: Rect = across ? { ...whole, y: start, height: win.height - start } : { ...whole, x: start, width: win.width - start };
  const side = across ? "height" : "width";
  return (
    <div className={shared.screen} style={room}>
      <RegionContext.Provider value={region}>
        <div className={css.halves} data-way={across ? "column" : "row"}>
          <div className={css.half} data-tint="" data-center="" style={{ [side]: cut.at, [across ? "marginBottom" : "marginRight"]: cut.gap }}>
            {top}
            <div className={css.scroll}><div className={css.pad}>{lead}</div></div>
          </div>
          <div className={css.half} data-center={across ? undefined : ""} style={{ flex: 1 }}>
            <div className={css.scroll} style={{ paddingTop: across ? 0 : "var(--safe-top)" }}><div className={css.pad}>{children}</div></div>
            {footer}
          </div>
        </div>
      </RegionContext.Provider>
    </div>
  );
}
