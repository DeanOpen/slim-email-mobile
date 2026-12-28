import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Check, CheckCheck, ChevronDown, CloudOff, Inbox as InboxIcon, MoreHorizontal, PenLine, RefreshCw, X } from "lucide-react";
import type { Address, ThreadSummary } from "@core/ipc/types";
import { folderLeafName } from "@core/lib/folders";
import { accountLabel, addressName, participantSummary, relativeTime } from "@core/lib/format";
import { useVisibleInboxTabs } from "@core/lib/hideEmptyTabs";
import { buildListItems, inlineThreadOrder } from "@core/lib/listItems";
import { useBundles, useLeaveEmptiedTab } from "@core/lib/useBundles";
import { displaySubject } from "@core/lib/subject";
import { syncNowAndRefresh } from "@core/lib/syncNow";
import {
  flattenThreads, prefetchThread, useAccounts, useFolders, useLabels, useSettings, useThreads,
} from "@core/queries/hooks";
import { SPLIT_IMPORTANT, useUi } from "@core/stores/ui";
import { Button } from "@kit/button/button";
import { motionTokens } from "@kit/lib/motion-tokens";
import SegmentedControl from "@kit/segmented-control/segmented-control";
import { Skeleton } from "@kit/skeleton/skeleton";
import { StretchRefresh } from "../kit/stretch-refresh/stretch-refresh";
import { SwipeActions, SwipeActionsRow, type SwipeAction as RowAction } from "../kit/swipe-actions/swipe-actions";
import { selectByTouch, useDragSelect } from "../input/dragSelect";
import type { Layout } from "../layout/layout";
import { newMessage, openRow, swipeTarget, threadActions, type ThreadAction, showInboxTab } from "../state/actions";
import { rowLabels, type RowLabel } from "../lib/rowLabels";
import { composeFloats, useLook } from "../state/look";
import { openPanel, useMobile, type SwipeAction } from "../state/mobile";
import { serverClient } from "../state/server";
import { tabRoute, useInboxTabs } from "../state/tabs";
import { HOLDS } from "../native/notifications";
import { NotifyOnPhone } from "./settings/phone";
import { Alerts, AsideRow, BundleMore, BundleRow } from "./InboxExtras";
import { Avatar, BarButton, cx, DeckButton, Empty, IconButton, TextButton, MainButton, rem } from "../ui/basics";
import { InDeck } from "../ui/deck";
import { InSide, SideBar, useSide } from "../ui/side";
import { pictureColumn, pictureSize, RowText, useAccountMarks, useLabelMap, useRowLook, type AccountMark, type RowLook } from "./RowText";

export function Inbox({ layout }: { layout: Layout }) {
  const { t } = useTranslation();
  const view = useUi((s) => s.view);
  const splitId = useUi((s) => s.splitId);
  const accountId = useUi((s) => s.accountFilter);
  const labelId = useUi((s) => s.labelFilter);
  const folderId = useUi((s) => s.folderFilter);
  const selection = useUi((s) => s.selection);
  const openId = useUi((s) => s.openThreadId);
  const cursor = useUi((s) => s.selectedThreadId);
  const query = useThreads(view, splitId, accountId, labelId, folderId);
  const loaded = useMemo(() => flattenThreads(query.data), [query.data]);
  // Other tabs as rows of this list, when the shared setting says so.
  const { bundles, inline, hideTabs, inBundle } = useBundles();
  const expanded = useUi((s) => s.expandedBundles);
  const threads = useMemo(() => (inline ? inlineThreadOrder(loaded, bundles, expanded) : loaded), [inline, loaded, bundles, expanded]);
  useLeaveEmptiedTab(loaded.length, query.isPending);
  const { data: settings } = useSettings();
  const items = useMemo(
    () => buildListItems(loaded, settings?.groupByDate !== false, bundles, Date.now(), undefined, inline ? { expanded } : undefined),
    [loaded, settings?.groupByDate, bundles, inline, expanded],
  );
  const { data: accounts } = useAccounts();
  const self = useMemo(() => new Set((accounts ?? []).map((a) => a.email.toLowerCase())), [accounts]);
  const scroller = useRef<HTMLDivElement>(null);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    useUi.getState().set({ visibleThreadIds: threads.map((x) => x.id) });
  }, [threads]);
  // A different list starts at its top; a resize or a closed email does not.
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [view, splitId, accountId, labelId, folderId]);
  // Shortcuts move the cursor off screen; follow it.
  useEffect(() => {
    if (document.documentElement.dataset.keys == null) return;
    scroller.current?.querySelector(`[data-thread="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const refresh = useCallback(async () => {
    setSyncing(true);
    try {
      await syncNowAndRefresh(useUi.getState().accountFilter);
    } finally {
      setSyncing(false);
    }
  }, []);

  const selecting = selection.length > 0;
  const deck = layout.posture === "tabletop";
  const side = useSide() != null;
  const selectionActions = threadActions(selection, "list");
  const swipe = useMobile((s) => s.swipe);
  const list = `${view}/${splitId}/${accountId}/${labelId}/${folderId}`;
  // New mail grows into place. A further page, or another list, is simply there.
  const known = useRef({ list, last: -1 });
  const before = known.current.list === list ? threads.findIndex((x) => x.id === known.current.last) : -1;
  useEffect(() => {
    known.current = { list, last: threads.at(-1)?.id ?? -1 };
  }, [list, threads]);
  const look = useRowLook();
  const marks = useAccountMarks(look);
  const labelMap = useLabelMap();
  useDragSelect(scroller);
  const floating = useLook((s) => composeFloats(s, layout)) && !selecting;
  return (
    <>
      <Header layout={layout} inBundle={inBundle} selecting={selecting} syncing={syncing} onRefresh={refresh} ids={threads.map((x) => x.id)} />
      {/* Kept in place while selecting, so rows never move under the finger. */}
      <Alerts />
      {view === "inbox" && !deck && !hideTabs && <div inert={selecting} className={cx("shrink-0", selecting && "opacity-40")}><Tabs layout={layout} /></div>}
      <StretchRefresh viewportRef={scroller} busy={syncing} onRefresh={refresh}>
        {query.isError ? (
          <Empty title={t("mobile:loadFailed")} icon={<CloudOff size={26} strokeWidth={1.75} />}>
            <TextButton onClick={() => void query.refetch()}>{t("mobile:retry")}</TextButton>
          </Empty>
        ) : query.isPending ? (
          <div className="flex flex-col gap-6 px-4 pt-5">
            {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} avatar lines={2} label={t("common:loading")} />)}
          </div>
        ) : threads.length === 0 && bundles.length === 0 ? (
          <Empty icon={<InboxIcon size={26} strokeWidth={1.75} />} title={t("mobile:emptyTitle")} body={view === "inbox" ? t("mobile:emptyBody") : undefined} />
        ) : (
          <div className={floating ? "pb-20" : "pb-6"} style={{ "--picture-column": pictureColumn(look) } as CSSProperties}>
            <SwipeActions key={list} className="[--swipe-actions-inset:var(--picture-column)]" label={t("mobile:conversations")}>
              {items.map((item) => {
                if (item.kind === "header") return <li key={`day-${item.key}`} className="px-5 pt-4 pb-1"><h2 className="text-sm font-medium text-muted">{item.label}</h2></li>;
                if (item.kind === "bundle") return <BundleRow key={item.bundle.key} bundle={item.bundle} look={look} self={self} expanded={item.expanded} />;
                if (item.kind === "bundleMore") return <BundleMore key={`more-${item.bundle.key}`} bundle={item.bundle} look={look} />;
                const { thread } = item;
                return (
                  <Row
                    key={thread.id}
                    thread={thread}
                    self={self}
                    swipe={swipe}
                    look={look}
                    account={marks?.get(thread.accountId)}
                    labelMap={labelMap}
                    grow={threads.indexOf(thread) < before}
                    selecting={selecting}
                    selected={selection.includes(thread.id)}
                    current={openId === thread.id && layout.panes > 1}
                    cursor={cursor === thread.id}
                  />
                );
              })}
            </SwipeActions>
          </div>
        )}
        <AsideRow />
        <LoadMore more={query.hasNextPage} onMore={() => void query.fetchNextPage()} />
      </StretchRefresh>

      {floating && (
        <IconButton
          icon={PenLine}
          label={t("mobile:compose")}
          variant="primary"
          className="absolute! right-4 h-12 w-12! shadow-float"
          style={{ borderRadius: "1rem", bottom: layout.nav === "bottom" ? "calc(1rem + var(--bar))" : "calc(1rem + var(--safe-bottom))" }}
          onClick={() => newMessage()}
        />
      )}
      {selecting && side && layout.panes === 1 && (
        <InSide>
          <SideBar label={t("mobile:selected", { count: selection.length })} actions={SELECTION.map((id) => selectionActions[id])} more={moreForSelection(t("mobile:more"))} />
        </InSide>
      )}
      {selecting && !deck && !(side && layout.panes === 1) && (
        <div
          role="toolbar"
          aria-label={t("mobile:selected", { count: selection.length })}
          className="flex shrink-0 border-t border-line-soft bg-bg1 px-1 py-1"
          style={{ paddingBottom: "calc(var(--safe-bottom) + 4px)" }}
        >
          <SelectionButtons actions={selectionActions} bare={layout.short} />
        </div>
      )}
      {!openId && (
        <InDeck>
          <InboxDeck selecting={selecting} actions={selectionActions} />
        </InDeck>
      )}
    </>
  );
}

const SELECTION = ["archive", "snooze", "read", "trash"];
const moreForSelection = (label: string): ThreadAction => ({
  id: "more", icon: MoreHorizontal, label, run: () => useMobile.getState().openSheet({ kind: "thread", ids: useUi.getState().selection }, "list"),
});

function SelectionButtons({ actions, bare }: { actions: Record<string, ThreadAction>; bare: boolean }) {
  const { t } = useTranslation("mobile");
  return [...SELECTION.map((id) => actions[id]), moreForSelection(t("more"))].map((a) => <BarButton key={a.id} action={a} bare={bare} />);
}

function Header({
  layout, selecting, syncing, onRefresh, ids, inBundle,
}: { layout: Layout; inBundle: boolean; selecting: boolean; syncing: boolean; onRefresh: () => void; ids: number[] }) {
  const { t } = useTranslation();
  const view = useUi((s) => s.view);
  const accountId = useUi((s) => s.accountFilter);
  const count = useUi((s) => s.selection.length);
  const composeWide = useLook((s) => s.composeWide);
  const names = useLook((s) => s.names) && !layout.short;
  const { data: accounts } = useAccounts();
  const account = accounts?.find((a) => a.id === accountId);
  const labelId = useUi((s) => s.labelFilter);
  const folderId = useUi((s) => s.folderFilter);
  const { data: labels } = useLabels();
  const { data: folders } = useFolders(null, folderId != null);
  const tab = useInboxTabs().find((x) => x.active);
  const folder = folders?.find((f) => f.id === folderId);
  // A label or a folder is named by itself; its tab bar names it in the inbox.
  const title = inBundle && tab ? tab.name
    : view !== "inbox" && labelId != null ? labels?.find((l) => l.id === labelId)?.name
    : view !== "inbox" && folder ? folderLeafName(folder)
    : undefined;
  const openSheet = useMobile((s) => s.openSheet);
  const style: CSSProperties = { paddingTop: `calc(var(--safe-top) + ${layout.short ? 4 : 8}px)`, paddingRight: "calc(var(--safe-right) + var(--beside) + 12px)", paddingBottom: "calc(4px + var(--under))" };

  if (selecting) {
    return (
      <header className="flex shrink-0 items-center gap-2 bg-chosen px-3" style={style}>
        <IconButton icon={X} label={t("mobile:clearSelection")} onClick={() => useUi.getState().clearSelection()} />
        <h1 className="min-w-0 flex-1 truncate text-lg font-medium">{t("mobile:selected", { count })}</h1>
        <IconButton icon={CheckCheck} label={t("mobile:selectAll")} onClick={() => useUi.getState().setSelection(ids)} />
      </header>
    );
  }
  return (
    <header className="@container flex shrink-0 items-center gap-2 px-3" style={style}>
      {inBundle && <IconButton icon={ArrowLeft} label={t("mobile:back")} onClick={() => showInboxTab({ splitId: SPLIT_IMPORTANT })} />}
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => openSheet({ kind: "mailboxes" }, "list")}
        className="-ml-1 flex min-h-11 min-w-0 items-center gap-1.5 rounded-xl px-2 text-ink active:bg-bg2 over:bg-bg2"
      >
        <h1 className={cx("min-w-0 truncate font-display font-medium tracking-tight", layout.short ? "text-lg" : "text-xl")}>{title ?? t(`common:view.${view}`)}</h1>
        <ChevronDown size={18} strokeWidth={1.75} className="mt-0.5 shrink-0 text-muted" aria-hidden />
      </button>
      <span className="flex-1" />
      <Button
        variant="ghost"
        aria-label={t(syncing ? "mobile:refreshing" : "mobile:refresh")}
        title={t("mobile:refresh")}
        aria-disabled={syncing || undefined}
        onClick={() => !syncing && onRefresh()}
        className="w-10 rounded-full! p-0!"
      >
        <RefreshCw size={20} strokeWidth={1.75} aria-hidden style={syncing ? { animation: "spin 900ms linear infinite" } : undefined} />
      </Button>
      {/* Beside the rail there is room up here; phones have the pen in the bottom bar. */}
      {composeWide === "header" && layout.nav !== "bottom" && layout.posture !== "tabletop" && (
        <MainButton icon={PenLine} label={t("mobile:compose")} names={names} onClick={() => newMessage()} />
      )}
      <Button
        variant="ghost"
        aria-haspopup="dialog"
        aria-label={t("mobile:account")}
        title={account ? accountLabel(account) : t("common:topbar.allAccounts")}
        onClick={() => openSheet({ kind: "account" }, "list")}
        className="w-10 rounded-full! p-0!"
      >
        <Avatar person={{ name: (account ?? accounts?.[0])?.displayName ?? null, email: (account ?? accounts?.[0])?.email ?? "" }} size={32} />
      </Button>
    </header>
  );
}

function Tabs({ layout }: { layout: Layout }) {
  const { t } = useTranslation();
  const all = useInboxTabs();
  const tabs = useVisibleInboxTabs(all, useUi((s) => s.accountFilter), all.find((x) => x.active)?.key ?? null);
  return (
    <div
      className={cx("shrink-0 px-3", layout.short ? "pb-1" : "pb-2")}
      // A long press or the right button. Without a server the phone has no choice of its own.
      onContextMenu={(e) => {
        const tab = tabs.find((x) => x.key === (e.target as HTMLElement).closest("[data-value]")?.getAttribute("data-value"));
        if (!tab || tab.folderId != null || !HOLDS || !serverClient()) return;
        e.preventDefault();
        openPanel("tab", tab.name, <NotifyOnPhone tab={tabRoute(tab)} />, "list");
      }}
    >
      <SegmentedControl
        className="inbox-tabs"
        label={t("mobile:tabs")}
        arrowKeys="horizontal"
        value={tabs.find((x) => x.active)?.key ?? ""}
        onValueChange={(key) => showInboxTab(tabs.find((x) => x.key === key)!)}
        options={tabs.map((tab) => ({
          value: tab.key,
          label: tab.name,
          icon: tab.color ? <span className="size-2 shrink-0 rounded-full" style={{ background: tab.color }} aria-hidden /> : undefined,
          accessory: tab.count ? <span className={cx("tabular-nums", !tab.active && "text-muted")}>{tab.count}</span> : undefined,
        }))}
      />
    </div>
  );
}

function InboxDeck({ selecting, actions }: { selecting: boolean; actions: Record<string, ThreadAction> }) {
  const { t } = useTranslation();
  const view = useUi((s) => s.view);
  const tabs = useInboxTabs();
  if (selecting) {
    return (
      <div className="grid h-full auto-rows-fr grid-cols-3 gap-2 p-3">
        {["archive", "snooze", "trash", "read", "move", "label"].map((id) => <DeckButton key={id} action={actions[id]} />)}
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col gap-3 p-3">
      {view === "inbox" && (
        <div role="tablist" aria-label={t("mobile:tabs")} className="scroll grid min-h-0 flex-1 auto-rows-[minmax(3.5rem,1fr)] grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2">
          {tabs.map((tab) => (
            <Button
              key={tab.key}
              variant="secondary"
              role="tab"
              aria-selected={tab.active}
              onClick={() => showInboxTab(tab)}
              className={cx("h-full", tab.active && "border-accent! bg-chosen!")}
            >
              {tab.color && <span className="size-2 shrink-0 rounded-full" style={{ background: tab.color }} aria-hidden />}
              {tab.name}
              {!!tab.count && <span className="text-muted tabular-nums">{tab.count}</span>}
            </Button>
          ))}
        </div>
      )}
      <TextButton primary className="h-14" onClick={newMessage}>
        <PenLine size={22} aria-hidden />
        {t("mobile:compose")}
      </TextButton>
    </div>
  );
}

interface RowProps {
  thread: ThreadSummary;
  self: Set<string>;
  swipe: { left: SwipeAction; right: SwipeAction };
  look: RowLook;
  account?: AccountMark;
  labelMap: ReadonlyMap<number, RowLabel> | null;
  /** Opens its height on arrival. */
  grow: boolean;
  selecting: boolean;
  selected: boolean;
  /** Shown in the reader beside the list. */
  current: boolean;
  cursor: boolean;
}

function rowActions(action: SwipeAction, id: number): RowAction[] {
  const target = swipeTarget(action, id);
  if (!target) return [];
  const leaves = target.id === "archive" || target.id === "trash";
  return [{
    label: target.label,
    icon: <target.icon strokeWidth={1.75} />,
    tone: target.id === "trash" ? "danger" : target.id === "archive" ? "accent" : "neutral",
    onSelect: target.run,
    keepRow: !leaves,
  }];
}

const Row = memo(function Row({ thread, self, swipe, look, account, labelMap, grow, selecting, selected, current, cursor }: RowProps) {
  const { t } = useTranslation();
  const still = useReducedMotion();
  const unread = thread.unreadCount > 0;
  const who = thread.participants.find((p) => !self.has(p.email.toLowerCase())) ?? thread.participants[0] ?? EMPTY;
  const name = participantSummary(thread.participants, self) || addressName(who);
  const id = thread.id;
  const actions = threadActions([id], "list");
  const size = pictureSize(look);
  const finger = useRef(false);
  // A finger opens the email from its picture too: holding it is what selects.
  const pressPicture = () => {
    if (finger.current && look.pictures && useUi.getState().selection.length === 0) void openRow(id);
    else useUi.getState().toggleSelect(id);
  };
  const menu = (x: number, y: number) => useMobile.getState().openSheet({ kind: "thread", ids: [id], at: { x, y } }, "list");
  const labels = rowLabels(thread.labels, labelMap);
  const spoken = [
    unread && t("mobile:unreadMark"), name, displaySubject(thread.subject) || t("thread:noSubject"),
    relativeTime(thread.lastMessageAt), thread.isStarred && t("mobile:starredMark"), thread.hasAttachments && t("mobile:filesMark"), ...labels.map((l) => l.name), account?.name,
  ].filter(Boolean).join(", ");

  return (
    <SwipeActionsRow leading={rowActions(swipe.right, id)} trailing={rowActions(swipe.left, id)} disabled={selecting} grow={grow} onLongPress={() => selectByTouch(id)}>
      <div
        data-thread={id}
        data-thread-row={id}
        className={cx("group relative flex items-stretch", selected || current ? "bg-chosen" : "over:bg-over", cursor && "keys:shadow-[inset_3px_0_0_var(--accent)]")}
        onContextMenu={(e) => {
          e.preventDefault();
          menu(e.clientX, e.clientY);
        }}
        onPointerEnter={(e) => e.pointerType === "mouse" && void prefetchThread(id)}
      >
        {account?.as === "stripe" && <span aria-hidden className="absolute inset-y-1.5 left-0 w-0.75 rounded-full" style={{ background: account.color }} />}
        {/* The dot has a gutter of its own, clear of the avatar. */}
        {unread && <span aria-hidden className="absolute top-1/2 left-1.5 -mt-1 size-2 rounded-full bg-accent" />}
        <button
          type="button"
          aria-pressed={selected}
          aria-label={t(selected ? "mobile:deselect" : "mobile:select", { name })}
          onPointerDown={(e) => { finger.current = e.pointerType !== "mouse"; }}
          onClick={pressPicture}
          className={cx("grid w-(--picture-column) shrink-0 items-center justify-end", look.density === "compact" || !look.pictures ? "pr-2.5" : "pr-3")}
        >
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span
              key={selected ? "on" : selecting || !look.pictures ? "off" : "face"}
              className="grid"
              initial={{ opacity: 0, scale: still ? 1 : 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, transition: { duration: motionTokens.duration.instant } }}
              transition={still ? { duration: 0 } : motionTokens.spring.snappy}
            >
              {selected ? (
                <span className="grid place-items-center rounded-full bg-accent text-on-accent" style={{ width: rem(size), height: rem(size) }}><Check size={size / 2 + 2} strokeWidth={2} aria-hidden /></span>
              ) : selecting || !look.pictures ? (
                <span className="rounded-full border-2 border-line-strong" style={{ width: rem(size), height: rem(size) }} />
              ) : (
                <span className="grid rounded-full" style={account?.as === "ring" ? { boxShadow: `0 0 0 2px var(--surface), 0 0 0 4px ${account.color}` } : undefined} title={account?.as === "ring" ? account.name : undefined}>
                  <Avatar person={who} size={size} />
                </span>
              )}
            </motion.span>
          </AnimatePresence>
        </button>
        <button
          type="button"
          aria-label={spoken}
          aria-current={current || undefined}
          onClick={(e) => {
            const ui = useUi.getState();
            if (e.shiftKey) ui.selectRange(id, true);
            else if (ui.selection.length > 0 || e.metaKey || e.ctrlKey) ui.toggleSelect(id);
            else void openRow(id);
          }}
          className={cx("min-w-0 flex-1 pr-4 text-left", look.density === "compact" ? "py-1.5" : "py-3")}
        >
          <RowText
            look={look}
            name={name}
            count={thread.messageCount}
            unread={unread}
            time={relativeTime(thread.lastMessageAt)}
            subject={displaySubject(thread.subject) || t("thread:noSubject")}
            snippet={thread.snippet}
            files={thread.hasAttachments}
            starred={thread.isStarred}
            account={account}
            labels={labels}
            hover={!selecting}
          />
        </button>
        {/* With a mouse there is no swipe: the same actions appear on hover. */}
        {!selecting && (
          <div data-row-actions className={cx("absolute right-3 hidden mouse:group-hover:flex", look.density === "compact" ? "top-1" : "top-2.5")}>
            {[actions.archive, actions.snooze, actions.trash].map((a) => (
              <button key={a.id} type="button" tabIndex={-1} aria-label={a.label} title={a.label} onClick={a.run} className="grid size-7 place-items-center rounded-lg text-soft over:bg-bg3 over:text-ink">
                <a.icon size={18} strokeWidth={1.75} aria-hidden />
              </button>
            ))}
            <button
              type="button"
              tabIndex={-1}
              aria-label={t("mobile:more")}
              title={t("mobile:more")}
              onClick={(e) => menu(e.clientX, e.clientY)}
              className="grid size-7 place-items-center rounded-lg text-soft over:bg-bg3 over:text-ink"
            >
              <MoreHorizontal size={18} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
        )}
      </div>
    </SwipeActionsRow>
  );
});

const EMPTY: Address = { name: null, email: "" };

function LoadMore({ more, onMore }: { more: boolean; onMore: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const latest = useRef(onMore);
  latest.current = onMore;
  useEffect(() => {
    if (!more) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && latest.current(), { rootMargin: "600px" });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, [more]);
  return <div ref={ref} className="h-px" />;
}
