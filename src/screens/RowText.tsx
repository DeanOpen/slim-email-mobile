import { useMemo, type CSSProperties, type ReactNode } from "react";
import { Paperclip, Star } from "lucide-react";
import type { AccountMarker } from "@core/ipc/types";
import { accountColor, accountShortName } from "@core/lib/format";
import { useAccounts, useLabels, useSettings } from "@core/queries/hooks";
import { useUi } from "@core/stores/ui";
import { useShallow } from "zustand/react/shallow";
import type { RowLabel } from "../lib/rowLabels";
import { useLook, type Look } from "../state/look";
import { cx } from "../ui/basics";

export type RowLook = Pick<Look, "density" | "pictures"> & { lines: 0 | 1 | 2 };

/** Until someone picks a number here, preview lines follow the setting shared with the desktop. */
export function useRowLook(): RowLook {
  const { density, pictures, lines } = useLook(useShallow((s) => ({ density: s.density, pictures: s.pictures, lines: s.lines })));
  const { data: settings } = useSettings();
  const shown = lines ?? (settings?.showMessagePreviews === false ? 0 : 1);
  // The same object until something changes, so the rows stay as they are while a divider moves.
  return useMemo(() => ({ density, pictures, lines: shown }), [density, pictures, shown]);
}

/** Whose mail a row is, while several accounts share the list. */
export interface AccountMark { name: string; color: string; as: AccountMarker }

export function useAccountMarks(look: RowLook): Map<number, AccountMark> | null {
  const { data: accounts } = useAccounts();
  const { data: settings } = useSettings();
  const all = useUi((s) => s.accountFilter == null);
  const { pictures } = look;
  return useMemo(() => {
    if (!all || !accounts || accounts.length < 2 || settings?.showAccountBadges === false) return null;
    const chosen = settings?.accountMarker ?? "label";
    // A ring needs a picture to go around.
    const as = chosen === "ring" && !pictures ? "stripe" : chosen;
    return new Map(accounts.map((a) => [a.id, { as, name: accountShortName(a, settings?.accountShortNames), color: accountColor(a, settings?.accountColors) }]));
  }, [all, accounts, settings?.showAccountBadges, settings?.accountMarker, settings?.accountShortNames, settings?.accountColors, pictures]);
}

/** Every label by its id, or null while rows don't show them. */
export function useLabelMap(): ReadonlyMap<number, RowLabel> | null {
  const on = useLook((s) => s.labels);
  const { data } = useLabels();
  return useMemo(() => (on && data ? new Map(data.map((l) => [l.id, l])) : null), [on, data]);
}

/** The picture column: gutter for the unread dot, the picture, and the gap to the text. */
export const pictureSize = (look: RowLook) => (!look.pictures ? 22 : look.density === "compact" ? 32 : 40);
export const pictureColumn = (look: RowLook) => `${(pictureSize(look) + (look.density === "compact" || !look.pictures ? 32 : 34)) / 16}rem`;

/** What a conversation says about itself in the list. The Layout page shows the same thing as a preview. */
export function RowText({ look, name, count, unread, time, subject, snippet, files, starred, account, labels = [], hover }: {
  look: RowLook; name: string; count: number; unread: boolean; time: string; subject: string; snippet: string;
  files: boolean; starred: boolean;
  account?: AccountMark;
  labels?: RowLabel[];
  /** Leaves the end of the first line free for the buttons a mouse brings up. */
  hover?: boolean;
}) {
  const marks: ReactNode = (files || starred) && (
    <>
      {files && <Paperclip size={16} strokeWidth={1.75} className="shrink-0 text-muted" aria-hidden />}
      {starred && <Star size={16} strokeWidth={1.75} className="shrink-0 fill-star text-star" aria-hidden />}
    </>
  );
  return (
    <>
      <span className={cx("flex items-baseline gap-2", hover && "mouse:group-hover:pr-30")}>
        <span className={cx("min-w-0 truncate", unread ? "font-medium" : "text-soft")}>{name}</span>
        {count > 1 && <span className="shrink-0 text-xs text-muted tabular-nums">{count}</span>}
        <span className={cx("ml-auto shrink-0 text-xs tabular-nums", hover && "mouse:group-hover:hidden", unread ? "font-medium text-accent" : "text-muted")}>{time}</span>
      </span>
      <span className={cx("@container flex items-center gap-1.5 text-sm", unread ? "font-medium" : "text-soft")}>
        <span className="min-w-0 flex-1 truncate">{subject}</span>
        {/* A dot each where the subject needs the room, the name as well where there is enough. */}
        {labels.map((l) => (
          <span
            key={l.id}
            title={l.name}
            className="flex max-w-24 shrink-0 items-center gap-1.5 rounded-full text-xs font-normal @[28rem]:bg-(--tint) @[28rem]:px-2"
            style={{ color: `color-mix(in oklab, ${l.color} 60%, var(--foreground))`, "--tint": `color-mix(in oklab, ${l.color} 12%, transparent)` } as CSSProperties}
          >
            <span className="size-2 shrink-0 rounded-full @[28rem]:size-1.5" style={{ background: l.color }} aria-hidden />
            <span className="hidden truncate @[28rem]:inline">{l.name}</span>
          </span>
        ))}
        {account?.as === "label" && (
          <span title={account.name} className="flex max-w-28 shrink-0 items-center gap-1.5 rounded-full text-xs font-normal @[28rem]:bg-(--tint) @[28rem]:px-2" style={{ color: `color-mix(in oklab, ${account.color} 60%, var(--foreground))`, "--tint": `color-mix(in oklab, ${account.color} 12%, transparent)` } as CSSProperties}>
            <span className="size-2 shrink-0 rounded-full @[28rem]:size-1.5" style={{ background: account.color }} aria-hidden />
            <span className="sr-only @[28rem]:not-sr-only @[28rem]:truncate">{account.name}</span>
          </span>
        )}
        {look.lines === 0 && marks}
      </span>
      {look.lines > 0 && (
        <span className="flex items-start gap-1.5 text-sm text-muted">
          <span className={cx("min-w-0 flex-1", look.lines === 1 ? "truncate" : "line-clamp-2")}>{snippet}</span>
          {marks && <span className="flex h-lh items-center gap-1.5">{marks}</span>}
        </span>
      )}
    </>
  );
}
