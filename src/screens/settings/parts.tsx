import { createContext, useContext, useEffect, useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Check, ChevronRight, ChevronsUpDown, Cloud, CloudOff, Info, Pipette, Smartphone } from "lucide-react";
import { Button } from "@kit/button/button";
import { Input } from "@kit/input/input";
import { Textarea } from "@kit/textarea/textarea";
import { errorMessage } from "@core/ipc/errors";
import type { Settings } from "@core/ipc/types";
import { LABEL_COLORS } from "@core/lib/labelColors";
import { updateSettings } from "@core/queries/settings";
import { useUi } from "@core/stores/ui";
import { RadioGroup } from "@kit/radio-group/radio-group";
import SegmentedControl from "@kit/segmented-control/segmented-control";
import { Switch } from "@kit/switch/switch";
import type { Rect } from "../../layout/layout";
import { useLayout } from "../../layout/useLayout";
import { useDeck } from "../../ui/deck";
import { IconButton } from "../../ui/basics";
import { Sheet } from "../../ui/Sheet";
import { SERVER_READY, useConnection } from "../onboarding/connection";
import css from "./parts.module.css";

export { css };

/** Where a screen beside the navigation puts its two halves. */
export function useScreen() {
  const { layout, rects, win, body } = useLayout({ thread: true, composer: "none" }, "settings");
  const deck = useDeck();
  const { list, reader, nav, deck: low } = rects;
  const split = !!list && !!reader && reader.x > list.x;
  const bottomNav = layout.nav === "bottom" || layout.side || layout.posture === "tabletop";
  const navW = layout.side ? body.x : bottomNav ? 0 : nav.width;
  const whole = body;
  let region: Rect = bottomNav ? whole : (list ?? whole);
  if (low) region = { ...whole, y: low.y, height: win.height - low.y };
  else if (split) region = reader;
  return {
    layout,
    deck,
    split,
    navW,
    width: layout.side ? body.width : win.width - navW,
    divider: split ? rects.dividers[0] : undefined,
    leftWidth: split ? list.width : 0,
    /** Empty band between the halves: the hinge, when there is one. */
    gap: split ? reader.x - list.x - list.width : 0,
    leftX: split ? list.x - navW : 0,
    region,
    listRegion: split ? list : region,
    /** Room the on-screen keyboard takes from the bottom of the pane. */
    keyboard: Math.max(0, win.keyboard - (bottomNav && !layout.side ? nav.height : 0)),
  };
}

export const RegionContext = createContext<Rect>({ x: 0, y: 0, width: 0, height: 0 });

export function Page({
  title, onBack, children, short, keyboard = 0, trailing, beside,
}: { /** It sits next to the menu, so it starts at the menu's edge. */ beside?: boolean; title: string; onBack?: () => void; children: ReactNode; short?: boolean; keyboard?: number; trailing?: ReactNode }) {
  const { t } = useTranslation("mobile");
  return (
    <section aria-label={title} className={css.page} data-beside={beside || undefined}>
      <header className={css.head} data-short={short || undefined}>
        {onBack && <IconButton icon={ArrowLeft} label={t("back")} onClick={onBack} />}
        <h1 className={css.title} data-sub={onBack ? "" : undefined}>{title}</h1>
        {trailing}
      </header>
      <div className={css.scroll} style={keyboard ? { paddingBottom: `calc(${keyboard + 24}px + var(--bar, 0px))` } : undefined}>
        <div className={css.column}>{children}</div>
      </div>
    </section>
  );
}

export type Scope = "shared" | "device";

export function ScopeMark({ scope }: { scope: Scope }) {
  const { t } = useTranslation("mobile");
  const direct = useConnection((s) => s.mode !== "server");
  // Without a server everything stays on this device: nothing to tell apart.
  if (!SERVER_READY) return null;
  const Icon = scope === "device" ? Smartphone : direct ? CloudOff : Cloud;
  return (
    <span className={css.scope}>
      <Icon size={16} strokeWidth={1.75} aria-hidden />
      {t(scope === "device" ? "settings.device" : direct ? "settings.sharedOff" : "settings.shared")}
    </span>
  );
}

/** Two columns of groups once the page is wide enough, one below the other until then. */
export function Cols({ children }: { children: ReactNode }) {
  return <div className={css.cols}>{children}</div>;
}
export function Col({ children }: { children: ReactNode }) {
  return <div className={css.col}>{children}</div>;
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
export function ToggleRow({ label, hint, color, on, onChange }: { label: string; hint?: string; /** A dot in front, as on its inbox tab. */ color?: string; on: boolean; onChange: (on: boolean) => void }) {
  const id = useId();
  return (
    <label htmlFor={id} className={css.row}>
      {color && <span aria-hidden className={css.rowIcon}><span className={css.dot} style={{ background: color }} /></span>}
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

export const save = (patch: Partial<Settings>) => void updateSettings(patch);
export const say = (message: string) => void useUi.getState().pushToast({ kind: "info", message });
export const complain = (err: unknown) => void useUi.getState().pushToast({ kind: "error", message: typeof err === "string" ? err : errorMessage(err) });

/** Runs a command and says why when it fails. Resolves to whether it worked. */
export async function attempt(work: () => Promise<unknown>): Promise<boolean> {
  try {
    await work();
    return true;
  } catch (err) {
    complain(err);
    return false;
  }
}

/** `attempt` for a control that shows it is busy. */
export function useBusy() {
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    const ok = await attempt(work);
    setBusy(false);
    return ok;
  };
  return [busy, run] as const;
}

type Flag = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];

/** An on/off setting under its shared name. */
export function Flip({ s, k, label, hint }: { s: Settings; k: Flag; label: string; hint?: string }) {
  return <ToggleRow label={label} hint={hint} on={s[k]} onChange={(on) => save({ [k]: on })} />;
}

/** A name and what it is now, with nothing to change. */
export function Fact({ label, hint, value }: { label: string; hint?: string; value?: ReactNode }) {
  return (
    <div className={css.fact}>
      <Words label={label} hint={hint} />
      {value != null && <span className={css.factValue}>{value}</span>}
    </div>
  );
}

/** Something to run, with its button at the end of the row. */
export function ActionRow({
  label, hint, action, busy, disabled, onClick,
}: { label: string; hint?: string; action: string; busy?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <div className={css.row} data-still="">
      <Words label={label} hint={hint} />
      <Button size="sm" variant="secondary" loading={busy} disabled={disabled} aria-label={`${action}: ${label}`} onClick={onClick}>{action}</Button>
    </div>
  );
}

/** A text setting: the row shows it, a sheet edits it. */
export function TextRow({
  label, hint, about, value, placeholder, detail, long, code, onSave,
}: {
  label: string; hint?: string; /** Shown under the field. */ about?: string; value: string; placeholder?: string; detail?: string;
  long?: boolean; /** Not prose: no capitals, no spelling. */ code?: boolean; onSave: (text: string) => void;
}) {
  const { t } = useTranslation("mobile");
  const [text, setText] = useState<string | null>(null);
  const field = {
    label, description: about, placeholder, value: text ?? "",
    ...(code && { autoCapitalize: "none", autoComplete: "off", spellCheck: false }),
    onChange: (e: { target: { value: string } }) => setText(e.target.value),
  };
  return (
    <>
      <LinkRow label={label} hint={hint} detail={detail ?? value} onClick={() => setText(value)} />
      {text != null && (
        <PaneSheet title={label} onClose={() => setText(null)}>
          <form
            className={css.form}
            onSubmit={(e) => {
              e.preventDefault();
              onSave(text.trim());
              setText(null);
            }}
          >
            {long ? <Textarea {...field} rows={6} /> : <Input {...field} />}
            <Button type="submit" size="lg">{t("settings.ai.save")}</Button>
          </form>
        </PaneSheet>
      )}
    </>
  );
}

/** Deletes on the second tap; the first one asks. */
export function ConfirmButton({ label, confirm, onConfirm }: { label: string; confirm: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(timer);
  }, [armed]);
  return (
    <Button type="button" variant={armed ? "danger" : "secondary"} className={css.wide} onClick={() => (armed ? onConfirm() : setArmed(true))}>
      {armed ? confirm : label}
    </Button>
  );
}

/** Colours to pick from, any other colour, and optionally none of them. */
export function Swatches({
  label, value, colors = LABEL_COLORS, onChange, auto, bare,
}: { label: string; value: string | null; colors?: readonly string[]; onChange: (color: string | null) => void; /** Name of the choice that clears the colour. */ auto?: string; bare?: boolean }) {
  const { t } = useTranslation("mobile");
  const custom = value != null && !colors.some((c) => c.toLowerCase() === value.toLowerCase());
  return (
    <div className={bare ? undefined : css.block}>
      <div className={css.swatchHead}>
        <p className={css.blockLabel}>{label}</p>
        {auto && value != null && <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)}>{auto}</Button>}
      </div>
      <div role="group" aria-label={label} className={css.swatches}>
        {colors.map((c, i) => {
          const on = value?.toLowerCase() === c.toLowerCase();
          return (
            <button key={c} type="button" aria-pressed={on} aria-label={t("set.color", { n: i + 1 })} onClick={() => onChange(c)} className={css.swatch}>
              <span style={{ background: c }}>{on && <Check size={18} strokeWidth={2} aria-hidden />}</span>
            </button>
          );
        })}
        <label className={css.swatch} data-on={custom || undefined}>
          <span style={{ background: custom ? value : "var(--surface-muted)", color: custom ? undefined : "var(--text-secondary)" }}><Pipette size={16} strokeWidth={1.75} aria-hidden /></span>
          <input type="color" aria-label={t("set.otherColor")} value={/^#[0-9a-f]{6}$/i.test(value ?? "") ? value! : "#7c5cff"} onChange={(e) => onChange(e.target.value)} />
        </label>
      </div>
    </div>
  );
}
