import { useMemo, type ReactNode } from "react";
import { Paperclip, Star } from "lucide-react";
import { useSettings } from "@core/queries/hooks";
import { useShallow } from "zustand/react/shallow";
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

/** The picture column: gutter for the unread dot, the picture, and the gap to the text. */
export const pictureSize = (look: RowLook) => (!look.pictures ? 22 : look.density === "compact" ? 32 : 44);
export const pictureColumn = (look: RowLook) => `${(pictureSize(look) + (look.density === "compact" || !look.pictures ? 32 : 34)) / 16}rem`;

/** What a conversation says about itself in the list. The Layout page shows the same thing as a preview. */
export function RowText({ look, name, count, unread, time, subject, snippet, files, starred, hover }: {
  look: RowLook; name: string; count: number; unread: boolean; time: string; subject: string; snippet: string;
  files: boolean; starred: boolean;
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
      <span className={cx("flex items-center gap-1.5 text-sm", unread ? "font-medium" : "text-soft")}>
        <span className="min-w-0 flex-1 truncate">{subject}</span>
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
