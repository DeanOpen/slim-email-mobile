import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { Button } from "@kit/button/button";
import { Input } from "@kit/input/input";
import { Textarea } from "@kit/textarea/textarea";
import { call } from "@core/ipc/commands";
import type { ConditionPreview, RuleCondition, Settings, TextOp } from "@core/ipc/types";
import { conditionProblems, emptyLeaf, isGroup, RULE_MAX_DEPTH, type LeafKind } from "@core/lib/ruleCondition";
import { useAiStatus, useLabels } from "@core/queries/hooks";
import { describeCondition, unwrap, wrap } from "./describe";
import { css, LinkRow, PaneSheet, PickRow, Segmented, ToggleRow } from "./parts";
import { CONFIDENCE } from "./sorting";

export type GroupNode = Extract<RuleCondition, { kind: "all" | "any" }>;
type Leaf = Exclude<RuleCondition, { kind: "all" | "any" | "not" }>;

export const asGroup = (c: RuleCondition | null | undefined): GroupNode => (!c ? { kind: "all", of: [] } : isGroup(c) ? c : { kind: "all", of: [c] });

const FIELDS: LeafKind[] = ["sender", "recipient", "subject", "label", "isAutomated", "hasAttachment"];
const OPS: TextOp[] = ["contains", "equals", "startsWith", "endsWith"];
/** Says a condition in words. */
export function useDescribe() {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data: labels } = useLabels();
  return (c: RuleCondition) => describeCondition(c, t, labels ?? []);
}

/** Tests and groups of tests. Each test opens in a sheet, so nothing has to fit on one line. */
export function ConditionEditor({ value, onChange, not = false, onNot, onRemove, depth = 1 }: {
  value: GroupNode; onChange: (g: GroupNode) => void; not?: boolean; onNot?: (kind: GroupNode["kind"], not: boolean) => void; onRemove?: () => void; depth?: number;
}) {
  const { t } = useTranslation(["mobile", "settings"]);
  const describe = useDescribe();
  const { data: labels } = useLabels();
  const own = (labels ?? []).filter((l) => !l.isAuto);
  const [open, setOpen] = useState<{ at: number; leaf: Leaf; not: boolean } | null>(null);
  const put = (at: number, c: RuleCondition | null) => {
    const of = [...value.of];
    if (c) of[at] = c;
    else of.splice(at, 1);
    onChange({ ...value, of });
  };
  // "Not all" can come from the desktop: show it, but don't offer it.
  const mode = !not ? value.kind : value.kind === "any" ? "none" : "some";
  return (
    <>
      <div className={css.block}>
        <Segmented
          bare
          label={t("mobile:set.cond.match")}
          value={mode}
          options={[["all", t("mobile:set.cond.all")], ["any", t("mobile:set.cond.any")], ...(onNot ? [["none", t("mobile:set.cond.none")] as [string, string]] : []), ...(mode === "some" ? [["some", t("mobile:set.cond.some")] as [string, string]] : [])]}
          onChange={(m) => {
            if (m === "some") return;
            const kind = m === "all" ? "all" : "any";
            if (onNot) onNot(kind, m === "none");
            else onChange({ ...value, kind });
          }}
        />
      </div>
      {value.of.map((c, i) => {
        const [node, turned] = unwrap(c);
        return isGroup(node) ? (
          <div key={i} className={css.nested}>
            <ConditionEditor
              value={node}
              not={turned}
              depth={depth + 1}
              onChange={(g) => put(i, wrap(g, turned))}
              onNot={(kind, n) => put(i, wrap({ ...node, kind }, n))}
              onRemove={() => put(i, null)}
            />
          </div>
        ) : (
          <LinkRow key={i} label={describe(c)} onClick={() => setOpen({ at: i, leaf: node, not: turned })} />
        );
      })}
      <div className={css.adds}>
        <Button type="button" size="sm" variant="secondary" onClick={() => setOpen({ at: value.of.length, leaf: emptyLeaf("sender") as Leaf, not: false })}>
          <Plus size={16} strokeWidth={1.75} aria-hidden />{t("settings:splits.cond.addCondition")}
        </Button>
        {depth < RULE_MAX_DEPTH - 1 && (
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ ...value, of: [...value.of, { kind: value.kind === "all" ? "any" : "all", of: [] }] })}>
            <Plus size={16} strokeWidth={1.75} aria-hidden />{t("settings:splits.cond.addGroup")}
          </Button>
        )}
        {onRemove && <Button type="button" size="sm" variant="ghost" onClick={onRemove}>{t("mobile:set.cond.removeGroup")}</Button>}
      </div>
      {open && (
        <PaneSheet title={t("settings:splits.cond.addCondition")} onClose={() => setOpen(null)}>
          <LeafForm
            leaf={open.leaf}
            not={open.not}
            labels={own}
            onSave={(leaf, n) => {
              put(open.at, wrap(leaf, n));
              setOpen(null);
            }}
            onRemove={open.at < value.of.length ? () => {
              put(open.at, null);
              setOpen(null);
            } : undefined}
          />
        </PaneSheet>
      )}
    </>
  );
}

function LeafForm({ leaf: first, not: firstNot, labels, onSave, onRemove }: { leaf: Leaf; not: boolean; labels: { id: number; name: string }[]; onSave: (leaf: Leaf, not: boolean) => void; onRemove?: () => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const [leaf, setLeaf] = useState(first);
  const [not, setNot] = useState(firstNot);
  const text = leaf.kind === "sender" || leaf.kind === "recipient" || leaf.kind === "subject";
  return (
    <div className={css.form}>
      <div className={css.group}>
        <PickRow
          label={t("settings:splits.cond.field")}
          value={leaf.kind}
          options={FIELDS.filter((k) => k !== "label" || labels.length > 0).map((k): [LeafKind, string] => [k, t(`settings:splits.cond.fields.${k}`)])}
          onChange={(kind) => setLeaf(emptyLeaf(kind, labels[0]?.id) as Leaf)}
        />
        {text && <PickRow label={t("settings:splits.cond.op")} value={leaf.op} options={OPS.map((op): [TextOp, string] => [op, t(`settings:splits.cond.ops.${op}`)])} onChange={(op) => setLeaf({ ...leaf, op })} />}
        {leaf.kind === "label" && <PickRow label={t("settings:labels.nameLabel")} value={leaf.id} options={labels.map((l): [number, string] => [l.id, l.name])} onChange={(id) => setLeaf({ kind: "label", id })} />}
        {(leaf.kind === "isAutomated" || leaf.kind === "hasAttachment")
          ? <ToggleRow label={t(`settings:splits.cond.fields.${leaf.kind}`)} on={leaf.value !== not} onChange={(value) => { setNot(false); setLeaf({ ...leaf, value }); }} />
          : <ToggleRow label={t("mobile:set.cond.turn")} hint={t("mobile:set.cond.turnHint")} on={not} onChange={setNot} />}
      </div>
      {text && (
        <Input
          label={t("settings:splits.cond.value")}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          placeholder={t(`settings:splits.cond.placeholders.${leaf.kind}`)}
          value={leaf.value}
          onChange={(e) => setLeaf({ ...leaf, value: e.target.value })}
        />
      )}
      <Button type="button" size="lg" disabled={text && !leaf.value.trim()} onClick={() => onSave(leaf, not)}>{t("mobile:set.done")}</Button>
      {onRemove && <Button type="button" variant="secondary" onClick={onRemove}>{t("settings:splits.cond.remove")}</Button>}
    </div>
  );
}

/** What is wrong with a condition, or how much recent mail it matches. */
export function ConditionStatus({ condition }: { condition: RuleCondition }) {
  const { t } = useTranslation("settings");
  const problems = conditionProblems(condition);
  const key = problems.length ? null : JSON.stringify(condition);
  const [hit, setHit] = useState<{ key: string; result: ConditionPreview } | null>(null);
  useEffect(() => {
    if (!key) return;
    let gone = false;
    const timer = setTimeout(() => {
      call("preview_split_condition", { condition: JSON.parse(key), limit: 3 }).then((result) => !gone && setHit({ key, result }), () => {});
    }, 350);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [key]);
  const text = problems.length
    ? problems.map((p) => t(`splits.cond.problems.${p}`)).join(" ")
    : hit?.key === key && [t("splits.preview.matches", { count: hit!.result.total, scanned: hit!.result.scanned }), ...hit!.result.samples.map((x) => x.subject || x.fromAddr)].join(". ");
  return <p role="status" className={css.note} style={{ paddingBottom: 12 }}>{text}</p>;
}

/** A yes or no question for the AI, and how sure it has to be. */
export function AiCheckFields({ s, instruction, confidence, onInstruction, onConfidence, feature }: {
  s: Settings; instruction: string; confidence: number | null | undefined; onInstruction: (text: string) => void; onConfidence: (n: number | null) => void; feature: "rules" | "splits";
}) {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data: status } = useAiStatus();
  const decides = status?.decisionConfigured && (feature === "rules" ? s.decisionUseRules : s.decisionUseSplits);
  const by = decides
    ? t("settings:rules.answeredByDecision", { model: status.decisionModel })
    : status?.configured ? t("mobile:set.cond.byChat", { model: status.model }) : t("settings:rules.answeredByNone");
  return (
    <>
      <div className={css.block}>
        <Textarea
          label={t("settings:rules.aiCheckLabel")}
          rows={3}
          description={instruction.trim() ? by : t(`settings:rules.aiCheckHint_${feature}`)}
          placeholder={t("settings:rules.aiCheckPlaceholder")}
          value={instruction}
          onChange={(e) => onInstruction(e.target.value)}
        />
      </div>
      {instruction.trim() !== "" && (
        <PickRow
          label={t("settings:decision.confidenceLabel")}
          value={confidence ?? 0}
          options={[[0, t("mobile:set.cond.usual", { pct: Math.round(s.decisionMinConfidence * 100) })], ...CONFIDENCE]}
          onChange={(n) => onConfidence(n || null)}
        />
      )}
    </>
  );
}
