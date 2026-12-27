import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { Button } from "@kit/button/button";
import { Input } from "@kit/input/input";
import { TagInput } from "@kit/tag-input/tag-input";
import { call } from "@core/ipc/commands";
import type { Label, RuleCondition, Settings, SplitRule, SplitRuleQuery } from "@core/ipc/types";
import { conditionProblems, queryToCondition, simplify } from "@core/lib/ruleCondition";
import { mergeTabOrder, nextTabPosition } from "@core/lib/splitOrder";
import { queryClient } from "@core/queries/client";
import { useLabels, useSplits } from "@core/queries/hooks";
import { updateSettings } from "@core/queries/settings";
import { SPLIT_IMPORTANT, useUi } from "@core/stores/ui";
import { ChipGroup } from "../../kit/chip-group/chip-group";
import { ReorderableList } from "../../kit/reorderable-list/reorderable-list";
import { AiCheckFields, asGroup, ConditionEditor, ConditionStatus, useDescribe } from "./condition";
import { refreshMail } from "./mail-views";
import { ActionRow, attempt, Col, Cols, ConfirmButton, css, Fact, Flip, Group, LinkRow, PickRow, say, Segmented, Swatches, ToggleRow, useBusy } from "./parts";
import { useTargets } from "./rules";

/** The open inbox tab is gone: go back to the first one. */
const leaveTab = () => useUi.getState().set({ labelFilter: null, splitId: SPLIT_IMPORTANT, selectedIndex: 0, selectedThreadId: null, selection: [] });

export function TabsPage({ s, onOpen }: { s: Settings; onOpen: (id: number | null) => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data: splits } = useSplits();
  const { data: labels } = useLabels();
  const describe = useDescribe();
  const targets = useTargets();
  const [sorting, sort] = useBusy();
  const items = mergeTabOrder(splits, labels);
  const own = items.filter((x) => x.kind === "label" || x.rule.target == null);
  const name = (x: (typeof items)[number]) => `${x.kind}:${x.id}`;
  const reorder = async (ids: string[]) => {
    const at = new Map(ids.map((id, i) => [id, i]));
    queryClient.setQueryData<SplitRule[]>(["splits"], (old) => old?.map((x) => ({ ...x, position: at.get(`split:${x.id}`) ?? x.position })));
    queryClient.setQueryData<Label[]>(["labels"], (old) => old?.map((x) => ({ ...x, position: at.get(`label:${x.id}`) ?? x.position })));
    await attempt(() => call("reorder_tabs", { order: ids.map((id) => ({ kind: id.startsWith("split") ? "split" as const : "label" as const, id: Number(id.split(":")[1]) })) }));
    refreshMail();
  };
  const hidden = (key: string) => s.hideEmptyTabs.includes(key);
  const hide = (key: string, on: boolean) => void updateSettings((cur) => ({ hideEmptyTabs: [...cur.hideEmptyTabs.filter((k) => k !== key), ...(on ? [key] : [])] }));
  return (
    <Cols>
      <Col>
        <Group title={t("mobile:set.tabs.order")} scope="shared" note={t("mobile:set.tabs.orderHint")}>
          <Fact label={t("settings:splits.builtin.importantName")} value={t("settings:splits.builtin.firstBadge")} />
          {items.length > 0 && (
            <ReorderableList
              label={t("mobile:set.tabs.order")}
              messages={{
                handle: (title, position, total) => t("settings:splits.reorderHandle", { name: title, position, total }),
                up: (title) => t("mobile:settings.layout.up", { name: title }),
                down: (title) => t("mobile:settings.layout.down", { name: title }),
              }}
              items={items.map((x) => ({ id: name(x), title: x.name, icon: <span className={css.dot} style={{ background: x.kind === "label" ? x.label.color : (x.rule.color ?? "var(--accent)") }} /> }))}
              onReorder={(ids) => void reorder(ids)}
            />
          )}
          <Fact label={t("settings:splits.builtin.otherName")} value={t("settings:splits.builtin.lastBadge")} />
        </Group>
        <Group title={t("settings:splits.customSplits")} scope="shared">
          {items.map((x) => x.kind === "split" && (
            <LinkRow
              key={x.id}
              icon={<span className={css.dot} style={{ background: x.rule.color ?? "var(--accent)" }} />}
              label={x.name}
              hint={[
                (x.rule.condition || Object.keys(x.rule.query).length > 0) && describe(x.rule.condition ?? simplify(queryToCondition(x.rule.query))),
                x.rule.ai && t("settings:rules.aiCheckSummary", { text: x.rule.ai.instruction }),
                x.rule.target && t("settings:splits.routesTo", { target: targets.find(([k]) => k === x.rule.target)?.[1] ?? "" }),
              ].filter(Boolean).join(". ")}
              onClick={() => onOpen(x.id)}
            />
          ))}
          <LinkRow tone="accent" icon={<Plus size={22} strokeWidth={1.75} />} label={t("mobile:set.tabs.new")} onClick={() => onOpen(null)} />
        </Group>
      </Col>
      <Col>
        <Group title={t("settings:splits.hideWhenEmpty")} scope="shared" note={t("settings:splits.hideWhenEmptyHint")}>
          {own.map((x) => {
            const key = `${x.kind === "label" ? "l" : "s"}${x.id}`;
            return <ToggleRow key={key} label={x.name} on={hidden(key)} onChange={(on) => hide(key, on)} />;
          })}
          <ToggleRow label={t("settings:splits.builtin.otherName")} on={hidden("other")} onChange={(on) => hide("other", on)} />
        </Group>
        <Group title={t("mobile:set.tabs.bundles")} scope="shared">
          <Flip s={s} k="showBundles" label={t("settings:showBundles.label")} hint={t("settings:showBundles.hint")} />
          {s.showBundles && <Flip s={s} k="inlineBundles" label={t("settings:inlineBundles.label")} hint={t("settings:inlineBundles.hint")} />}
          {s.showBundles && <Flip s={s} k="hideTabsWithBundles" label={t("settings:hideTabsWithBundles.label")} hint={t("settings:hideTabsWithBundles.hint")} />}
        </Group>
        <Group title={t("settings:splits.autoLabelTabs")} scope="shared">
          <Flip s={s} k="showGmailLabelTabs" label={t("settings:gmailLabelTabs.label")} hint={t("settings:gmailLabelTabs.hint")} />
          <ActionRow
            label={t("settings:splits.relabel")}
            hint={t("mobile:set.tabs.relabelHint")}
            action={t("settings:ai.resortConfirmRun")}
            busy={sorting}
            onClick={() => void sort(async () => {
              say(t("settings:splits.relabeled", { count: await call("relabel_auto", {}) }));
              refreshMail();
            })}
          />
        </Group>
      </Col>
    </Cols>
  );
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function TabEditor({ s, rule, onClose }: { s: Settings; rule: SplitRule | null; onClose: () => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data: splits } = useSplits();
  const { data: labels } = useLabels();
  const own = (labels ?? []).filter((l) => !l.isAuto);
  const targets = useTargets().filter(([k]) => k !== `split:${rule?.id}`);
  const [name, setName] = useState(rule?.name ?? "");
  const [query, setQuery] = useState<SplitRuleQuery>(rule?.query ?? {});
  const [mode, setMode] = useState<"simple" | "advanced">(rule?.condition ? "advanced" : "simple");
  const [tree, setTree] = useState(() => asGroup(rule?.condition));
  const [target, setTarget] = useState(rule?.target ?? "");
  const [countAll, setCountAll] = useState(rule?.countAll === true);
  const [color, setColor] = useState(rule?.color ?? null);
  const [ask, setAsk] = useState(rule?.ai?.instruction ?? "");
  const [sure, setSure] = useState<number | null>(rule?.ai?.minConfidence ?? null);
  const [busy, run] = useBusy();
  const put = (p: Partial<SplitRuleQuery>) => setQuery((q) => ({ ...q, ...p }));

  // Only what is filled in is stored.
  const clean: SplitRuleQuery = Object.fromEntries(
    Object.entries({ ...query, labels: query.labels?.filter((id) => own.some((l) => l.id === id)) }).filter(([, v]) => (Array.isArray(v) ? v.length > 0 : v !== undefined)),
  );
  const condition: RuleCondition = mode === "advanced" ? simplify(tree) : queryToCondition(clean);
  const matches = conditionProblems(condition).length === 0;
  const filled = mode === "advanced" ? tree.of.length > 0 : Object.keys(clean).length > 0;
  const valid = name.trim() !== "" && (matches || (!filled && ask.trim() !== ""));
  const others = (splits ?? []).filter((x) => x.id !== rule?.id);
  const taken = [...others, ...(labels ?? []).filter((l) => l.isAuto)].some((x) => same(x.name, name));
  const claimed = mode === "simple" ? (query.senders ?? []).flatMap((sender) => {
    const owner = others.find((x) => x.query.senders?.some((o) => same(o, sender)));
    return owner ? [{ sender, name: owner.name }] : [];
  }) : [];

  const store = async () => {
    const saved = await call("save_split", {
      split: {
        id: rule?.id ?? null, name: name.trim(), position: rule?.position ?? nextTabPosition(splits, labels), query: clean,
        condition: mode === "advanced" && filled ? condition : null, target: target || null,
        ai: ask.trim() ? { instruction: ask.trim(), minConfidence: sure } : null,
        countAll: target ? false : countAll,
      },
    });
    if (color !== (rule?.color ?? null)) await call("set_split_color", { splitId: saved.id, color });
    if (saved.target != null && useUi.getState().splitId === saved.id) leaveTab();
    refreshMail();
    onClose();
  };

  return (
    <form
      className={css.form}
      onSubmit={(e) => {
        e.preventDefault();
        void run(store);
      }}
    >
      <Cols>
        <Col>
          <Input label={t("settings:splits.nameLabel")} placeholder={t("settings:splits.namePlaceholder")} maxLength={40} value={name} description={taken ? t("settings:splits.duplicateName", { name: name.trim() }) : undefined} onChange={(e) => setName(e.target.value)} />
          <Group title={t("mobile:set.tabs.what")} note={t(`settings:splits.mode.${mode}Hint`)}>
            <div className={css.block}>
              <Segmented
                bare
                label={t("mobile:set.tabs.what")}
                value={mode}
                options={[["simple", t("settings:splits.mode.simple")], ["advanced", t("settings:splits.mode.advanced")]]}
                onChange={(next) => {
                  // What was filled in comes along; a tree doesn't always fit back.
                  if (next === "advanced" && tree.of.length === 0) setTree(asGroup(simplify(queryToCondition(clean))));
                  setMode(next);
                }}
              />
            </div>
            {mode === "advanced" ? <div><ConditionEditor value={tree} onChange={setTree} /></div> : (
              <>
                <div className={`${css.block} ${css.form}`}>
                  <TagInput label={t("settings:splits.senderLabel")} placeholder="@github.com" value={query.senders ?? []} onValueChange={(senders) => put({ senders })} />
                  {claimed.map((c) => <p key={c.sender} role="status" className={css.hint} style={{ margin: 0 }}>{t("settings:splits.duplicateSender", c)}</p>)}
                  <TagInput label={t("settings:splits.excludeSenderLabel")} placeholder="boss@github.com" value={query.excludeSenders ?? []} onValueChange={(excludeSenders) => put({ excludeSenders })} />
                  <TagInput label={t("settings:splits.recipientLabel")} placeholder="sales@myco.com" value={query.recipients ?? []} onValueChange={(recipients) => put({ recipients })} />
                  <TagInput label={t("settings:splits.subjectLabel")} placeholder="invoice" value={query.subjectContains ?? []} onValueChange={(subjectContains) => put({ subjectContains })} />
                  {own.length > 0 && (
                    <div>
                      <p className={css.fieldLabel}>{t("settings:splits.labelLabel")}</p>
                      <ChipGroup label={t("settings:splits.labelLabel")} multiple maxVisible={12} options={own.map((l) => ({ value: String(l.id), label: l.name }))} value={(query.labels ?? []).map(String)} onValueChange={(ids) => put({ labels: ids.map(Number) })} />
                    </div>
                  )}
                </div>
                <PickRow
                  label={t("settings:splits.automatedLabel")}
                  value={query.isAutomated == null ? "any" : query.isAutomated ? "automated" : "human"}
                  options={(["any", "automated", "human"] as const).map((k) => [k, t(`settings:splits.automated.${k}`)])}
                  onChange={(k) => put({ isAutomated: k === "any" ? undefined : k === "automated" })}
                />
                <ToggleRow label={t("settings:splits.hasAttachmentLabel")} on={query.hasAttachment === true} onChange={(on) => put({ hasAttachment: on || undefined })} />
              </>
            )}
            {filled && <ConditionStatus condition={condition} />}
          </Group>
        </Col>
        <Col>
          <Group title={t("settings:rules.aiCheckLabel")}>
            <AiCheckFields s={s} feature="splits" instruction={ask} confidence={sure} onInstruction={setAsk} onConfidence={setSure} />
          </Group>
          <Group title={t("mobile:set.tabs.shown")}>
            <PickRow label={t("settings:splits.targetLabel")} value={target} options={[["", t("settings:splits.target.ownTab")], ...targets]} onChange={setTarget} />
            {!target && <ToggleRow label={t("settings:splits.countAllLabel")} on={countAll} onChange={setCountAll} />}
            {!target && <Swatches label={t("settings:labels.colorLabel")} value={color} auto={t("mobile:set.standard")} onChange={setColor} />}
          </Group>
          <div className={css.form}>
            <Button type="submit" size="lg" loading={busy} disabled={!valid}>{t(rule ? "settings:splits.saveChanges" : "mobile:set.tabs.create")}</Button>
            {!valid && <p role="status" className={css.hint} style={{ margin: 0 }}>{t(name.trim() ? "mobile:set.tabs.needMatch" : "mobile:set.tabs.needName")}</p>}
            {rule && (
              <ConfirmButton
                label={t("mobile:set.tabs.delete")}
                confirm={t("settings:splits.reallyDelete")}
                onConfirm={() => void run(async () => {
                  await call("delete_split", { splitId: rule.id });
                  if (useUi.getState().splitId === rule.id) leaveTab();
                  refreshMail();
                  onClose();
                })}
              />
            )}
          </div>
        </Col>
      </Cols>
    </form>
  );
}
