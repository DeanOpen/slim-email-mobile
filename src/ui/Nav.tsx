import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { motion, useReducedMotion } from "motion/react";
import { useShallow } from "zustand/react/shallow";
import { CalendarDays, Mail, PenLine, Search, Settings, type LucideIcon } from "lucide-react";
import { useUnreadCounts } from "@core/queries/hooks";
import { useUi } from "@core/stores/ui";
import { motionTokens } from "@kit/lib/motion-tokens";
import { LiquidTabBar } from "../kit/liquid-tab-bar/liquid-tab-bar";
import type { Layout, Rect } from "../layout/layout";
import { newMessage } from "../state/actions";
import { shownNav, useLook, type NavItem } from "../state/look";
import { useMobile, type Tab } from "../state/mobile";
import { cx, IconButton } from "./basics";

export const NAV_ICONS: Record<NavItem, LucideIcon> = { mail: Mail, search: Search, calendar: CalendarDays, settings: Settings };

export function Nav({ rect, layout, hidden }: { rect: Rect; layout: Layout; hidden: boolean }) {
  const { t } = useTranslation("mobile");
  const tab = useMobile((s) => s.tab);
  const setTab = useMobile((s) => s.setTab);
  const account = useUi((s) => s.accountFilter);
  const unread = useUnreadCounts(account).data?.inbox ?? 0;
  const still = useReducedMotion();
  const look = useLook(useShallow((s) => ({ nav: s.nav, hidden: s.hidden, composeWide: s.composeWide, composePhone: s.composePhone })));
  const bottom = layout.nav === "bottom" || layout.posture === "tabletop";
  const tabs = useMemo(
    () => shownNav(look).map((id) => {
      const Icon = NAV_ICONS[id];
      return {
        value: id,
        label: t(`nav.${id}`),
        icon: <Icon aria-hidden />,
        badge: id === "mail" ? unread : undefined,
        badgeLabel: t("unreadCount", { count: unread }),
      };
    }),
    [t, unread, look],
  );
  const place = { left: rect.x, top: rect.y, width: rect.width, height: rect.height };

  const compose = () => {
    setTab("mail");
    newMessage();
  };

  if (bottom) {
    return (
      <nav aria-label={t("nav.label")} inert={hidden} className={cx("absolute flex items-center justify-center gap-3 bg-bg1", hidden && "invisible")} style={{ ...place, paddingBottom: "var(--safe-bottom)" }}>
        <LiquidTabBar label={t("nav.label")} tabs={tabs} value={tab} slot={rect.width < 380 ? 48 : rect.width < 430 ? 52 : 60} onValueChange={(next) => setTab(next as Tab)} />
        {/* In the bar, not over the list: it never hides a line of mail.
            Calendar has its own main button, New event. */}
        {look.composePhone === "bar" && layout.posture !== "tabletop" && tab !== "calendar" && <IconButton icon={PenLine} label={t("compose")} variant="primary" className="h-12 w-12!" style={{ borderRadius: "1rem" }} onClick={compose} />}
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
      <img src="/logo.svg" alt="Slim Email" width={32} height={32} draggable={false} className={cx("shrink-0", layout.short ? "my-1.5" : look.composeWide === "rail" ? "mt-1 mb-3" : "mt-1 mb-5")} />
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
            title={layout.short ? item.label : undefined}
            onClick={() => setTab(item.value as Tab)}
            className={cx("flex w-18 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl text-xs font-medium", layout.short ? "h-12" : "h-16", on ? "text-ink" : "text-soft over:text-ink")}
          >
            <span className="relative isolate grid h-8 w-14 place-items-center [&_svg]:size-[22px] [&_svg]:stroke-[1.75]">
              {on && (
                <motion.span
                  layoutId="rail-lens"
                  className="absolute inset-0 -z-10 rounded-full bg-[color-mix(in_oklab,var(--accent)_24%,var(--surface))]"
                  transition={still ? { duration: 0 } : motionTokens.spring.morph}
                />
              )}
              {item.icon}
              {!!item.badge && (
                <span className="absolute -top-1 left-8 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[0.75rem] leading-none text-on-accent tabular-nums">
                  {item.badge > 99 ? "99+" : item.badge}
                </span>
              )}
            </span>
            {!layout.short && item.label}
          </button>
        );
      })}
    </nav>
  );
}
