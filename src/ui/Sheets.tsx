import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Archive, BellOff, CalendarClock, CalendarDays, Clock, Command, FileText, Folder, Inbox, KeyRound, Mails, Moon, OctagonAlert, Pin, Send, SendHorizontal, Sparkles,
  Star, Sun, Sunrise, Trash2, UserPlus,
} from "lucide-react";
import type { Settings, View } from "@core/ipc/types";
import { parseNaturalTime, snoozePresets, type SnoozePreset } from "@core/lib/snooze";
import { accountLabel } from "@core/lib/format";
import { useAccounts, useFolders, useLabels, useUnreadCounts } from "@core/queries/hooks";
import { updateSettings } from "@core/queries/settings";
import { useUi } from "@core/stores/ui";
import i18n from "@core/i18n";
import { Button } from "@kit/button/button";
import { Calendar } from "@kit/calendar/calendar";
import SegmentedControl from "@kit/segmented-control/segmented-control";
import { Select } from "@kit/select/select";
import { TimePicker } from "@kit/time-picker/time-picker";
import { BottomSheet } from "../kit/bottom-sheet/bottom-sheet";
import { PointerMenu } from "../kit/pointer-menu/pointer-menu";
import { act, copyLatestCode, menuFor } from "../state/actions";
import { useLook } from "../state/look";
import { SWIPE_ACTIONS, useMobile, type PaneId, type SheetState, type SwipeAction, type Tab } from "../state/mobile";
import type { Rect } from "../layout/layout";
import { simulateFold, SIMULATIONS, simulationOf, useFold, type Simulation } from "../layout/posture";
import { clock12, dayAndTime, soonLabel } from "../lib/when";
import { Avatar } from "./basics";
import { NAV_ICONS } from "./Nav";
import { ActionRows, SheetRow } from "./Sheet";
import { folderLeafName, isUserFolder } from "@core/lib/folders";

type Shown = SheetState & { from: PaneId };

export function Sheets({ regionFor }: { regionFor: (from: PaneId) => Rect }) {
  const { t } = useTranslation("mobile");
  const sheet = useMobile((s) => s.sheet);
  const close = useMobile((s) => s.closeSheet);
  // What it showed stays in place while it slides away.
  const last = useRef<Shown | null>(null);
  const menu = sheet?.kind === "thread" && sheet.at ? { at: sheet.at, groups: menuFor(sheet.ids, sheet.from) } : null;
  if (sheet && !menu) last.current = sheet;
  const shown = last.current;
  const titles: Partial<Record<SheetState["kind"], string>> = { snooze: t("snoozeTitle"), sendLater: t("sendLaterTitle"), thread: t("more"), mailboxes: t("mailboxes"), account: t("account") };
  return (
    <>
      {menu && (
        <PointerMenu
          at={menu.at}
          label={t("more")}
          onClose={close}
          groups={menu.groups.map((group) => group.map((a) => ({
            id: a.id, label: a.label, icon: <a.icon size={18} strokeWidth={1.75} />, destructive: a.danger, onSelect: a.run,
          })))}
        />
      )}
      {shown && (
        <BottomSheet title={(shown.kind === "panel" || shown.kind === "sendLater" ? shown.title : null) ?? titles[shown.kind]!} region={regionFor(shown.from)} open={!!sheet && !menu} onOpenChange={(open) => !open && close()}>
          <Body key={shown.kind === "panel" ? shown.id : shown.kind} sheet={shown} />
        </BottomSheet>
      )}
    </>
  );
}

function Body({ sheet }: { sheet: Shown }) {
  const close = useMobile((s) => s.closeSheet);
  switch (sheet.kind) {
    case "snooze":
      return (
        <PickTime
          presets={snoozePresets()}
          onPick={(at, label) => {
            close();
            act("snooze", sheet.ids, { wakeAt: at }, i18n.t("mobile:snoozedUntil", { when: label }));
          }}
        />
      );
    case "sendLater":
      return (
        <>
          <PickTime
            presets={sheet.remind ? snoozePresets() : sendPresets()}
            onPick={(at) => {
              close();
              sheet.onPick(at);
            }}
          />
          {sheet.extra}
        </>
      );
    case "thread":
      return <ActionRows groups={menuFor(sheet.ids, sheet.from)} />;
    case "panel":
      return sheet.body;
    case "mailboxes":
      return <Mailboxes onPick={close} />;
    case "account":
      return <Account onLeave={close} />;
  }
}

/** Working hours for mail people receive, not the reminder times of snooze. */
function sendPresets(): SnoozePreset[] {
  const seen = new Set<number>();
  return ["later today", "tonight", "tomorrow 8am", "monday 8am"].flatMap((q) => {
    const parsed = parseNaturalTime(q);
    if (!parsed || seen.has(parsed.at)) return [];
    seen.add(parsed.at);
    const name = q === "monday 8am" ? "next week" : q.replace(" 8am", "");
    return [{ ...parsed, name: i18n.t(`common:snoozePreset.${name}`) }];
  });
}

const PRESET_ICONS = [Clock, Moon, Sunrise, Sun, CalendarDays];

function PickTime({ presets, onPick }: { presets: SnoozePreset[]; onPick: (at: number, label: string) => void }) {
  const { t } = useTranslation("mobile");
  const [day, setDay] = useState<Date | null>(null);
  const [time, setTime] = useState("09:00");
  if (day) {
    const [h, m] = time.split(":").map(Number);
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
    const label = dayAndTime(at);
    const past = at.getTime() <= Date.now();
    return (
      <div className="flex flex-col gap-4">
        <TimePicker label={t("time")} value={time} onChange={setTime} format={clock12() ? "12h" : "24h"} />
        <Calendar className="w-full!" value={day} onChange={setDay} minDate={new Date()} locale={i18n.language} />
        {past && <p role="alert" className="text-sm text-danger">{t("pastTime")}</p>}
        <Button variant="primary" size="lg" disabled={past} onClick={() => onPick(at.getTime(), label)}>{label}</Button>
      </div>
    );
  }
  return (
    <>
      {presets.map((p, i) => {
        const Icon = PRESET_ICONS[Math.min(i, PRESET_ICONS.length - 1)];
        return <SheetRow key={p.at} icon={<Icon size={22} strokeWidth={1.75} />} label={p.name} detail={soonLabel(p.at)} onClick={() => onPick(p.at, soonLabel(p.at))} />;
      })}
      <SheetRow
        icon={<CalendarClock size={22} strokeWidth={1.75} />}
        label={t("pickTime")}
        onClick={() => setDay(new Date(parseNaturalTime("tomorrow 9am")!.at))}
      />
    </>
  );
}

const BOXES: [View, typeof Inbox][] = [
  ["inbox", Inbox], ["starred", Star], ["snoozed", Clock], ["aside", Pin], ["drafts", FileText], ["outbox", SendHorizontal], ["sent", Send],
  ["done", Archive], ["all", Mails], ["spam", OctagonAlert], ["trash", Trash2],
];

const Heading = ({ children }: { children: string }) => <h3 className="pt-5 pb-1 text-sm font-medium text-muted">{children}</h3>;

function Mailboxes({ onPick }: { onPick: () => void }) {
  const { t } = useTranslation();
  const view = useUi((s) => s.view);
  const account = useUi((s) => s.accountFilter);
  const label = useUi((s) => s.labelFilter);
  const folder = useUi((s) => s.folderFilter);
  const { data: counts } = useUnreadCounts(account);
  const { data: labels = [] } = useLabels();
  const { data: folders = [] } = useFolders(account);
  const { data: accounts = [] } = useAccounts();
  const own = folders.filter(isUserFolder).sort((a, b) => a.displayName.localeCompare(b.displayName));
  // Label tabs of the inbox set the label filter too; there the inbox is what is open.
  const plain = view === "inbox" || (label == null && folder == null);
  const go = (run: () => void) => () => {
    onPick();
    useMobile.getState().setTab("mail");
    run();
  };
  return (
    <>
      {BOXES.map(([id, Icon]) => {
        const n = id === "inbox" ? counts?.inbox : counts?.views[id];
        return (
          <SheetRow
            key={id}
            icon={<Icon size={22} strokeWidth={1.75} />}
            label={t(`common:view.${id}`)}
            detail={n ? String(n) : undefined}
            active={plain && view === id}
            onClick={go(() => {
              // The outbox is a screen of its own.
              if (id === "outbox") useMobile.getState().setTab("outbox");
              else useUi.getState().setView(id);
            })}
          />
        );
      })}
      <SheetRow icon={<BellOff size={22} strokeWidth={1.75} />} label={t("inbox:subscriptions.title")} onClick={go(() => useMobile.getState().setTab("subscriptions"))} />
      {labels.length > 0 && <Heading>{t("common:label.title")}</Heading>}
      {labels.map((l) => (
        <SheetRow
          key={l.id}
          icon={<span className="size-3 rounded-full" style={{ background: l.color }} />}
          label={l.name}
          active={!plain && label === l.id}
          onClick={go(() => useUi.getState().selectLabel(l.id))}
        />
      ))}
      {own.length > 0 && <Heading>{t("mobile:folders")}</Heading>}
      {own.map((f) => (
        <SheetRow
          key={f.id}
          icon={<Folder size={22} strokeWidth={1.75} />}
          label={folderLeafName(f)}
          // The path, and whose it is when more than one account is shown.
          note={[f.displayName !== folderLeafName(f) && f.displayName, account == null && accounts.length > 1 && accounts.find((a) => a.id === f.accountId)?.email].filter(Boolean).join(", ") || undefined}
          active={!plain && folder === f.id}
          onClick={go(() => useUi.getState().selectFolder(f.id))}
        />
      ))}
    </>
  );
}

function Account({ onLeave }: { onLeave: () => void }) {
  const { t } = useTranslation();
  const { data: accounts } = useAccounts();
  const current = useUi((s) => s.accountFilter);
  const theme = useUi((s) => s.theme);
  const swipe = useMobile((s) => s.swipe);
  const hidden = useLook((s) => s.hidden);
  const fold = simulationOf(useFold());
  const pick = (id: number | null) => useUi.getState().setAccountFilter(id);
  const go = (tab: Tab) => {
    onLeave();
    useMobile.getState().setTab(tab);
  };
  const names = { archive: t("mobile:archive"), snooze: t("mobile:snooze"), trash: t("mobile:delete"), toggleRead: t("mobile:read"), none: t("mobile:noAction") };
  return (
    <>
      {accounts && accounts.length > 1 && (
        <SheetRow icon={<Inbox size={22} strokeWidth={1.75} />} label={t("common:topbar.allAccounts")} active={current == null} onClick={() => pick(null)} />
      )}
      {accounts?.map((a) => (
        <SheetRow
          key={a.id}
          icon={<Avatar person={{ name: a.displayName, email: a.email }} size={28} />}
          label={accountLabel(a)}
          note={a.email}
          active={current === a.id}
          onClick={() => pick(a.id)}
        />
      ))}
      <hr className="my-2 border-line" />
      {/* Taken out of the bar, still one tap away. */}
      {hidden.map((id) => {
        const Icon = NAV_ICONS[id];
        return <SheetRow key={id} icon={<Icon size={22} strokeWidth={1.75} />} label={t(`mobile:nav.${id}`)} onClick={() => go(id)} />;
      })}
      <SheetRow icon={<Sparkles size={22} strokeWidth={1.75} />} label={t("mobile:nav.assistant")} onClick={() => go("assistant")} />
      <SheetRow
        icon={<KeyRound size={22} strokeWidth={1.75} />}
        label={t("mobile:copyCode")}
        onClick={() => {
          onLeave();
          void copyLatestCode();
        }}
      />
      <SheetRow
        icon={<Command size={22} strokeWidth={1.75} />}
        label={t("mobile:commands")}
        onClick={() => {
          onLeave();
          useUi.getState().set({ paletteOpen: true });
        }}
      />
      {import.meta.env.VITE_MOCK && (
        <SheetRow icon={<UserPlus size={22} strokeWidth={1.75} />} label={t("mobile:previewSetup")} onClick={() => go("onboarding")} />
      )}
      <hr className="my-2 border-line" />
      <div className="flex flex-col gap-4 pt-2">
        <Choice<Settings["theme"]>
          label={t("mobile:theme")}
          value={theme}
          options={[["system", t("mobile:themeSystem")], ["snow", t("mobile:themeLight")], ["carbon", t("mobile:themeDark")]]}
          onChange={(next) => {
            useUi.getState().set({ theme: next });
            void updateSettings({ theme: next });
          }}
        />
        <div className="grid grid-cols-2 gap-3">
          {(["right", "left"] as const).map((side) => (
            <Select
              key={side}
              label={t(side === "right" ? "mobile:swipeRight" : "mobile:swipeLeft")}
              value={swipe[side]}
              onValueChange={(next) => useMobile.getState().setSwipe(side, next as SwipeAction)}
              options={SWIPE_ACTIONS.map((a) => ({ value: a, label: names[a] }))}
            />
          ))}
        </div>
        {import.meta.env.DEV && (
          <Select
            label={t("mobile:fold")}
            value={fold}
            onValueChange={(next) => simulateFold(next as Simulation)}
            options={SIMULATIONS.map((kind) => ({ value: kind, label: t(`mobile:foldState.${kind}`) }))}
          />
        )}
      </div>
    </>
  );
}

function Choice<T extends string>({
  label, value, options, onChange,
}: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium" aria-hidden>{label}</p>
      <SegmentedControl
        fullWidth
        label={label}
        value={value}
        options={options.map(([id, name]) => ({ value: id, label: name }))}
        onValueChange={(next) => onChange(next as T)}
      />
    </div>
  );
}
