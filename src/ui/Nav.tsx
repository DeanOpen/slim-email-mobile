import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { motion, useReducedMotion } from "motion/react";
import { useShallow } from "zustand/react/shallow";
import { CalendarDays, CalendarRange, Check, ChevronUp, Columns3, List, Mail, PenLine, Plus, Search, Settings, Square, type LucideIcon } from "lucide-react";
import { useUnreadCounts } from "@core/queries/hooks";
import { useUi } from "@core/stores/ui";
import { motionTokens } from "@kit/lib/motion-tokens";
import { LiquidTabBar } from "../kit/liquid-tab-bar/liquid-tab-bar";
import { PointerMenu } from "../kit/pointer-menu/pointer-menu";
import type { Layout, Rect } from "../layout/layout";
import { useCalendarView, type CalendarMode } from "../state/calendarView";
import { controls } from "../state/controls";
import { newMessage } from "../state/actions";
import { shownNav, useLook, type Look, type NavItem } from "../state/look";
import { useMobile, type Tab } from "../state/mobile";
import { cx, IconButton, Logo } from "./basics";

export const NAV_ICONS: Record<NavItem, LucideIcon> = { mail: Mail, search: Search, calendar: CalendarDays, settings: Settings };

const VIEW_ICONS: Record<CalendarMode, LucideIcon> = { agenda: List, day: Square, week: Columns3, month: CalendarRange };

/** Down one edge New email is a round button under the tabs, while the list has the window to itself. */
export const penBelow = (look: Pick<Look, "composePhone">, layout: Layout, tab: Tab) =>
  !!layout.side && layout.panes === 1 && look.composePhone === "bar" && tab !== "onboarding" || !!layout.side && layout.panes === 1 && tab === "calendar";
const SIDE_TAB = 48;
/** The tabs with the space around them: `.side-nav` in app.css. */
export const sideNavHeight = (tabs: number, pen: boolean) => tabs * SIDE_TAB + 4 + 8 + 20 + (pen ? 60 : 0);

export function Nav({ rect, layout, hidden, floats }: { rect: Rect; layout: Layout; hidden: boolean; /** Over the screen, which shows and answers around it. */ floats?: boolean }) {
  const { t } = useTranslation("mobile");
  const tab = useMobile((s) => s.tab);
  const setTab = useMobile((s) => s.setTab);
  const account = useUi((s) => s.accountFilter);
  const unread = useUnreadCounts(account).data?.inbox ?? 0;
  const still = useReducedMotion();
  const look = useLook(useShallow((s) => ({ nav: s.nav, hidden: s.hidden, composeWide: s.composeWide, composePhone: s.composePhone, names: s.names })));
  const named = look.names && !layout.short;
  const bottom = layout.nav === "bottom" || layout.posture === "tabletop";
  const view = useCalendarView();
  const [views, setViews] = useState<{ x: number; y: number; up: true } | null>(null);
  // The press that closes the menu is also a tap on the tab.
  const closed = useRef(0);
  const shown = tab === "calendar" ? view.mode : null;
  const tabs = useMemo(
    () => shownNav(look).map((id) => {
      const Icon = NAV_ICONS[id];
      return {
        value: id,
        label: t(`nav.${id}`),
        icon: <Icon aria-hidden />,
        badge: id === "mail" ? unread : undefined,
        badgeLabel: t("unreadCount", { count: unread }),
        ...(id === "calendar" && shown && {
          label: t(`calendarScreen.${shown}`),
          more: {
            mark: <ChevronUp aria-hidden />,
            spoken: `${t("nav.calendar")}, ${t(`calendarScreen.${shown}`)}`,
            open: (el: HTMLElement) => {
              if (performance.now() - closed.current < 400) return;
              const r = el.getBoundingClientRect();
              setViews({ x: r.left, y: r.top - 12, up: true });
            },
          },
        }),
      };
    }),
    [t, unread, look, shown],
  );
  const place = { left: rect.x, top: rect.y, width: rect.width, height: rect.height };

  const compose = () => {
    setTab("mail");
    newMessage();
  };

  if (layout.side) {
    return (
      <nav aria-label={t("nav.label")} inert={hidden} data-edge={rect.x > 0 ? "right" : "left"} className={cx("side-nav absolute", hidden && "invisible")} style={place}>
        <div className="side-group">
          {tabs.map((item) => {
            const on = tab === item.value;
            return (
              <button
                key={item.value}
                type="button"
                aria-current={on ? "page" : undefined}
                aria-label={item.badge ? `${item.label}, ${item.badgeLabel}` : item.label}
                title={item.label}
                onClick={() => setTab(item.value as Tab)}
                className={cx("relative isolate grid h-12 w-13 place-items-center [&_svg]:size-[22px] [&_svg]:stroke-[1.75]", on ? "text-ink" : "text-soft over:text-ink")}
              >
                {on && (
                  <motion.span
                    layoutId="side-lens"
                    className="absolute inset-0 -z-10 rounded-full bg-[color-mix(in_oklab,var(--accent)_24%,var(--surface))]"
                    transition={still ? { duration: 0 } : motionTokens.spring.morph}
                  />
                )}
                {item.icon}
                {!!item.badge && (
                  <span className="absolute -top-0.5 left-[28px] grid h-[18px] min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[0.75rem] leading-none text-on-accent tabular-nums">
                    {item.badge > 99 ? "99+" : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {penBelow(look, layout, tab) && (tab === "calendar"
          ? <IconButton icon={Plus} label={t("calendarScreen.newEvent")} variant="primary" className="h-13 w-13! rounded-full!" onClick={() => controls.calendar?.add()} />
          : <IconButton icon={PenLine} label={t("compose")} variant="primary" className="h-13 w-13! rounded-full!" onClick={compose} />)}
      </nav>
    );
  }
  if (bottom) {
    return (
      <nav aria-label={t("nav.label")} inert={hidden} className={cx("absolute flex items-center justify-center gap-3", floats ? "pointer-events-none *:pointer-events-auto *:shadow-float" : "bg-bg1", hidden && "invisible")} style={{ ...place, paddingBottom: "var(--safe-bottom)" }}>
        <LiquidTabBar label={t("nav.label")} tabs={tabs} value={tab} slot={rect.width < 380 ? 48 : rect.width < 430 ? 52 : 60} bare={rect.width < 360} onValueChange={(next) => setTab(next as Tab)} />
        {/* Beside the tabs, so it takes no more of the list than they do.
            Calendar has its own main button, New event. */}
        {look.composePhone === "bar" && layout.posture !== "tabletop" && tab !== "calendar" && <IconButton icon={PenLine} label={t("compose")} variant="primary" className="h-12 w-12!" style={{ borderRadius: "1rem" }} onClick={compose} />}
        {shown && <IconButton icon={Plus} label={t("calendarScreen.newEvent")} variant="primary" className="h-12 w-12!" style={{ borderRadius: "1rem" }} aria-haspopup="dialog" onClick={() => controls.calendar?.add()} />}
        {views && view.mode && (
          <PointerMenu
            at={views}
            label={t("calendarScreen.views")}
            groups={[view.modes.map((m) => {
              const Icon = m === view.mode ? Check : VIEW_ICONS[m];
              return { id: m, label: t(`calendarScreen.${m}`), icon: <Icon size={18} strokeWidth={1.75} />, onSelect: () => controls.calendar?.view(m) };
            })]}
            onClose={() => {
              closed.current = performance.now();
              setViews(null);
            }}
          />
        )}
      </nav>
    );
  }
  return (
    <nav
      aria-label={t("nav.label")}
      inert={hidden}
      className="scroll absolute flex flex-col items-center gap-1 border-r border-line-soft bg-bg0"
      style={{ ...place, paddingLeft: "var(--safe-left)", paddingTop: `calc(var(--safe-top) + ${layout.short ? 6 : 12}px)`, paddingBottom: "var(--safe-bottom)" }}
    >
      <Logo size={32} label className={cx(layout.short ? "my-1.5" : look.composeWide === "rail" ? "mt-1 mb-3" : "mt-1 mb-4")} />
      {look.composeWide === "rail" && (
        <IconButton icon={PenLine} label={t("compose")} variant="primary" style={{ borderRadius: "var(--radius-control)" }} className={layout.short ? "my-1" : "mb-3"} onClick={compose} />
      )}
      {tabs.map((item) => {
        const on = tab === item.value;
        return (
          <button
            key={item.value}
            type="button"
            aria-current={on ? "page" : undefined}
            aria-label={item.badge ? `${item.label}, ${item.badgeLabel}` : item.label}
            title={item.label}
            onClick={() => setTab(item.value as Tab)}
            className={cx("flex shrink-0 flex-col items-center justify-center gap-1 rounded-2xl text-xs font-medium", named ? "min-h-16 w-18" : layout.short ? "h-12 w-[60px]" : "h-14 w-[60px]", on ? "text-ink" : "text-soft over:text-ink")}
          >
            <span className={cx("relative isolate grid place-items-center [&_svg]:size-[24px] [&_svg]:stroke-[1.75] [&_svg]:[zoom:1]", named ? "h-8 w-14" : "h-11 w-[60px]")}>
              {on && (
                <motion.span
                  layoutId="rail-lens"
                  className="absolute inset-0 -z-10 rounded-full bg-[color-mix(in_oklab,var(--accent)_24%,var(--surface))]"
                  transition={still ? { duration: 0 } : motionTokens.spring.morph}
                />
              )}
              {item.icon}
              {!!item.badge && (
                <span className="absolute -top-0.5 left-[34px] grid h-[18px] min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[0.75rem] leading-none text-on-accent tabular-nums">
                  {item.badge > 99 ? "99+" : item.badge}
                </span>
              )}
            </span>
            {named && item.label}
          </button>
        );
      })}
    </nav>
  );
}
