import { useState, type ReactNode } from "react";
import { BottomSheet } from "../kit/bottom-sheet/bottom-sheet";
import type { Rect } from "../layout/layout";
import type { ThreadAction } from "../state/actions";
import { closeSheet } from "../state/mobile";
import { cx } from "./basics";

/** The kit's bottom sheet for a screen that mounts it only while it is open: it slides away before `onClose`. */
export function Sheet({
  title, region, onClose, children,
}: { title: string; region?: Rect; onClose: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <BottomSheet
      title={title}
      region={region}
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        setOpen(false);
        setTimeout(onClose, 320);
      }}
    >
      {children}
    </BottomSheet>
  );
}

/** A full-width choice in a sheet. The negative margin lines its text up with the sheet's title. */
export function SheetRow({
  icon, label, note, detail, active, danger, onClick,
}: { icon?: ReactNode; label: string; note?: string; detail?: string; active?: boolean; danger?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active || undefined}
      className={cx(
        "-mx-2 flex min-h-13 py-1.5 w-[calc(100%+1rem)] items-center gap-4 rounded-2xl px-2 text-left active:bg-bg2 over:bg-bg2",
        active && "bg-chosen font-medium",
        danger && "text-danger",
      )}
    >
      {icon && <span className={cx("grid w-7 shrink-0 place-items-center", active ? "text-accent" : !danger && "text-soft")} aria-hidden>{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{label}</span>
        {note && <span className="block truncate text-sm font-normal text-muted">{note}</span>}
      </span>
      {detail && <span className="shrink-0 text-sm text-muted tabular-nums">{detail}</span>}
    </button>
  );
}

/** Groups of actions as rows, a hairline between them. */
export function ActionRows({ groups }: { groups: ThreadAction[][] }) {
  return groups.map((group, i) => (
    <div key={i} role="group" className={cx(i > 0 && "mt-2 border-t border-line-soft pt-2")}>
      {group.map((a) => (
        <SheetRow
          key={a.id}
          icon={<a.icon size={22} strokeWidth={1.75} />}
          label={a.label}
          danger={a.danger}
          onClick={() => {
            closeSheet();
            a.run();
          }}
        />
      ))}
    </div>
  ));
}
