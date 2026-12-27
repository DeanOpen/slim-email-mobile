import { useTranslation } from "react-i18next";
import { activeInboxTabKey, inboxNavTab, inboxTabOrder } from "@core/lib/splitOrder";
import {
  tabCount, useGmailLabelFolders, useLabels, useSettings, useSplits, useTabTotals, useUnreadCounts,
} from "@core/queries/hooks";
import { useUi } from "@core/stores/ui";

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
