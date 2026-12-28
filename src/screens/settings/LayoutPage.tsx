import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight, MoreHorizontal, PenLine, Reply, type LucideIcon } from "lucide-react";
import { Button } from "@kit/button/button";
import { Switch } from "@kit/switch/switch";
import { useUi } from "@core/stores/ui";
import { isNative } from "../../native";
import { useFold } from "../../layout/posture";
import { ChipGroup } from "../../kit/chip-group/chip-group";
import { ReorderableList } from "../../kit/reorderable-list/reorderable-list";
import { TOOLBAR_ICONS } from "../../state/actions";
import { ALWAYS_SHOWN, resetLook, setLook, shownNav, SIZES, TOOLBAR_ITEMS, useLook, type Look, type NavItem, type ToolbarItem } from "../../state/look";
import { SWIPE_ACTIONS, useMobile, type SwipeAction } from "../../state/mobile";
import { Avatar, cx, Logo, rem } from "../../ui/basics";
import { NAV_ICONS } from "../../ui/Nav";
import { pictureSize, RowText, useRowLook, type RowLook } from "../RowText";
import { css, Group, PickRow, Segmented, ToggleRow } from "./parts";
import own from "./layout.module.css";

const SWIPE_TINT: Record<SwipeAction, string> = {
  archive: "var(--success)", snooze: "var(--warning)", trash: "var(--danger)", toggleRead: "var(--info)", none: "var(--text-muted)",
};

/** Everything here stays on this device and applies at once. */
export function LayoutPage({ short, wide }: { short: boolean; wide: boolean }) {
  const { t } = useTranslation("mobile");
  const look = useLook();
  const row = useRowLook();
  // Nothing to choose on a device without a second screen.
  const folds = useFold().screen !== "single";
  const swipe = useMobile((m) => m.swipe);
  const setSwipe = useMobile((m) => m.setSwipe);
  const swipeName = (a: SwipeAction) => t(`settings.inbox.${a}`);
  const swipes = SWIPE_ACTIONS.map((a): [SwipeAction, string] => [a, swipeName(a)]);

  const reset = () => {
    const undo = resetLook();
    useUi.getState().pushToast({
      kind: "info", message: t("settings.layout.resetDone"), actionLabel: t("undo"), onAction: undo, durationMs: 8000,
    });
  };

  return (
    <>
      <Preview look={look} row={row} start={wide ? "wide" : "phone"} stays={!short} />
      <Group title={t("settings.layout.size")} scope="device">
        <Segmented<`${Look["size"]}`>
          bare
          label={t("settings.layout.size")}
          value={`${look.size}`}
          options={SIZES.map((x) => [`${x}`, `${x}%`])}
          onChange={(size) => setLook({ size: Number(size) as Look["size"] })}
        />
        <ToggleRow label={t("settings.layout.names")} hint={t("settings.layout.namesHint")} on={look.names} onChange={(names) => setLook({ names })} />
      </Group>
      <Group title={t("settings.layout.list")} scope="device">
        <Segmented<Look["density"]>
          label={t("settings.layout.density")}
          value={look.density}
          options={[["comfortable", t("settings.layout.comfortable")], ["compact", t("settings.layout.compact")]]}
          onChange={(density) => setLook({ density })}
        />
        <Segmented<"0" | "1" | "2">
          label={t("settings.layout.lines")}
          value={`${row.lines}`}
          options={[["0", t("settings.layout.noLines")], ["1", "1"], ["2", "2"]]}
          onChange={(lines) => setLook({ lines: Number(lines) as 0 | 1 | 2 })}
        />
        <ToggleRow label={t("settings.layout.pictures")} on={look.pictures} onChange={(pictures) => setLook({ pictures })} />
        <ToggleRow label={t("settings.layout.labels")} on={look.labels} onChange={(labels) => setLook({ labels })} />
      </Group>
      {folds && (
        <Group title={t("settings.layout.unfolded")} scope="device">
          <ToggleRow
            label={t("settings.layout.sideBySide")}
            hint={t("settings.layout.sideBySideHint")}
            on={look.sideBySide}
            onChange={(sideBySide) => setLook({ sideBySide })}
          />
        </Group>
      )}
      <Group title={t("settings.layout.nav")} scope="device" note={t("settings.layout.navHint")}>
        <ReorderableList
          label={t("settings.layout.nav")}
          messages={{
            handle: (name, position, count) => t("settings.layout.handle", { name, position, count }),
            up: (name) => t("settings.layout.up", { name }),
            down: (name) => t("settings.layout.down", { name }),
          }}
          onReorder={(ids) => setLook({ nav: ids as NavItem[] })}
          items={look.nav.map((id) => {
            const Icon = NAV_ICONS[id];
            const fixed = ALWAYS_SHOWN.includes(id);
            const shown = !look.hidden.includes(id);
            return {
              id,
              title: t(`nav.${id}`),
              icon: <Icon size={22} strokeWidth={1.75} />,
              dim: !shown,
              trailing: (
                <Switch
                  aria-label={t("settings.layout.show", { name: t(`nav.${id}`) })}
                  checked={shown}
                  disabled={fixed}
                  onCheckedChange={(on) => setLook({ hidden: on ? look.hidden.filter((x) => x !== id) : [...look.hidden, id] })}
                />
              ),
            };
          })}
        />
      </Group>
      <Group title={t("settings.layout.compose")} scope="device">
        <Segmented<Look["composePhone"]>
          label={t("settings.layout.onPhone")}
          value={look.composePhone}
          options={[["bar", t("settings.layout.bar")], ["floating", t("settings.layout.floating")]]}
          onChange={(composePhone) => setLook({ composePhone })}
        />
        <Segmented<Look["composeWide"]>
          label={t("settings.layout.onWide")}
          value={look.composeWide}
          options={[["header", t("settings.layout.header")], ["rail", t("settings.layout.rail")], ["floating", t("settings.layout.floating")]]}
          onChange={(composeWide) => setLook({ composeWide })}
        />
      </Group>
      <Group title={t("settings.layout.toolbar")} scope="device" note={t("settings.layout.toolbarHint")}>
        <div className={own.chips}>
          <ChipGroup
            multiple
            label={t("settings.layout.toolbar")}
            options={TOOLBAR_ITEMS.map((id) => ({ value: id, label: t(`settings.layout.button.${id}`) }))}
            value={look.toolbar}
            onValueChange={(on) => setLook({ toolbar: TOOLBAR_ITEMS.filter((id) => on.includes(id)) as ToolbarItem[] })}
          />
        </div>
      </Group>
      {isNative && (
        <Group title={t("widgets.title")} scope="device">
          <ToggleRow label={t("widgets.content")} hint={t("widgets.contentHint")} on={look.widgetContent} onChange={(widgetContent) => setLook({ widgetContent })} />
        </Group>
      )}
      <Group title={t("settings.inbox.swipes")} scope="device" note={t("settings.inbox.swipeHint")}>
        <div aria-hidden className={css.swipes}>
          <span style={{ "--tint": SWIPE_TINT[swipe.right] } as CSSProperties}><ArrowRight size={20} strokeWidth={1.75} />{swipeName(swipe.right)}</span>
          <span style={{ "--tint": SWIPE_TINT[swipe.left] } as CSSProperties}>{swipeName(swipe.left)}<ArrowLeft size={20} strokeWidth={1.75} /></span>
        </div>
        <PickRow label={t("settings.inbox.right")} value={swipe.right} options={swipes} onChange={(a) => setSwipe("right", a)} />
        <PickRow label={t("settings.inbox.left")} value={swipe.left} options={swipes} onChange={(a) => setSwipe("left", a)} />
        <ToggleRow label={t("settings.inbox.between")} hint={t("settings.inbox.betweenHint")} on={look.swipeEmails} onChange={(swipeEmails) => setLook({ swipeEmails })} />
      </Group>
      <section>
        <Button type="button" variant="secondary" className={css.wide} onClick={reset}>{t("settings.layout.reset")}</Button>
        <p className={css.note}>{t("settings.layout.resetHint")}</p>
      </section>
    </>
  );
}

const PHONE_W = 340, GAP = 24, HEIGHT = 420, WIDE_W = 900;
const SAMPLE = [
  { name: "Maya Lindqvist", email: "maya@example.com", time: "09:41", unread: true, count: 3, files: true, starred: false },
  { name: "Tomas Reyes", email: "tomas@example.com", time: "08:15", unread: false, count: 1, files: false, starred: true },
  { name: "Studio Nord", email: "nord@example.com", time: "07:02", unread: false, count: 2, files: false, starred: false },
  { name: "Priya Raman", email: "priya@example.com", time: "06:30", unread: false, count: 1, files: false, starred: false },
];

/** A small picture of the app with these choices, made from the same rows and icons. */
function Preview({ look, row, start, stays }: { look: Look; row: RowLook; start: "phone" | "wide"; stays: boolean }) {
  const { t } = useTranslation("mobile");
  const [kind, setKind] = useState(start);
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const watcher = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    watcher.observe(frame.current!);
    return () => watcher.disconnect();
  }, []);
  const natural = kind === "phone" ? PHONE_W * 2 + GAP : WIDE_W;
  const scale = Math.min(width / natural, 0.62);
  const inner = { width: natural, height: HEIGHT, transform: `scale(${scale})` };
  const props = { look, row };
  return (
    <div className={own.preview} data-stays={stays || undefined}>
      <div ref={frame} className={own.stage} style={{ height: HEIGHT * scale }} role="img" aria-label={t(`settings.layout.preview_${kind}`)}>
        <div inert aria-hidden className={own.scaled} style={{ ...inner, marginLeft: (width - natural * scale) / 2 }}>
          {kind === "phone" ? (
            <>
              <div className={own.device} style={{ width: PHONE_W }}>
                <MiniList {...props} floating={look.composePhone === "floating"} />
                <div className={own.bar}>
                  <span className={own.tabs}><MiniTabs look={look} /></span>
                  {look.composePhone === "bar" && <Pen />}
                </div>
              </div>
              <div className={own.device} style={{ width: PHONE_W }}><MiniReader look={look} fits={3} /></div>
            </>
          ) : (
            <div className={cx(own.device, own.row)} style={{ width: WIDE_W }}>
              <div className={own.rail}>
                <Logo size={32} />
                {look.composeWide === "rail" && <Pen />}
                <MiniTabs look={look} />
              </div>
              <div className={own.list}><MiniList {...props} pen={look.composeWide === "header"} floating={look.composeWide === "floating"} /></div>
              <MiniReader look={look} fits={5} />
            </div>
          )}
        </div>
      </div>
      <Segmented<"phone" | "wide">
        bare
        label={t("settings.layout.preview")}
        value={kind}
        options={[["phone", t("settings.layout.phone")], ["wide", t("settings.layout.wide")]]}
        onChange={setKind}
      />
    </div>
  );
}

function Pen() {
  return <span className={own.pen}><PenLine size={22} strokeWidth={1.75} /></span>;
}

function MiniTabs({ look }: { look: Look }) {
  return shownNav(look).map((id) => {
    const Icon = NAV_ICONS[id];
    return <span key={id} className={own.tab} data-on={id === "mail" || undefined}><Icon size={22} strokeWidth={1.75} /></span>;
  });
}

function MiniList({ row, pen, floating }: { row: RowLook; pen?: boolean; floating: boolean }) {
  const { t } = useTranslation(["mobile", "common"]);
  const size = pictureSize(row);
  const labels = useLook((s) => s.labels);
  return (
    <div className={own.pane}>
      <div className={own.head}>
        <span>{t("mobile:settings.layout.sampleInbox")}</span>
        {pen && <Pen />}
      </div>
      {SAMPLE.map((m, i) => (
        <div key={m.email} className={own.mail} style={{ paddingBlock: row.density === "compact" ? 6 : 12 }}>
          {row.pictures
            ? <Avatar person={m} size={size} lookup={false} />
            : <span className="shrink-0 rounded-full border-2 border-line-strong" style={{ width: rem(size), height: rem(size) }} />}
          <span className="min-w-0 flex-1">
            <RowText look={row} {...m} labels={labels && i === 0 ? [{ id: 0, name: t("mobile:settings.layout.sampleLabel"), color: "var(--accent)" }] : undefined} subject={t(`mobile:settings.layout.sample.${i}.subject`)} snippet={t(`mobile:settings.layout.sample.${i}.snippet`)} />
          </span>
        </div>
      ))}
      {floating && <span className={own.corner}><Pen /></span>}
    </div>
  );
}

function MiniReader({ look, fits }: { look: Look; fits: number }) {
  const { t } = useTranslation("mobile");
  const items: [string, LucideIcon][] = look.toolbar.slice(0, fits).map((id) => [t(`settings.layout.button.${id}`), TOOLBAR_ICONS[id]]);
  return (
    <div className={own.reader}>
      <p className={own.subject}>{t("settings.layout.sample.0.subject")}</p>
      <div className={own.text}>{[92, 100, 84, 0, 96, 70].map((w, i) => <span key={i} style={{ width: `${w}%` }} />)}</div>
      <div className={own.toolbar}>
        {[...items, [t("more"), MoreHorizontal] as const].map(([name, Icon]) => (
          <span key={name} className={own.tool}><Icon size={22} strokeWidth={1.75} />{look.names && <span>{name}</span>}</span>
        ))}
        <span className={own.reply}><Reply size={20} strokeWidth={1.75} />{look.names && t("reply")}</span>
      </div>
    </div>
  );
}
