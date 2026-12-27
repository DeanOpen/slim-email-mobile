import { useTranslation } from "react-i18next";
import { activeInboxTabKey, inboxNavTab, inboxTabOrder } from "@core/lib/splitOrder";
import {
  tabCount, useGmailLabelFolders, useLabels, useSettings, useSplits, useTabTotals, useUnreadCounts,
} from "@core/queries/hooks";
import { SPLIT_IMPORTANT, SPLIT_OTHER, useUi } from "@core/stores/ui";

/** The name of a tab in settings and in the engine. */
export const tabRoute = (tab: { labelId?: number | null; splitId?: number | null }) =>
  tab.labelId != null ? `label:${tab.labelId}` : tab.splitId === SPLIT_IMPORTANT ? "important" : tab.splitId === SPLIT_OTHER ? "other" : `split:${tab.splitId}`;

/** The inbox tabs in their order, with their colours and counts. */
export function useInboxTabs() {
  const { t } = useTranslation();
  const accountId = useUi((s) => s.accountFilter);
  const splitId = useUi((s) => s.splitId);
  const labelId = useUi((s) => s.labelFilter);
  const folderId = useUi((s) => s.folderFilter);
  const { data: splits } = useSplits();
  const { data: labels } = useLabels();
  const { data: settings } = useSettings();
  const folders = useGmailLabelFolders(accountId);
  const { data: counts } = useUnreadCounts(accountId);
  const mode = settings?.tabCounts ?? "unread";
  const { data: totals } = useTabTotals(accountId, mode === "all");
  const active = activeInboxTabKey(splitId, labelId, folderId);
  return inboxTabOrder(splits, labels, settings?.autoLabelsEnabled !== false, folders)
    .map((item) => inboxNavTab(item, { important: t("inbox:split.important"), other: t("inbox:split.other") }))
    .map((tab) => ({ ...tab, color: tab.color ?? labels?.find((l) => l.id === tab.labelId)?.color, count: tabCount(mode, tab, counts, totals), active: tab.key === active }));
}
