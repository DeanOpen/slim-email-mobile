import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Check, Folder, Minus, PanelsTopLeft, Plus } from "lucide-react";
import i18n from "@core/i18n";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import type { FolderInfo, View } from "@core/ipc/types";
import { describeCondition } from "@core/components/settings/ConditionBuilder";
import { commandScore } from "@core/keyboard/commandScore";
import { nextLabelColor } from "@core/lib/labelColors";
import { sharedMoveFolders } from "@core/lib/moveFolders";
import { excludeSplitSender } from "@core/lib/ruleCondition";
import { nextTabPosition } from "@core/lib/splitOrder";
import { domainSplitPrefill } from "@core/lib/splitPrefill";
import { findCachedSummary } from "@core/queries/actions";
import { queryClient } from "@core/queries/client";
import { useAccounts, useFolders, useLabels, useSplits } from "@core/queries/hooks";
import { SPLIT_IMPORTANT, SPLIT_OTHER, useUi } from "@core/stores/ui";
import { Button } from "@kit/button/button";
import { SearchField } from "@kit/search-field/search-field";
import { act } from "../state/actions";
import { closeSheet, openPanel, type PaneId } from "../state/mobile";
import { useInboxTabs } from "../state/tabs";
import { SheetRow } from "./Sheet";

/* Where mail goes: folders, labels and inbox tabs. */

const say = (kind: "info" | "error", message: string) => void useUi.getState().pushToast({ kind, message, durationMs: 4000 });

export function openFolders(ids: number[], from: PaneId) {
  openPanel("move", i18n.t("common:move.title"), <Folders ids={ids} />, from);
}
export function openLabels(ids: number[], from: PaneId) {
  openPanel("label", i18n.t("common:label.title"), <Labels ids={ids} />, from);
}
export function openTabs(ids: number[], from: PaneId) {
  openPanel("tab", i18n.t("mobile:moveTab"), <TabsPanel ids={ids} />, from);
}

/** A question with one answer that can't be taken back. */
export function askToConfirm(title: string, body: string, yes: string, run: () => Promise<unknown> | void, from: PaneId, danger = true) {
  openPanel("confirm", title, <Confirm body={body} yes={yes} run={run} danger={danger} />, from);
}

function Confirm({ body, yes, run, danger }: { body: string; yes: string; run: () => Promise<unknown> | void; danger: boolean }) {
  const { t } = useTranslation("mobile");
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-col gap-5">
      <p className="text-soft">{body}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" disabled={busy} onClick={closeSheet}>{t("cancel")}</Button>
        <Button
          variant={danger ? "danger" : "primary"}
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await run();
              closeSheet();
            } catch (err) {
              say("error", errorMessage(err));
              setBusy(false);
            }
          }}
        >
          {yes}
        </Button>
      </div>
    </div>
  );
}

const VIEW_ROLE: Partial<Record<View, string>> = { inbox: "inbox", done: "archive", sent: "sent", trash: "trash", spam: "spam" };
export const folderName = (f: FolderInfo) => f.displayName.replace(/^\[Gmail\]\//, "");

/** Best matches first; everything, in its own order, until something is typed. */
function useFilter<T>(items: T[], name: (item: T) => string) {
  const [query, setQuery] = useState("");
  const q = query.trim();
  const shown = !q ? items : items
    .map((item) => ({ item, score: commandScore(name(item), q) }))
    .filter((x) => x.score > 0.01)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.item);
  return { query, setQuery, shown };
}

const Note = ({ children }: { children: ReactNode }) => <p className="py-3 text-muted">{children}</p>;

function Folders({ ids }: { ids: number[] }) {
  const { t } = useTranslation();
  const view = useUi((s) => s.view);
  const { data: folders } = useFolders(null);
  const all = useMemo(() => sharedMoveFolders(folders ?? [], ids.map((id) => findCachedSummary(id)?.accountId))
    .filter((f) => f.role !== "drafts" && (!VIEW_ROLE[view] || f.role !== VIEW_ROLE[view])), [folders, ids, view]);
  const { query, setQuery, shown } = useFilter(all, folderName);
  if (!folders) return <Note>{t("common:move.loading")}</Note>;
  return (
    <>
      {all.length > 8 && <div className="pb-2"><SearchField label={t("common:move.placeholder")} value={query} onValueChange={setQuery} /></div>}
      {shown.length === 0 && <Note>{t("common:move.noMatches")}</Note>}
      {shown.map((f) => (
        <SheetRow
          key={f.id}
          icon={<Folder size={22} strokeWidth={1.75} />}
          label={folderName(f)}
          onClick={() => {
            closeSheet();
            act("move", ids, { targetFolderId: f.id }, t("common:move.movedTo", { folder: folderName(f) }));
          }}
        />
      ))}
    </>
  );
}

function Labels({ ids }: { ids: number[] }) {
  const { t } = useTranslation();
  const { data: labels = [] } = useLabels();
  const { query, setQuery, shown } = useFilter(labels, (l) => l.name);
  const [busy, setBusy] = useState(false);
  // What was just tapped shows at once; the lists catch up behind the sheet.
  const [changed, setChanged] = useState<Record<number, boolean>>({});
  const found = ids.map(findCachedSummary).filter((s) => s != null);
  const state = (id: number) => {
    if (id in changed) return changed[id] ? "all" : "none";
    const n = found.filter((s) => s.labels.some((l) => l.id === id)).length;
    return n === 0 ? "none" : n === found.length ? "all" : "some";
  };
  const put = (id: number, name: string, on: boolean) => {
    setChanged((c) => ({ ...c, [id]: on }));
    act(on ? "add_label" : "remove_label", ids, { labelId: id }, t(on ? "mobile:labelAdded" : "mobile:labelRemoved", { name }));
  };
  const name = query.trim();
  const fresh = name && !labels.some((l) => l.name.toLowerCase() === name.toLowerCase());
  const create = async () => {
    setBusy(true);
    try {
      const made = await call("save_label", {
        label: { id: null, name, color: nextLabelColor(labels.length), position: Math.max(-1, ...labels.map((l) => l.position)) + 1 },
      });
      await queryClient.invalidateQueries({ queryKey: ["labels"] });
      put(made.id, made.name, true);
      setQuery("");
    } catch (err) {
      say("error", errorMessage(err) || t("common:label.createFailed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="pb-2"><SearchField label={t("common:label.placeholder")} value={query} onValueChange={setQuery} /></div>
      {labels.length === 0 && !name && <Note>{t("common:label.none")}</Note>}
      <div role="group" aria-label={t("common:label.title")}>
        {shown.map((l) => {
          const on = state(l.id);
          return (
            <button
              key={l.id}
              type="button"
              role="checkbox"
              aria-checked={on === "some" ? "mixed" : on === "all"}
              onClick={() => put(l.id, l.name, on !== "all")}
              className="-mx-2 flex min-h-13 w-[calc(100%+1rem)] items-center gap-4 rounded-2xl px-2 text-left active:bg-bg2 over:bg-bg2"
            >
              <span className="grid w-7 shrink-0 place-items-center" aria-hidden><span className="size-3 rounded-full" style={{ background: l.color }} /></span>
              <span className="min-w-0 flex-1 truncate">{l.name}</span>
              {on === "all" && <Check size={20} strokeWidth={1.75} className="shrink-0 text-accent" aria-hidden />}
              {on === "some" && <Minus size={20} strokeWidth={1.75} className="shrink-0 text-muted" aria-hidden />}
            </button>
          );
        })}
      </div>
      {fresh && <SheetRow icon={<Plus size={22} strokeWidth={1.75} />} label={t("common:label.create", { name })} onClick={() => !busy && void create()} />}
    </>
  );
}

const ROUTES = ["threads", "thread", "unreadCounts", "bundles", "search", "explainRoute", "matchingSplit", "splits"];
const refreshRoutes = () => ROUTES.forEach((key) => void queryClient.invalidateQueries({ queryKey: [key] }));

/** Which inbox tab these belong in, why the open one is where it is, and rules for the sender. */
function TabsPanel({ ids }: { ids: number[] }) {
  const { t } = useTranslation();
  const tabs = useInboxTabs().filter((tab) => tab.folderId == null);
  const { data: accounts } = useAccounts();
  const { data: labels } = useLabels();
  const { data: splits } = useSplits();
  const [busy, setBusy] = useState(false);
  const single = ids.length === 1 ? ids[0] : null;
  const { data: rule } = useQuery({
    queryKey: ["matchingSplit", single], queryFn: () => call("find_matching_split", { threadId: single! }), enabled: single != null, staleTime: 30_000,
  });
  const { data: why } = useQuery({
    queryKey: ["explainRoute", single], queryFn: () => call("explain_route", { threadId: single! }), enabled: single != null, staleTime: 30_000,
  });
  const matched = why?.decision.rules.find((r) => r.matched);
  const checked = matched ? undefined : why?.decision.rules.find((r) => r.aiCheck && why.current === `split:${r.splitId}`);
  const keyOf = (tab: (typeof tabs)[number]) =>
    tab.labelId != null ? `label:${tab.labelId}` : tab.splitId === SPLIT_IMPORTANT ? "important" : tab.splitId === SPLIT_OTHER ? "other" : `split:${tab.splitId}`;

  const own = new Set((accounts ?? []).map((a) => a.email.toLowerCase()));
  const people = single != null ? findCachedSummary(single)?.participants ?? [] : [];
  const sender = people.find((p) => !own.has(p.email.toLowerCase())) ?? people[0];
  const email = sender?.email.trim().toLowerCase() ?? "";
  const domain = email ? domainSplitPrefill(email) : null;

  const run = async (work: () => Promise<string>) => {
    if (busy) return;
    setBusy(true);
    try {
      const message = await work();
      closeSheet();
      say("info", message);
    } catch (err) {
      say("error", errorMessage(err));
    } finally {
      setBusy(false);
      refreshRoutes();
    }
  };
  const move = (tab: (typeof tabs)[number]) => run(async () => {
    await call("move_to_tab", { threadIds: ids, tab: keyOf(tab) });
    useUi.getState().clearSelection();
    return t("commands:toast.movedToTab", { count: ids.length, name: tab.name });
  });
  const create = (name: string, needle: string) => run(async () => {
    const made = await call("save_split", {
      split: { id: null, name, position: nextTabPosition(splits, labels), query: { senders: [needle] }, countAll: false },
    });
    useUi.getState().setView("inbox", made.id);
    return t("inbox:splitPopover.created", { name: made.name });
  });
  const exclude = (needle: string) => run(async () => {
    const revised = excludeSplitSender(rule!, needle);
    if (revised !== rule) await call("save_split", { split: { ...revised, countAll: revised.countAll ?? false }, expected: rule! });
    return t("inbox:splitPopover.excluded", { name: rule!.name });
  });

  return (
    <>
      {why && (
        <p className="pb-2 text-sm text-muted">
          {matched
            ? t("settings:splits.why.rule", {
              name: matched.name,
              conditions: matched.leaves.filter((l) => l.passed).map((l) => describeCondition(l.condition, t, labels ?? [])).join(", "),
            })
            : checked ? t("settings:splits.why.ai", { name: checked.name }) : t("settings:splits.why.noRule")}
        </p>
      )}
      {tabs.map((tab) => (
        <SheetRow
          key={tab.key}
          icon={tab.color ? <span className="size-3 rounded-full" style={{ background: tab.color }} /> : <PanelsTopLeft size={22} strokeWidth={1.75} />}
          label={tab.name}
          active={why?.current === keyOf(tab)}
          onClick={() => void move(tab)}
        />
      ))}
      {email && (
        <>
          <h3 className="pt-5 pb-1 text-sm font-medium text-muted">{t("mobile:fromNowOn")}</h3>
          <SheetRow icon={<Plus size={22} strokeWidth={1.75} />} label={t("inbox:splitPopover.fromSender", { email })} note={t("mobile:newTab", { name: sender!.name || email.split("@")[0] })} onClick={() => void create(sender!.name || email.split("@")[0], email)} />
          {domain && <SheetRow icon={<Plus size={22} strokeWidth={1.75} />} label={t("inbox:splitPopover.fromDomain", { domain: domain.domain })} note={t("mobile:newTab", { name: domain.name })} onClick={() => void create(domain.name, domain.sender)} />}
          {rule && <SheetRow icon={<Minus size={22} strokeWidth={1.75} />} label={t("inbox:splitPopover.excludeSender", { email })} note={rule.name} onClick={() => void exclude(email)} />}
          {rule && domain && <SheetRow icon={<Minus size={22} strokeWidth={1.75} />} label={t("inbox:splitPopover.excludeDomain", { domain: domain.domain })} note={rule.name} onClick={() => void exclude(domain.sender)} />}
        </>
      )}
    </>
  );
}

/** Archiving failed because an account has nowhere to archive to: offer to make the folder. */
export function askForArchive(prompt: { threadIds: number[]; accountIds: number[] }, accounts: { id: number; email: string }[]) {
  const names = prompt.accountIds.map((id) => accounts.find((a) => a.id === id)?.email ?? `#${id}`);
  askToConfirm(
    i18n.t("common:archiveFolder.title"),
    i18n.t("common:archiveFolder.body", { count: names.length, accounts: names.join(", ") }),
    i18n.t("common:archiveFolder.create"),
    async () => {
      for (const accountId of prompt.accountIds) await call("create_archive_folder", { accountId, language: i18n.language });
      void queryClient.invalidateQueries({ queryKey: ["folders"] });
      act("archive", prompt.threadIds);
    },
    "list",
    false,
  );
}
