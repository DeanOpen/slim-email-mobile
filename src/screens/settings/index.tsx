import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import {
  Bell, BookOpen, CalendarDays, ChartColumn, HardDrive, Inbox, KeyRound, Keyboard, Languages, ListFilter, Palette, PanelsTopLeft, PenLine, RefreshCw, Rows3,
  Signature, Sparkles, Tag, TextQuote, TextSearch, UsersRound, Workflow,
} from "lucide-react";
import { SearchField } from "@kit/search-field/search-field";
import type { AiAutomationRule, Settings } from "@core/ipc/types";
import { appVersion } from "@core/ipc/updater";
import { commandScore } from "@core/keyboard/commandScore";
import { useAiStatus, useSettings, useSplits } from "@core/queries/hooks";
import { useUi } from "@core/stores/ui";
import { openLink } from "../../native";
import { useBackButton } from "../../input/useBackButton";
import { Logo } from "../../ui/basics";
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
import { AiPage } from "./ai";
import { AppsPage } from "./apps";
import { CalendarPage } from "./calendar";
import { ENTRIES, FROM_DESKTOP, PAGES, type Top } from "./catalog";
import { LabelsPage, SnippetsPage } from "./labels";
import { Appearance, InboxPage, Notifications, ReadingPage, WritingPage } from "./pages";
import { RuleEditor, RulesPage } from "./rules";
import { ShortcutsPage } from "./shortcuts";
import { SortingPage } from "./sorting";
import { StatsPage } from "./stats";
import { SearchPage, StoragePage } from "./storage";
import { TabEditor, TabsPage } from "./tabs";
import { TranslationPage } from "./translation";
import { css, Group, LinkRow, Page, RegionContext, useScreen } from "./parts";
import { ServerPage } from "./server";
import { SignatureEditor, SignaturesPage } from "./signatures";

export { applyAppearance };

/** The open page, one level below it when there is one, and the setting a search led to. */
type Path = {
  page: Top;
  sub?: { kind: "addAccount" | "connect" } | { kind: "signature"; id: string } | { kind: "tab" | "newTab"; id: number | null } | { kind: "rule"; rule: AiAutomationRule };
  find?: string;
};

const ICONS: Record<Top, typeof Inbox> = {
  accounts: UsersRound, server: RefreshCw, inbox: Inbox, reading: BookOpen, writing: PenLine, signatures: Signature, notifications: Bell, calendar: CalendarDays,
  tabs: Rows3, labels: Tag, snippets: TextQuote, rules: Workflow, ai: Sparkles, sorting: ListFilter, translation: Languages, search: TextSearch,
  appearance: Palette, layout: PanelsTopLeft, shortcuts: Keyboard, stats: ChartColumn, storage: HardDrive, apps: KeyRound,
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
  // Other screens open a page by the desktop's name for it.
  const asked = useUi((u) => u.settingsTab);
  useEffect(() => {
    if (!asked) return;
    useUi.getState().set({ settingsTab: null });
    if (FROM_DESKTOP[asked]) setPath({ page: FROM_DESKTOP[asked] });
  }, [asked]);
  const detailRef = useRef<HTMLDivElement>(null);
  useFound(detailRef, path);
  if (!s) return null;

  const { divider } = screen;
  const { spot } = screen.layout;
  const menu = <Menu s={s} current={menuStays ? shown!.page : null} onOpen={(page, find) => setPath({ page, find })} />;
  const detail = shown && (
    <Page
      key={shown.page + (shown.sub?.kind ?? "")}
      beside={menuStays && !screen.deck}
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
            <div ref={detailRef} className={css.grow}>{detail}</div>
            <InDeck><div className={`${css.screen} ${css.deck}`}><div className={css.scroll} style={{ paddingTop: 16 }}>{menu}</div></div></InDeck>
          </>
        ) : screen.split ? (
          <>
            <div className={css.fixed} style={{ width: screen.leftWidth, marginLeft: screen.leftX, marginRight: screen.gap }}>{root}</div>
            <div ref={detailRef} className={divider ? css.grow : `${css.grow} ${css.divided}`}>{detail}</div>
            {divider && (
              <PaneDivider
                label={t("divider.settings")}
                x={divider.x - screen.navW}
                min={divider.min - screen.navW}
                max={divider.max - screen.navW}
                total={screen.width}
                onMove={(x) => setPane(spot, "settings", widthAt(divider, x + screen.navW))}
                onEnd={saveLook}
                onReset={() => {
                  setPane(spot, "settings", null);
                  saveLook();
                }}
              />
            )}
          </>
        ) : (
          <div ref={detailRef} className={css.grow}>{detail ?? root}</div>
        )}
      </div>
    </RegionContext.Provider>
  );
}

/** Brings the setting a search led to into view, and marks it for a moment. */
function useFound(pane: RefObject<HTMLDivElement | null>, path: Path | null) {
  useEffect(() => {
    const text = path?.find;
    if (!text) return;
    let marked: HTMLElement | null = null;
    let timer = 0;
    let tries = 0;
    // The page may still be loading what it shows.
    const look = () => {
      const hit = [...(pane.current?.querySelectorAll<HTMLElement>("h2, p, span, label, button") ?? [])].find((el) => el.textContent?.trim() === text && el.offsetParent);
      if (!hit) {
        if (tries++ < 10) timer = window.setTimeout(look, 100);
        return;
      }
      marked = hit.closest<HTMLElement>("button, label") ?? hit;
      marked.scrollIntoView({ block: "center" });
      marked.dataset.found = "";
      timer = window.setTimeout(() => delete marked?.dataset.found, 2000);
    };
    timer = window.setTimeout(look, 0);
    return () => {
      clearTimeout(timer);
      if (marked) delete marked.dataset.found;
    };
  }, [path]);
}

function Menu({ s, current, onOpen }: { s: Settings; current: Top | null; onOpen: (page: Top, find?: string) => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const accounts = useShownAccounts();
  const { data: ai } = useAiStatus();
  const server = useConnection((c) => (c.mode === "server" ? c.server : null));
  const [query, setQuery] = useState("");
  const detail: Partial<Record<Top, string>> = {
    accounts: accounts && String(accounts.length),
    server: t(server ? "mobile:settings.detail.server" : "mobile:settings.detail.direct"),
    appearance: t(`settings:theme.${{ snow: "light", carbon: "dark", system: "system" }[s.theme]}`),
    notifications: t(s.notificationsEnabled ? "mobile:settings.detail.on" : "mobile:settings.detail.off"),
    rules: s.aiAutomationRules.length > 0 ? String(s.aiAutomationRules.length) : undefined,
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
  const results = useMemo(() => {
    const q = query.trim();
    if (!q) return null;
    const scored = ENTRIES.map((x) => {
      const label = t(x.label as never) as string;
      const page = t(`mobile:settings.page.${x.page}`);
      return { ...x, text: label, where: page, score: commandScore(`${label} ${page} ${x.words}`, q) };
    }).sort((a, b) => b.score - a.score);
    // Letters strewn over a long text also score a little: only keep what comes near the best.
    return scored.filter((x) => x.score > 0.1 && x.score >= scored[0].score * 0.2).slice(0, 12);
  }, [query, t]);
  const search = <SearchField label={t("mobile:set.find")} placeholder={t("mobile:set.find")} value={query} onValueChange={setQuery} autoComplete="off" enterKeyHint="search" />;
  if (results) {
    return (
      <div className={css.column}>
        <div className={css.find}>{search}</div>
        <div className={css.group} role="region" aria-label={t("mobile:set.found", { count: results.length })}>
          {results.map((r) => {
            const Icon = ICONS[r.page];
            return <LinkRow key={r.page + r.label} icon={<Icon size={22} strokeWidth={1.75} />} label={r.text} hint={r.where} onClick={() => onOpen(r.page, r.text)} />;
          })}
          {results.length === 0 && <p role="status" className={css.none}>{t("settings:search.noResults", { query: query.trim() })}</p>}
        </div>
      </div>
    );
  }
  return (
    <div className={css.column}>
      <div className={css.find}>{search}</div>
      {(Object.keys(PAGES) as (keyof typeof PAGES)[]).map((g) => <Group key={g} title={t(`mobile:settings.group.${g}`)}>{PAGES[g].map(row)}</Group>)}
      <p className={css.note} style={{ paddingTop: 0 }}>{t(server ? "mobile:settings.legendShared" : "mobile:settings.legendDirect")}</p>
      <About />
    </div>
  );
}

function Body({ s, path, go, up, short, wide }: { s: Settings; path: Path; go: (p: Path) => void; up: () => void; short: boolean; wide: boolean }) {
  const { page, sub } = path;
  const { data: splits } = useSplits();
  if (sub) {
    switch (sub.kind) {
      case "addAccount": return <AddAccount onAdded={up} />;
      case "connect": return <ConnectServer onConnected={up} />;
      case "signature": return <SignatureEditor s={s} id={sub.id} onClose={up} />;
      case "rule": return <RuleEditor key={sub.rule.id} s={s} initial={sub.rule} onClose={up} />;
      default: return <TabEditor s={s} rule={splits?.find((x) => x.id === sub.id) ?? null} onClose={up} />;
    }
  }
  const openRule = (rule: AiAutomationRule) => go({ page, sub: { kind: "rule", rule } });
  switch (page) {
    case "accounts": return <AccountsPage s={s} onAdd={() => go({ page, sub: { kind: "addAccount" } })} onApps={() => go({ page: "apps" })} />;
    case "server": return <ServerPage onConnect={() => go({ page, sub: { kind: "connect" } })} />;
    case "inbox": return <InboxPage s={s} />;
    case "reading": return <ReadingPage s={s} />;
    case "writing": return <WritingPage s={s} />;
    case "signatures": return <SignaturesPage s={s} onOpen={(id) => go({ page, sub: { kind: "signature", id } })} />;
    case "notifications": return <Notifications s={s} />;
    case "calendar": return <CalendarPage s={s} />;
    case "tabs": return <TabsPage s={s} onOpen={(id) => go({ page, sub: { kind: id == null ? "newTab" : "tab", id } })} />;
    case "labels": return <LabelsPage s={s} onRule={openRule} />;
    case "snippets": return <SnippetsPage />;
    case "rules": return <RulesPage s={s} onOpen={openRule} />;
    case "ai": return <AiPage s={s} />;
    case "sorting": return <SortingPage s={s} />;
    case "translation": return <TranslationPage s={s} />;
    case "search": return <SearchPage s={s} />;
    case "appearance": return <Appearance s={s} />;
    case "layout": return <LayoutPage short={short} wide={wide} />;
    case "shortcuts": return <ShortcutsPage s={s} />;
    case "stats": return <StatsPage />;
    case "storage": return <StoragePage />;
    case "apps": return <AppsPage s={s} />;
  }
}

const LINKS = [
  ["website", "https://slim.email"],
  ["whatsNew", "https://slim.email/changelog/"],
  ["sourceCode", "https://github.com/NextOSP/comail"],
  ["reportProblem", "https://github.com/NextOSP/comail/issues/new"],
] as const;

function About() {
  const { t } = useTranslation("settings");
  const [version, setVersion] = useState("");
  useEffect(() => {
    void appVersion().then(setVersion);
  }, []);
  return (
    <>
      <Group title={t("about.section")}>
        {LINKS.map(([key, url]) => <LinkRow key={key} label={t(`about.${key}`)} onClick={() => void openLink(url)} />)}
      </Group>
      <p className={css.about}>
        <Logo size={28} />
        <span>Slim Email {version}</span>
      </p>
    </>
  );
}
