import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import i18n, { setLanguage } from "@core/i18n";
import { setDateFormat } from "@core/lib/dateLocale";
import { useAccounts, useSettings } from "@core/queries/hooks";
import { call } from "@core/ipc/commands";
import { setKeyOverrides } from "@core/keyboard/registry";
import { checkNotice } from "@core/lib/notice";
import { initSounds } from "@core/lib/sound";
import { useBackendEvents } from "@core/queries/events";
import { useUi } from "@core/stores/ui";
import { useDesktopInput } from "./input/desktop";
import { keepTypingInView } from "./input/reveal";
import { useBackButton } from "./input/useBackButton";
import { widthAt, type Rect } from "./layout/layout";
import { useFold } from "./layout/posture";
import { useLayout, useEdges } from "./layout/useLayout";
import { Composer as ComposerScreen } from "./screens/Composer";
import { Inbox as InboxScreen } from "./screens/Inbox";
import { Plugged } from "./screens/Plugged";
import { Reader as ReaderScreen } from "./screens/Reader";
import { Viewer } from "./screens/reader/Viewer";
import { applyAppearance } from "./screens/settings/apply";
import { useMobile, type PaneId } from "./state/mobile";
import { reopenDraft } from "./state/openDraft";
import { startCommands } from "./input/commands";
import { cx } from "./ui/basics";
import { SheetRegion } from "./kit/bottom-sheet/region";
import { PaneDivider } from "./kit/pane-divider/pane-divider";
import { composeFloats, saveLook, setPane, useLook, shownNav } from "./state/look";
import { wakeOnReturn } from "./native/shell";
import { useWidgets } from "./native/widgets";
import { useTabsGone } from "./screens/settings/phone";
import { useReminders } from "./state/reminders";
import { useSubscription } from "./state/subscription";
import { DeckContext } from "./ui/deck";
import { Nav, penBelow, sideNavHeight } from "./ui/Nav";
import { SideContext } from "./ui/side";
import { CommandMenu, ShortcutHelp } from "./ui/CommandMenu";
import { Sheets } from "./ui/Sheets";
import { Snackbar } from "./ui/Snackbar";
import { askForArchive } from "./ui/filing";

// Dragging a divider moves the panes on every frame; what is in them only reflows.
const Inbox = memo(InboxScreen);
const Reader = memo(ReaderScreen);
const Composer = memo(ComposerScreen);

export default function App() {
  const { t } = useTranslation("mobile");
  useBackendEvents();
  useDesktopInput();
  useShared();
  useWidgets();
  useSubscription();
  useReminders();
  useTabsGone();
  const theme = useAppearance();
  const threadId = useUi((s) => s.openThreadId);
  const composer = useUi((s) => s.composer);
  const session = useUi((s) => s.composerSession);
  const selecting = useUi((s) => s.selection.length > 0);
  const tab = useMobile((s) => s.tab);
  const sheet = useMobile((s) => s.sheet);
  const viewing = useMobile((s) => s.viewing);
  const menu = useUi((s) => s.paletteOpen || s.helpOpen);
  const [deck, setDeck] = useState<HTMLElement | null>(null);
  const [sideEl, setSideEl] = useState<HTMLElement | null>(null);
  const { hinge } = useFold();

  const { layout, rects, win, body } = useLayout({
    thread: threadId != null,
    composer: composer ? (composer.replyTo ? "reply" : "new") : "none",
  });
  const { data: accounts } = useAccounts();
  const noAccount = accounts?.length === 0;
  useEffect(() => {
    if (noAccount) useMobile.getState().setTab("onboarding");
  }, [noAccount]);
  const single = layout.panes === 1;
  const mail = tab === "mail";
  // On one pane, what is on top covers the rest.
  const top: PaneId = composer ? "composer" : threadId != null ? "reader" : "list";
  const side = !!layout.side;
  const bottomNav = layout.nav === "bottom" || side;
  const setup = tab === "onboarding" && (bottomNav || layout.posture === "tabletop");
  const navHidden = setup || (single && bottomNav && layout.posture !== "tabletop" && mail && (top !== "list" || selecting));
  // A selection swaps the bottom bar for its own.
  const list = rects.list && single && bottomNav && selecting ? { ...rects.list, height: win.height } : rects.list;

  // On one pane the bar floats: the screen runs on behind it, down to the edge of the window.
  const behind = single && layout.nav === "bottom" && !side && layout.posture !== "tabletop" ? rects.nav.height : 0;

  // What lies over everything comes after the screen it was opened from, whichever that is.
  useBackButton([viewing, menu || null, sheet].filter((x) => x != null).length, () => {
    const ui = useUi.getState();
    const m = useMobile.getState();
    if (m.viewing) m.closeView();
    else if (ui.paletteOpen || ui.helpOpen) ui.set({ paletteOpen: false, helpOpen: false });
    else m.closeSheet();
  });
  const away = !mail && !noAccount;
  useBackButton(away ? 1 : 0, () => useMobile.getState().setTab("mail"));
  useBackButton(mail ? [composer, threadId, selecting || null].filter((x) => x != null).length : 0, () => {
    const ui = useUi.getState();
    if (ui.composer) ui.closeComposer();
    else if (ui.openThreadId != null) ui.openThread(null);
    else ui.clearSelection();
  });

  const lifted = (r: Rect | null) => r && win.keyboard > 0 ? { ...r, height: Math.min(r.height, win.height - win.keyboard - r.y) } : r;
  const area: Rect = bottomNav || layout.posture === "tabletop"
    ? { ...body, height: side ? win.height : layout.posture === "tabletop" ? (rects.deck?.y ?? 0) - (hinge?.height ?? 0) : win.height - (setup ? 0 : rects.nav.height) }
    : { x: rects.nav.width, y: 0, width: win.width - rects.nav.width, height: win.height };
  const region = (from: PaneId, wide?: Rect): Rect => {
    if (layout.posture === "tabletop") {
      const y = rects.deck!.y;
      return { x: 0, y, width: win.width, height: win.height - y };
    }
    if (single && bottomNav) return body;
    if (single || wide) return area;
    return rects[from] ?? rects.reader ?? rects.list ?? area;
  };
  // Messages stay clear of a Compose button in the corner.
  const corner = useLook((s) => composeFloats(s, layout)) && mail && !selecting && (!single || top === "list") ? 60 : 0;
  const toastPane = single ? rects[top] ?? area : rects.list ?? rects.reader ?? area;
  const barBelow = side || !mail || layout.posture === "tabletop" || (top === "list" && !selecting) ? 12 : 76;
  const toastBottom = !mail
    ? win.height - area.height + 12 + (side ? win.insetBottom : 0)
    : (side ? win.insetBottom : 0) + win.height - toastPane.y - toastPane.height + (single || selecting ? barBelow : 12) + corner + win.keyboard;

  // Down one edge the tabs stay under what the open email or draft puts there, unless the keyboard needs the room.
  const tabsBelow = side && !navHidden && !(win.keyboard > 0 && composer != null);
  const tabsHeight = useLook((s) => sideNavHeight(shownNav(s).length, penBelow(s, layout, tab)));
  const column = side ? { left: rects.nav.x, top: rects.nav.y, width: rects.nav.width, height: rects.nav.height - win.keyboard - (tabsBelow ? tabsHeight : 0) } : null;

  return (
    <SideContext.Provider value={side && mail ? sideEl : null}>
    <DeckContext.Provider value={mail && layout.posture === "tabletop" ? deck : null}>
      <Pane rect={mail ? list : null} behind={selecting ? 0 : behind} covered={single && top !== "list"} divided={!single}>
        <Inbox layout={layout} />
      </Pane>
      <Pane rect={mail ? rects.reader : null} covered={single && top === "composer"} stacked={single} divided={!single && composer != null}>
        <Reader layout={layout} hidden={!rects.reader} theme={theme} />
      </Pane>
      {composer && (
        <Pane rect={mail ? lifted(rects.composer) : null} rise={single}>
          <Composer key={session} state={composer} layout={layout} />
        </Pane>
      )}
      {mail && rects.dividers.map((d) => (
        <PaneDivider
          key={d.id}
          label={t(`divider.${d.id}`)}
          x={d.x}
          min={d.min}
          max={d.max}
          total={win.width}
          onMove={(x) => setPane(layout.spot, d.id, widthAt(d, x))}
          onEnd={saveLook}
          onReset={() => {
            setPane(layout.spot, d.id, null);
            saveLook();
          }}
        />
      ))}
      {!mail && (
        <Pane rect={area} behind={setup ? 0 : behind}>
          <SheetRegion.Provider value={region("list", area)}>
            <DeckContext.Provider value={layout.posture === "tabletop" ? deck : null}>
              <Plugged tab={tab} />
            </DeckContext.Provider>
          </SheetRegion.Provider>
        </Pane>
      )}
      {rects.deck && (
        <div
          ref={setDeck}
          className="absolute overflow-hidden bg-bg0"
          style={{ left: rects.deck.x, top: rects.deck.y, width: rects.deck.width, height: rects.deck.height }}
        />
      )}
      <Nav rect={rects.nav} layout={layout} floats={behind > 0} hidden={navHidden || (side && !tabsBelow)} />
      {column && <div ref={setSideEl} className="side" data-edge={rects.nav.x > 0 ? "right" : "left"} data-bottom={!tabsBelow || undefined} style={column} />}
      {hinge && layout.posture !== "flat" && <div aria-hidden className="absolute bg-black" style={{ left: hinge.x, top: hinge.y, width: hinge.width, height: hinge.height }} />}
      <Snackbar left={toastPane.x} width={toastPane.width} bottom={toastBottom} />
      <Sheets regionFor={region} />
      <Viewer />
      <CommandMenu />
      <ShortcutHelp />
    </DeckContext.Provider>
    </SideContext.Provider>
  );
}

/** What the shared code asks for through its store, answered with this app's own screens. */
function useShared() {
  useEffect(() => {
    // The backend holds its first sync back until there is something on screen.
    void call("ui_ready", {});
    // The rename notice is for people who had the app under its old name. Later ones still show.
    try {
      if (!localStorage.getItem("comail.notice.seen")) localStorage.setItem("comail.notice.seen", "slim-email-rename-2026-12-b");
    } catch {
      /* it shows once, then */
    }
    void checkNotice();
    initSounds();
    return startCommands();
  }, []);
  useEffect(keepTypingInView, []);
  useEffect(wakeOnReturn, []);
  useEffect(() => void reopenDraft(), []);
  const { data: accounts } = useAccounts();
  const archive = useUi((s) => s.archiveFolderPrompt);
  const panel = useUi((s) => s.panel);
  useEffect(() => {
    if (!archive || !accounts) return;
    useUi.getState().set({ archiveFolderPrompt: null });
    askForArchive(archive, accounts);
  }, [archive, accounts]);
  // Shared code opens an event, a search or an email without knowing about tabs.
  useEffect(() => useUi.subscribe((now, before) => {
    const { tab, setTab } = useMobile.getState();
    const go = now.eventCreate && !before.eventCreate ? "calendar"
      : now.searchOpen && !before.searchOpen ? "search"
      : (now.composer && now.composerSession !== before.composerSession) || (now.openThreadId != null && now.openThreadId !== before.openThreadId) ? "mail"
      : null;
    if (now.searchOpen) now.set({ searchOpen: false });
    if (go && go !== tab) setTab(go);
  }), []);
  const keys = useSettings().data?.keyboardShortcuts;
  useEffect(() => setKeyOverrides(keys), [keys]);
  useEffect(() => {
    if (!panel) return;
    useUi.getState().set({ panel: null });
    useMobile.getState().setTab("settings");
  }, [panel]);
}

/**
 * One area of the window. It stays mounted while hidden and is only ever moved
 * and resized, which is why scroll, selection and a half-written email survive
 * folding, rotating and dragging the window edge.
 */
function Pane({
  rect, behind = 0, covered, stacked, divided, rise, children,
}: { rect: Rect | null; /** How far it goes on under the floating bar. */ behind?: number; covered?: boolean; stacked?: boolean; divided?: boolean; rise?: boolean; children: ReactNode }) {
  const last = useRef<Rect>({ x: 0, y: 0, width: window.innerWidth, height: window.innerHeight });
  if (rect) last.current = rect;
  const r = behind ? { ...last.current, height: last.current.height + behind } : last.current;
  const edges = useEdges(r);
  const above = behind > 0 || r.y + r.height < window.innerHeight - 1;
  const [rises] = useState(rise);
  return (
    <section
      className={cx("pane", divided && "border-r border-line-soft")}
      data-off={rect ? undefined : ""}
      data-stacked={stacked ? "" : undefined}
      data-rise={rises ? "" : undefined}
      inert={!rect || covered}
      // The bar below a pane already keeps clear of the home indicator.
      style={{ left: r.x, top: r.y, width: r.width, height: r.height, "--bar": `${behind}px`, "--nav-bar": `${behind}px`, ...(above ? { "--safe-bottom": "0px" } : undefined),
        "--safe-right": `${edges.right}px`, "--beside": `${edges.beside}px`, "--under": `${edges.under}px`, ...(edges.top != null && { "--safe-top": `${edges.top}px` }) } as CSSProperties}
    >
      {children}
    </section>
  );
}

/** Theme, accent and language from the shared settings. Returns the theme shown. */
function useAppearance(): string {
  const { data: settings } = useSettings();
  const everywhere = useUi((s) => s.theme);
  const account = useUi((s) => s.accountFilter);
  // An account can have a look of its own; "system" there means it follows the rest.
  const own = account == null ? undefined : settings?.accountThemes?.[String(account)];
  const chosen = own && own !== "system" ? own : everywhere;
  const [shown, setShown] = useState(() => document.documentElement.dataset.theme ?? "snow");

  useEffect(() => {
    if (settings?.theme) useUi.getState().set({ theme: settings.theme });
  }, [settings?.theme]);
  useEffect(() => {
    if (settings?.language) void setLanguage(settings.language);
  }, [settings?.language]);
  // Dates are formatted while rendering, so a new format redraws every translated screen.
  const region = settings?.dateRegion;
  const cycle = settings?.hourCycle;
  useEffect(() => {
    if (setDateFormat({ region, hourCycle: cycle })) i18n.emit("languageChanged", i18n.language);
  }, [region, cycle]);
  useLayoutEffect(() => {
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const next = chosen === "system" ? (dark.matches ? "carbon" : "snow") : chosen;
      document.documentElement.dataset.theme = next;
      document.getElementById("favicon")?.setAttribute("href", `/logo-${next === "carbon" ? "dark" : "light"}.png`);
      if (settings) applyAppearance({ ...settings, theme: next });
      setShown(next);
      try {
        localStorage.setItem("comail:theme", next);
      } catch {
        /* the next start just reads the system theme */
      }
    };
    apply();
    dark.addEventListener("change", apply);
    return () => dark.removeEventListener("change", apply);
  }, [chosen, settings]);
  return shown;
}
