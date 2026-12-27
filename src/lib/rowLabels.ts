import type { Label } from "@core/ipc/types";

export type RowLabel = Pick<Label, "id" | "name" | "color">;

/** The labels a row has room for: the first two that still exist, as on the desktop. */
export const rowLabels = (ids: readonly number[], known: ReadonlyMap<number, RowLabel> | null): RowLabel[] =>
  known ? ids.flatMap((id) => known.get(id) ?? []).slice(0, 2) : [];
