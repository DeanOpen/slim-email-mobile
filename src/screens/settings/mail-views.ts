import { queryClient } from "@core/queries/client";

/** Tabs, labels and what they hold changed: every list that shows them follows. */
export function refreshMail() {
  for (const key of ["splits", "labels", "threads", "unreadCounts"]) void queryClient.invalidateQueries({ queryKey: [key] });
}
