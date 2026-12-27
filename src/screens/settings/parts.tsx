import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ChevronRight, ChevronsUpDown, Cloud, CloudOff, Info, Smartphone } from "lucide-react";
import { RadioGroup } from "@kit/radio-group/radio-group";
import SegmentedControl from "@kit/segmented-control/segmented-control";
import { Switch } from "@kit/switch/switch";
import type { Rect } from "../../layout/layout";
import { useLayout } from "../../layout/useLayout";
import { useDeck } from "../../ui/deck";
import { useBackButton } from "../../input/useBackButton";
import { IconButton } from "../../ui/basics";
import { Sheet } from "../../ui/Sheet";
import { useConnection } from "../onboarding/connection";
import css from "./parts.module.css";
import "./strings";

export { css };

/** Where a screen beside the navigation puts its two halves. */
export function useScreen() {
  const { layout, rects, win } = useLayout({ thread: true, composer: "none" }, "settings");
  const deck = useDeck();
  const { list, reader, nav, deck: low } = rects;
  const split = !!list && !!reader && reader.x > list.x;
  const bottomNav = layout.nav === "bottom" || layout.posture === "tabletop";
  const navW = bottomNav ? 0 : nav.width;
  const whole: Rect = { x: 0, y: 0, width: win.width, height: win.height };
  let region: Rect = bottomNav ? whole : (list ?? whole);
  if (low) region = { ...whole, y: low.y, height: win.height - low.y };
  else if (split) region = reader;
  return {
    layout,
    deck,
    split,
    navW,
    width: win.width - navW,
    divider: split ? rects.dividers[0] : undefined,
    leftWidth: split ? list.width : 0,
    /** Empty band between the halves: the hinge, when there is one. */
    gap: split ? reader.x - list.x - list.width : 0,
    leftX: split ? list.x - navW : 0,
    region,
    listRegion: split ? list : region,
    /** Room the on-screen keyboard takes from the bottom of the pane. */
    keyboard: Math.max(0, win.keyboard - (bottomNav ? nav.height : 0)),
  };
}

export const RegionContext = createContext<Rect>({ x: 0, y: 0, width: 0, height: 0 });

export function Page({
  title, onBack, children, short, keyboard = 0, trailing,
}: { title: string; onBack?: () => void; children: ReactNode; short?: boolean; keyboard?: number; trailing?: ReactNode }) {
  const { t } = useTranslation("mobile");
  return (
    <section aria-label={title} className={css.page}>
      <header className={css.head} data-short={short || undefined}>
        {onBack && <IconButton icon={ArrowLeft} label={t("back")} onClick={onBack} />}
        <h1 className={css.title} data-sub={onBack ? "" : undefined}>{title}</h1>
        {trailing}
      </header>
      <div className={css.scroll} style={keyboard ? { paddingBottom: keyboard + 24 } : undefined}>
        <div className={css.column}>{children}</div>
      </div>
    </section>
  );
}

export type Scope = "shared" | "device";

export function ScopeMark({ scope }: { scope: Scope }) {
  const { t } = useTranslation("mobile");
  const direct = useConnection((s) => s.mode !== "server");
  const Icon = scope === "device" ? Smartphone : direct ? CloudOff : Cloud;
  return (
    <span className={css.scope}>
      <Icon size={16} strokeWidth={1.75} aria-hidden />
      {t(scope === "device" ? "settings.device" : direct ? "settings.sharedOff" : "settings.shared")}
    </span>
  );
}

/** A bordered group of settings that all live in the same place, and says which. */
export function Group({ title, scope, note, children }: { title: string; scope?: Scope; note?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <div className={css.groupHead}>
        <h2 id={id} className={css.groupTitle}>{title}</h2>
        {scope && <ScopeMark scope={scope} />}
      </div>
      <div className={css.group}>{children}</div>
      {note && <p className={css.note}>{note}</p>}
    </section>
  );
}

function Words({ label, hint }: { label: string; hint?: string }) {
  return (
    <span className={css.words}>
      <span>{label}</span>
      {hint && <span className={css.hint}>{hint}</span>}
    </span>
  );
}

/** The whole row works the switch, not only its thumb. */
export function ToggleRow({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (on: boolean) => void }) {
  const id = useId();
  return (
    <label htmlFor={id} className={css.row}>
      <Words label={label} hint={hint} />
      <Switch id={id} checked={on} onCheckedChange={onChange} />
    </label>
  );
}

export function LinkRow({
  icon, label, hint, detail, active, tone, onClick,
}: { icon?: ReactNode; label: string; hint?: string; detail?: string; active?: boolean; tone?: "danger" | "accent"; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-current={active ? "page" : undefined} data-active={active || undefined} data-tone={tone} className={css.row}>
      {icon && <span aria-hidden className={css.rowIcon}>{icon}</span>}
      <Words label={label} hint={hint} />
      {detail && <span className={css.value}>{detail}</span>}
      {!tone && <ChevronRight size={20} strokeWidth={1.75} className={css.chevron} aria-hidden />}
    </button>
  );
}

export function PickRow<T extends string | number>({
  label, hint, value, options, onChange,
}: { label: string; hint?: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={css.row}>
        <Words label={label} hint={hint} />
        <span className={css.value}>{options.find(([v]) => v === value)?.[1]}</span>
        <ChevronsUpDown size={18} strokeWidth={1.75} className={css.chevron} aria-hidden />
      </button>
      {open && (
        <PaneSheet title={label} onClose={() => setOpen(false)}>
          <div className={css.radios}>
            <RadioGroup
              label={label}
              options={options.map(([v, name]) => ({ value: String(v), label: name }))}
              value={String(value)}
              onValueChange={(next) => {
                setOpen(false);
                const picked = options.find(([v]) => String(v) === next);
                if (picked) onChange(picked[0]);
              }}
            />
          </div>
        </PaneSheet>
      )}
    </>
  );
}

/** A sheet over the pane this control sits in, never across a fold. */
export function PaneSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useBackButton(1, onClose);
  return (
    <Sheet title={title} region={useContext(RegionContext)} onClose={onClose}>
      <div className={css.sheet}>{children}</div>
    </Sheet>
  );
}

export function Segmented<T extends string>({
  label, value, options, onChange, bare,
}: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; /** Its name is only for assistive technology. */ bare?: boolean }) {
  return (
    <div className={bare ? undefined : css.block}>
      {!bare && <p className={css.blockLabel}>{label}</p>}
      <div className={css.segments}>
        <SegmentedControl
          fullWidth
          label={label}
          value={value}
          options={options.map(([id, name]) => ({ value: id, label: name }))}
          onValueChange={(v) => onChange(v as T)}
        />
      </div>
    </div>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return (
    <p className={css.info}>
      <Info size={18} strokeWidth={1.75} aria-hidden />
      <span>{children}</span>
    </p>
  );
}
