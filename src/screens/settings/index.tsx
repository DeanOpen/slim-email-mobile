import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Bell, Inbox, Palette, PanelsTopLeft, RefreshCw, Signature, Sparkles, UsersRound } from "lucide-react";
import type { Settings } from "@core/ipc/types";
import { appVersion } from "@core/ipc/updater";
import { useAiStatus, useSettings } from "@core/queries/hooks";
import { useBackButton } from "../../input/useBackButton";
import { InDeck } from "../../ui/deck";
import { AddAccount } from "../onboarding/AddAccount";
import { ConnectServer } from "../onboarding/ConnectServer";
import { useConnection } from "../onboarding/connection";
import { AccountsPage, useShownAccounts } from "./accounts";
import { applyAppearance } from "./apply";
import { PaneDivider } from "../../kit/pane-divider/pane-divider";
import { widthAt } from "../../layout/layout";
import { saveLook, setPane } from "../../state/look";
import { LayoutPage } from "./LayoutPage";
import { AiPage, Appearance, InboxPage, Notifications } from "./pages";
import { css, Group, LinkRow, Page, RegionContext, useScreen } from "./parts";
import { ServerPage } from "./server";
import { SignatureEditor, SignaturesPage } from "./signatures";

export { applyAppearance };

type Top = "accounts" | "server" | "appearance" | "layout" | "inbox" | "notifications" | "signatures" | "ai";
/** The open page, and one level below it when there is one. */
type Path = { page: Top; sub?: { kind: "addAccount" | "connect" } | { kind: "signature"; id: string } };

const ICONS: Record<Top, typeof Inbox> = {
  accounts: UsersRound, server: RefreshCw, appearance: Palette, layout: PanelsTopLeft, inbox: Inbox, notifications: Bell, signatures: Signature, ai: Sparkles,
};

/** A tab of its own, so its first page has no way back. */
export function SettingsScreen() {
  const { t } = useTranslation("mobile");
  const { data: s } = useSettings();
  const screen = useScreen();
  const [path, setPath] = useState<Path | null>(null);
  // Two panes, or the halves of a half-open device: the menu never goes away.
  const menuStays = screen.split || !!screen.deck;
  const shown: Path | null = path ?? (menuStays ? { page: "accounts" } : null);
  const up = () => setPath(path?.sub ? { page: path.page } : null);
  useBackButton(path?.sub ? (menuStays ? 1 : 2) : path && !menuStays ? 1 : 0, up);
  useEffect(() => {
    if (s) applyAppearance(s);
  }, [s]);
  if (!s) return null;

  const { divider } = screen;
  const { size } = screen.layout;
  const menu = <Menu s={s} current={menuStays ? shown!.page : null} onOpen={(page) => setPath({ page })} />;
  const detail = shown && (
    <Page
      key={shown.page + (shown.sub?.kind ?? "")}
      title={t(`settings.page.${shown.sub?.kind ?? shown.page}`)}
      onBack={shown.sub || !menuStays ? up : undefined}
      short={screen.layout.short}
      keyboard={screen.keyboard}
    >
      <Body s={s} path={shown} go={setPath} up={up} short={screen.layout.short} wide={screen.layout.nav !== "bottom"} />
    </Page>
  );
  const root = (
    <Page title={t("nav.settings")} short={screen.layout.short}>
      {menu}
    </Page>
  );

  return (
    <RegionContext.Provider value={screen.region}>
      <div className={css.screen}>
        {screen.deck ? (
          <>
            <div className={css.grow}>{detail}</div>
            <InDeck><div className={`${css.screen} ${css.deck}`}><div className={css.scroll} style={{ paddingTop: 16 }}>{menu}</div></div></InDeck>
          </>
        ) : screen.split ? (
          <>
            <div className={css.fixed} style={{ width: screen.leftWidth, marginLeft: screen.leftX, marginRight: screen.gap }}>{root}</div>
            <div className={divider ? css.grow : `${css.grow} ${css.divided}`}>{detail}</div>
            {divider && (
              <PaneDivider
                label={t("divider.settings")}
                x={divider.x - screen.navW}
                min={divider.min - screen.navW}
                max={divider.max - screen.navW}
                total={screen.width}
                onMove={(x) => setPane(size, "settings", widthAt(divider, x + screen.navW))}
                onEnd={saveLook}
                onReset={() => {
                  setPane(size, "settings", null);
                  saveLook();
                }}
              />
            )}
          </>
        ) : (
          <div className={css.grow}>{detail ?? root}</div>
        )}
      </div>
    </RegionContext.Provider>
  );
}

function Menu({ s, current, onOpen }: { s: Settings; current: Top | null; onOpen: (page: Top) => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const accounts = useShownAccounts();
  const { data: ai } = useAiStatus();
  const server = useConnection((c) => (c.mode === "server" ? c.server : null));
  const detail: Partial<Record<Top, string>> = {
    accounts: accounts && String(accounts.length),
    server: t(server ? "mobile:settings.detail.server" : "mobile:settings.detail.direct"),
    appearance: t(`settings:theme.${{ snow: "light", carbon: "dark", system: "system" }[s.theme]}`),
    notifications: t(s.notificationsEnabled ? "mobile:settings.detail.on" : "mobile:settings.detail.off"),
    signatures: s.signatureList.length > 0 ? String(s.signatureList.length) : undefined,
    ai: ai && t(ai.configured ? "mobile:settings.detail.ai" : "mobile:settings.detail.aiOff"),
  };
  const row = (page: Top): ReactNode => {
    const Icon = ICONS[page];
    return (
      <LinkRow
        key={page}
        icon={<Icon size={22} strokeWidth={1.75} />}
        label={t(`mobile:settings.page.${page}`)}
        detail={detail[page]}
        active={current === page}
        onClick={() => onOpen(page)}
      />
    );
  };
  return (
    <div className={css.column}>
      <Group title={t("mobile:settings.group.mail")}>{(["accounts", "server", "inbox", "signatures"] as const).map(row)}</Group>
      <Group title={t("mobile:settings.group.app")}>{(["appearance", "layout", "notifications", "ai"] as const).map(row)}</Group>
      <p className={css.note} style={{ paddingTop: 0 }}>{t(server ? "mobile:settings.legendShared" : "mobile:settings.legendDirect")}</p>
      <About />
    </div>
  );
}

function Body({ s, path, go, up, short, wide }: { s: Settings; path: Path; go: (p: Path) => void; up: () => void; short: boolean; wide: boolean }) {
  const { page, sub } = path;
  if (sub?.kind === "addAccount") return <AddAccount onAdded={up} />;
  if (sub?.kind === "connect") return <ConnectServer onConnected={up} />;
  if (sub?.kind === "signature") return <SignatureEditor s={s} id={sub.id} onClose={up} />;
  switch (page) {
    case "accounts": return <AccountsPage s={s} onAdd={() => go({ page, sub: { kind: "addAccount" } })} />;
    case "server": return <ServerPage onConnect={() => go({ page, sub: { kind: "connect" } })} />;
    case "appearance": return <Appearance s={s} />;
    case "layout": return <LayoutPage short={short} wide={wide} />;
    case "inbox": return <InboxPage s={s} />;
    case "notifications": return <Notifications s={s} />;
    case "signatures": return <SignaturesPage s={s} onOpen={(id) => go({ page, sub: { kind: "signature", id } })} />;
    case "ai": return <AiPage s={s} />;
  }
}

function About() {
  const [version, setVersion] = useState("");
  useEffect(() => {
    void appVersion().then(setVersion);
  }, []);
  return (
    <p className={css.about}>
      <img src="/logo.svg" alt="" width={28} height={28} />
      <span>Slim Email {version}</span>
    </p>
  );
}
