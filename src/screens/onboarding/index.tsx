import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, BellRing, CircleCheck } from "lucide-react";
import { Button } from "@kit/button/button";
import { useQuery } from "@tanstack/react-query";
import type { Account } from "@core/ipc/types";
import { queryClient } from "@core/queries/client";
import { useAccounts } from "@core/queries/hooks";
import { updateSettings } from "@core/queries/settings";
import { startDemo } from "../../demo/mode";
import { useBackButton } from "../../input/useBackButton";
import type { Rect } from "../../layout/layout";
import { useFold } from "../../layout/posture";
import { useLayout } from "../../layout/useLayout";
import { LINKS } from "../../links";
import { openLink } from "../../native";
import { HOLDS, notify } from "../../native/notifications";
import { askToNotify, mayNotify } from "../../native/permission";
import { serverClient } from "../../state/server";
import { RELAY, startNotifying } from "../../state/subscription";
import { IconButton, Logo } from "../../ui/basics";
import { complain, css as shared, PickRow, RegionContext } from "../settings/parts";
import { AddAccount } from "./AddAccount";
import { ConnectServer } from "./ConnectServer";
import { useConnection, useOpenedLink } from "./connection";
import css from "./onboarding.module.css";

type Step = "welcome" | "server" | "account" | "notify" | "asleep" | "done";

/** First run. Fills the whole window: there is nothing to navigate to yet. */
export function OnboardingScreen({ onDone, onBack }: { onDone: () => void; onBack?: () => void }) {
  const { t } = useTranslation("mobile");
  const connection = useConnection();
  const { data: accounts } = useAccounts();
  // Whoever had an account already was asked about notifications before.
  const [first] = useState(!accounts?.length);
  // Connected, but the server has no mail account yet: that is what is missing.
  const [step, setStep] = useState<Step>(() => (connection.mode === "server" ? "account" : "welcome"));
  const [asking, setAsking] = useState(false);
  const [atStart, setAtStart] = useState(true);
  const [way, setWay] = useState<"direct" | "relay">("direct");
  const { data: phone } = useQuery({ queryKey: ["notifyStatus"], queryFn: notify.status, enabled: HOLDS && step === "notify", retry: false });
  const relays = connection.mode === "server" && !!phone?.google && !!serverClient()?.key;
  const before: Record<Step, Step> = { welcome: "welcome", server: "welcome", account: "welcome", notify: "welcome", asleep: "done", done: "account" };
  useBackButton(step === "welcome" ? 0 : 1, () => setStep(before[step]));

  const opened = useOpenedLink((s) => s.link != null);
  useEffect(() => {
    if (opened) setStep("server");
  }, [opened]);
  const next = () => void mayNotify().then((granted) => setStep(first && !granted ? "notify" : "done"));
  /** Its accounts came along, unless the server is new. */
  const connected = () => {
    if (queryClient.getQueryData<Account[]>(["accounts"])?.length) next();
    else setStep("account");
  };
  const allow = async () => {
    setAsking(true);
    let asleep = false;
    if (await askToNotify()) {
      await updateSettings({ notificationsEnabled: true });
      // When the server can't be reached now, the app tries again by itself.
      try {
        asleep = await startNotifying(accounts ?? [], relays && way === "relay" ? RELAY : null);
      } catch (err) {
        if (way === "relay") {
          // Said, and the other way is there to pick. It never changes by itself.
          complain(err);
          setAsking(false);
          return;
        }
      }
    }
    setAsking(false);
    setStep(asleep ? "asleep" : "done");
  };
  const allowAsleep = async () => {
    setAsking(true);
    // Refused or not there: it only comes later then, and Settings has it too.
    await notify.askBattery().catch(() => {});
    setAsking(false);
    setStep("done");
  };
  const intro = (title: string, body?: string) => (
    <div className={css.intro}>
      <h1>{title}</h1>
      {body && <p>{body}</p>}
    </div>
  );
  const legal = (["privacy", "terms"] as const).filter((k) => LINKS[k]);

  const view: Record<Step, { lead: ReactNode; body: ReactNode; foot?: ReactNode }> = {
    welcome: {
      lead: (
        <div className={`${css.intro} ${css.hello}`}>
          <Logo size={72} />
          <h1>Slim Email</h1>
          <p>{t("onboarding.welcome.text")}</p>
        </div>
      ),
      body: (
        <div className={css.tight}>
          <Button size="lg" onClick={() => setStep("account")}>{t("onboarding.welcome.direct")}</Button>
          <Button size="lg" variant="secondary" onClick={() => setStep("server")}>{t("onboarding.welcome.server")}</Button>
          <Button variant="ghost" onClick={startDemo}>{t("onboarding.welcome.demo")}</Button>
          <p className={css.legal}>
            {legal.map((k) => <Button key={k} size="sm" variant="ghost" onClick={() => openLink(LINKS[k])}>{t(`about.${k}`)}</Button>)}
          </p>
        </div>
      ),
    },
    server: {
      // Later steps have a heading of their own.
      lead: atStart && intro(t("onboarding.server.title"), t("onboarding.server.body")),
      body: <ConnectServer onConnected={connected} onStep={setAtStart} />,
    },
    account: {
      lead: intro(t("onboarding.account.title")),
      body: <AddAccount onAdded={next} />,
    },
    notify: {
      lead: intro(t("onboarding.notify.title"), t(connection.mode === "server" ? "onboarding.notify.body" : "onboarding.notify.open")),
      body: (
        <div className={css.stack}>
          {relays && way === "relay" && <p className={css.reason}><BellRing size={24} strokeWidth={1.75} aria-hidden /><span>{t("notify.relayWhy")}</span></p>}
          {relays && (
            <div className={shared.group}>
              <PickRow label={t("notify.way")} value={way} options={[["direct", t("notify.ways.direct")], ["relay", t("notify.ways.relay")]]} onChange={setWay} />
            </div>
          )}
        </div>
      ),
      foot: (
        <div className={css.tight}>
          <Button size="lg" loading={asking} onClick={() => void allow()}>{t("onboarding.notify.allow")}</Button>
          <Button variant="ghost" onClick={() => setStep("done")}>{t("onboarding.notify.skip")}</Button>
        </div>
      ),
    },
    asleep: {
      lead: intro(t("notify.asleep"), t("onboarding.notify.asleep")),
      body: null,
      foot: (
        <div className={css.tight}>
          <Button size="lg" loading={asking} onClick={() => void allowAsleep()}>{t("notify.continue")}</Button>
          <Button variant="ghost" onClick={() => setStep("done")}>{t("onboarding.notify.skip")}</Button>
        </div>
      ),
    },
    done: {
      lead: intro(t("onboarding.done.title")),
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
  // On the first screen there is only a way back for someone who already has mail to go back to.
  const back = step === "welcome" ? (accounts?.length ? onBack : undefined) : () => history.back();
  const top = <div className={css.top}>{back && <IconButton icon={ArrowLeft} label={t("back")} onClick={back} />}</div>;
  return <Stage key={step} top={top} lead={lead} foot={foot} fill={step === "welcome"}>{body}</Stage>;
}

/** The heading and the controls: one column, or one on each side of a fold. */
function Stage({ top, lead, children, foot, fill }: { top: ReactNode; lead: ReactNode; children: ReactNode; foot?: ReactNode; /** One column takes the whole height: heading in the middle, buttons at the bottom. */ fill?: boolean }) {
  const { layout, win } = useLayout({ thread: false, composer: "none" });
  const { hinge } = useFold();
  const whole: Rect = { x: 0, y: 0, width: win.width, height: win.height };
  const footer = foot && <div className={css.foot}>{foot}</div>;
  const across = layout.posture === "tabletop";
  const beside = !across && layout.screen !== "outer" && (layout.posture === "book" || layout.size === "expanded" || (layout.short && layout.size === "medium"));
  const room = win.keyboard ? { height: win.height - win.keyboard } : undefined;

  if (!across && !beside) {
    return (
      <div className={shared.screen} style={room}>
        <RegionContext.Provider value={whole}>
          <div className={css.page}>
            {top}
            <div className={css.scroll}><div className={css.pad} data-fill={fill || undefined}>{lead}{children}</div></div>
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
