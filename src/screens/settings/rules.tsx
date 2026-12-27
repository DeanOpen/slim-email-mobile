import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@kit/button/button";
import { Input } from "@kit/input/input";
import { Switch } from "@kit/switch/switch";
import { Textarea } from "@kit/textarea/textarea";
import { call } from "@core/ipc/commands";
import type { AiAutomationAction, AiAutomationActionKind, AiAutomationRule, Settings, WebhookTestResult } from "@core/ipc/types";
import { automationRisk, automationRiskMessage } from "@core/lib/automationRisk";
import { conditionProblems, simplify } from "@core/lib/ruleCondition";
import { isWebhookToken, isWebhookUrl, normalizeWebhookToken, webhookHost, webhookOrigin, webhookTestOutcome } from "@core/lib/webhook";
import { useAiStatus, useLabels, useSplits, useTabTotals } from "@core/queries/hooks";
import { updateSettings } from "@core/queries/settings";
import { useUi } from "@core/stores/ui";
import { PasswordField } from "../../kit/password-field/password-field";
import { IconButton } from "../../ui/basics";
import { AiCheckFields, asGroup, ConditionEditor, ConditionStatus, useDescribe } from "./condition";
import { refreshMail } from "./mail-views";
import { newRule } from "./rule-draft";
import { ActionRow, Col, Cols, ConfirmButton, css, Group, LinkRow, PaneSheet, PickRow, say, ToggleRow, useBusy } from "./parts";

const KINDS: AiAutomationActionKind[] = ["add_label", "remove_label", "route_to", "mark_read", "star", "archive", "trash", "subject_prefix", "body_note", "webhook"];
const needsLabel = (k: string) => k === "add_label" || k === "remove_label";
const needsText = (k: string) => k === "subject_prefix" || k === "body_note";
const needsValue = (k: string) => needsLabel(k) || needsText(k) || k === "route_to";

/** The tabs mail can be filed into, by their stored name. */
export function useTargets(): [string, string][] {
  const { t } = useTranslation("inbox");
  const { data: labels } = useLabels();
  const { data: splits } = useSplits();
  return [
    ["important", t("split.important")],
    ...(splits ?? []).filter((x) => x.target == null).map((x): [string, string] => [`split:${x.id}`, x.name]),
    ...(labels ?? []).filter((l) => l.isAuto).map((l): [string, string] => [`label:${l.id}`, l.name]),
    ["other", t("split.other")],
  ];
}

function useActionText() {
  const { t } = useTranslation("settings");
  const { data: labels } = useLabels();
  const targets = useTargets();
  return (a: AiAutomationAction) => {
    const value = needsLabel(a.kind) ? labels?.find((l) => String(l.id) === a.value)?.name
      : a.kind === "route_to" ? targets.find(([k]) => k === a.value)?.[1]
        // Only the host: the rest of the address is often a secret.
        : a.kind === "webhook" ? webhookHost(a.value) : a.value;
    return value ? `${t(`ai.actions.${a.kind}`)}: ${value}` : t(`ai.actions.${a.kind}`);
  };
}

export function RulesPage({ s, onOpen }: { s: Settings; onOpen: (rule: AiAutomationRule) => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const describe = useDescribe();
  const actionText = useActionText();
  const { data: splits } = useSplits();
  const { data: totals } = useTabTotals(null);
  const [asking, setAsking] = useState(false);
  const [running, run] = useBusy();
  // "Create a rule" on an email starts one here.
  const seed = useUi((u) => u.ruleSeed);
  useEffect(() => {
    if (!seed) return;
    useUi.getState().set({ ruleSeed: null });
    onOpen(seed);
  }, [seed]);
  const risk = automationRisk(s.aiAutomationRules, s.aiCategorize, splits);
  const count = totals && totals.important + totals.other + [...Object.values(totals.splits), ...Object.values(totals.labels)].reduce((a, b) => a + b, 0);
  const rerun = () => {
    setAsking(false);
    void run(async () => {
      say(t("settings:ai.resorted", { count: await call("reroute_all", {}) }));
      refreshMail();
    });
  };
  return (
    <>
      <Group title={t("settings:rules.section")} scope="shared" note={t("settings:ai.automation.emptyHint")}>
        {s.aiAutomationRules.map((r) => (
          <div key={r.id} className={css.withSwitch}>
            <LinkRow
              label={r.name}
              hint={[
                [r.condition && describe(r.condition), r.instruction.trim() && t("settings:rules.aiCheckSummary", { text: r.instruction.trim() })].filter(Boolean).join(". "),
                r.actions.map(actionText).join(", "),
              ].filter(Boolean).join(" → ")}
              onClick={() => onOpen(structuredClone(r))}
            />
            <Switch
              aria-label={r.name}
              checked={r.enabled}
              onCheckedChange={(enabled) => void updateSettings((cur) => ({ aiAutomationRules: cur.aiAutomationRules.map((x) => (x.id === r.id ? { ...x, enabled } : x)) }))}
            />
          </div>
        ))}
        {s.aiAutomationRules.length === 0 && <p className={css.none}>{t("settings:ai.automation.emptyTitle")}</p>}
        <LinkRow tone="accent" icon={<Plus size={22} strokeWidth={1.75} />} label={t("settings:ai.automation.add")} onClick={() => onOpen(newRule())} />
      </Group>
      <Group title={t("mobile:set.rules.existing")}>
        <ActionRow label={t("settings:ai.resortLabel")} hint={t("mobile:set.rules.existingHint")} action={t("settings:ai.resortConfirmRun")} busy={running} onClick={() => (risk ? setAsking(true) : rerun())} />
      </Group>
      {asking && risk && (
        <PaneSheet title={t("settings:ai.resortLabel")} onClose={() => setAsking(false)}>
          <p className={css.pre}>{automationRiskMessage(risk, count, t)}</p>
          <Button size="lg" onClick={rerun}>{t("settings:ai.resort")}</Button>
        </PaneSheet>
      )}
    </>
  );
}

export function RuleEditor({ s, initial, onClose }: { s: Settings; initial: AiAutomationRule; onClose: () => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data: status } = useAiStatus();
  const [rule, setRule] = useState(initial);
  const [useCondition, setUseCondition] = useState(initial.condition != null || !initial.instruction);
  const [tree, setTree] = useState(() => asGroup(initial.condition));
  const [issues, setIssues] = useState<string[]>([]);
  const [drafting, draft] = useBusy();
  const [saving, runSave] = useBusy();
  const [testing, runTest] = useBusy();
  const [token, setToken] = useState("");
  const [forget, setForget] = useState(false);
  const [tested, setTested] = useState<{ key: string; result: WebhookTestResult } | null>(null);
  const patch = (p: Partial<AiAutomationRule>) => setRule((r) => ({ ...r, ...p }));

  const exists = s.aiAutomationRules.find((r) => r.id === rule.id);
  const hook = rule.actions.find((a) => a.kind === "webhook");
  const { data: stored, isLoading: asking } = useQuery({
    queryKey: ["ruleWebhookToken", rule.id],
    queryFn: () => call("has_rule_webhook_token", { ruleId: rule.id }),
    enabled: !!hook,
    staleTime: 0,
    gcTime: 0,
  });
  // A token belongs to the host it was entered for, and never follows the rule to another.
  const savedHook = exists?.actions.find((a) => a.kind === "webhook");
  const moved = !!savedHook && !!hook && webhookOrigin(hook.value) !== webhookOrigin(savedHook.value);
  const hasToken = stored === true && !forget && !moved;
  const fresh = normalizeWebhookToken(token);
  const testKey = [hook?.value.trim(), fresh, hasToken, rule.name.trim()].join("\n");
  const outcome = tested?.key === testKey ? webhookTestOutcome(tested.result) : null;
  const tokenOk = fresh === "" || isWebhookToken(fresh);

  const condition = useCondition && tree.of.length > 0 ? simplify(tree) : null;
  const instruction = rule.instruction.trim();
  const problem = !rule.name.trim() ? "needName"
    : condition && conditionProblems(condition).length ? "fixCondition"
      : !condition && !instruction ? "needMatch"
        : rule.actions.length === 0 || rule.actions.some((a) => needsValue(a.kind) && !a.value.trim()) ? "needActions"
          : hook && !isWebhookUrl(hook.value) ? "needWebhookUrl"
            : hook && !tokenOk ? "badWebhookToken" : null;

  const store = async () => {
    const saved: AiAutomationRule = { ...rule, name: rule.name.trim(), instruction, condition, readBody: instruction !== "" && rule.readBody === true };
    const keep = () => call("set_rule_webhook_token", { ruleId: saved.id, token: fresh });
    const changed = !!hook && (fresh !== "" || (forget && !moved));
    // Before the rule, so it never runs without its token. Moving to another
    // host drops the old token as the rule is saved, so then it goes after.
    if (changed && !moved) await keep();
    const ok = await updateSettings((cur) => ({
      aiAutomationRules: cur.aiAutomationRules.some((r) => r.id === saved.id) ? cur.aiAutomationRules.map((r) => (r.id === saved.id ? saved : r)) : [...cur.aiAutomationRules, saved],
    }));
    if (!ok) return;
    if (changed && moved) await keep();
    onClose();
  };

  const setAction = (i: number, a: AiAutomationAction) => patch({ actions: rule.actions.map((x, j) => (j === i ? a : x)) });
  const shift = (i: number, to: number) => {
    const actions = [...rule.actions];
    [actions[i], actions[to]] = [actions[to], actions[i]];
    patch({ actions });
  };

  return (
    <form
      className={css.form}
      onSubmit={(e) => {
        e.preventDefault();
        void runSave(store);
      }}
    >
      <Cols>
        <Col>
          <Input label={t("settings:rules.nameLabel")} placeholder={t("settings:rules.namePlaceholder")} value={rule.name} onChange={(e) => patch({ name: e.target.value })} />
          {status?.configured && (
            <Group title={t("settings:rules.describeLabel")} note={t("settings:rules.draftHint")}>
              <div className={`${css.block} ${css.form}`}>
                <Textarea
                  label={t("settings:ai.automation.promptLabel")}
                  rows={3}
                  placeholder={t("settings:ai.automation.promptPlaceholder")}
                  value={rule.sourcePrompt}
                  onChange={(e) => patch({ sourcePrompt: e.target.value })}
                />
                <Button
                  type="button"
                  variant="secondary"
                  loading={drafting}
                  disabled={!rule.sourcePrompt.trim()}
                  onClick={() => void draft(async () => {
                    const plan = await call("ai_plan_automation", { prompt: rule.sourcePrompt.trim() });
                    setIssues(plan.supported ? [] : plan.issues);
                    if (plan.supported) patch({ name: rule.name.trim() || plan.name, instruction: plan.instruction, actions: plan.actions });
                  })}
                >
                  {t("settings:rules.draftIt")}
                </Button>
                {issues.map((x) => <p key={x} role="alert" className={css.error}>{x}</p>)}
              </div>
            </Group>
          )}
          <Group title={t("settings:rules.when")}>
            <ToggleRow label={t("settings:rules.useCondition")} hint={useCondition ? undefined : t("mobile:set.rules.conditionHint")} on={useCondition} onChange={setUseCondition} />
            {useCondition && (
              <div>
                <ConditionEditor value={tree} onChange={setTree} />
                {condition && <ConditionStatus condition={condition} />}
              </div>
            )}
            <AiCheckFields s={s} feature="rules" instruction={rule.instruction} confidence={rule.minConfidence} onInstruction={(x) => patch({ instruction: x })} onConfidence={(minConfidence) => patch({ minConfidence })} />
            {instruction && <ToggleRow label={t("settings:rules.readBody")} hint={t("mobile:set.rules.readBodyHint")} on={rule.readBody === true} onChange={(readBody) => patch({ readBody })} />}
          </Group>
        </Col>
        <Col>
          {rule.actions.map((a, i) => (
            <Group key={i} title={t("mobile:set.rules.step", { n: i + 1 })}>
              <PickRow
                label={t("settings:rules.actionKind")}
                value={a.kind}
                options={KINDS.filter((k) => k !== "webhook" || !hook || a === hook).map((k): [AiAutomationActionKind, string] => [k, t(`settings:ai.actions.${k}`)])}
                onChange={(kind) => kind !== a.kind && setAction(i, { kind, value: "" })}
              />
              <ActionValue action={a} onChange={(value) => setAction(i, { ...a, value })} />
              {a === hook && (
                <div className={`${css.block} ${css.form}`}>
                  <PasswordField
                    label={t("settings:rules.webhookToken")}
                    description={t(moved && stored ? "settings:rules.webhookTokenMoved" : hasToken ? "settings:rules.webhookTokenSaved" : "mobile:set.rules.tokenHint")}
                    autoComplete="off"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                  />
                  <div className={css.pair}>
                    {hasToken && <Button type="button" variant="secondary" onClick={() => setForget(true)}>{t("settings:rules.webhookTokenForget")}</Button>}
                    <Button
                      type="button"
                      variant="secondary"
                      loading={testing}
                      disabled={asking || !isWebhookUrl(a.value) || !tokenOk}
                      onClick={() => void runTest(async () => {
                        const result = await call("test_rule_webhook", { ruleId: rule.id, ruleName: rule.name.trim(), url: a.value.trim(), token: fresh, useSavedToken: hasToken && fresh === "" });
                        setTested({ key: testKey, result });
                      })}
                    >
                      {t("settings:rules.webhookTest")}
                    </Button>
                  </div>
                  {outcome && <p role="status" className={outcome.ok ? css.hint : css.error}>{t(`settings:rules.${outcome.key}`, outcome.values)} {outcome.withoutToken && t("settings:rules.webhookTestNoToken")}</p>}
                  <p className={css.hint} style={{ margin: 0 }}>{t("settings:rules.webhookHint")}</p>
                </div>
              )}
              <div className={css.tail}>
                {i > 0 && <IconButton icon={ArrowUp} label={t("mobile:set.rules.up", { n: i + 1 })} onClick={() => shift(i, i - 1)} />}
                {i < rule.actions.length - 1 && <IconButton icon={ArrowDown} label={t("mobile:set.rules.down", { n: i + 1 })} onClick={() => shift(i, i + 1)} />}
                <IconButton icon={Trash2} label={t("settings:rules.removeAction", { action: t(`settings:ai.actions.${a.kind}`) })} onClick={() => patch({ actions: rule.actions.filter((_, j) => j !== i) })} />
              </div>
            </Group>
          ))}
          <Button type="button" variant="secondary" onClick={() => patch({ actions: [...rule.actions, { kind: "add_label", value: "" }] })}>
            <Plus size={18} strokeWidth={1.75} aria-hidden />{t("settings:rules.addAction")}
          </Button>
          <div className={css.form}>
            <Button type="submit" size="lg" loading={saving} disabled={!!problem}>{t("settings:rules.save")}</Button>
            {problem && <p role="status" className={css.hint} style={{ margin: 0 }}>{t(`settings:rules.${problem}`)}</p>}
            {exists && (
              <ConfirmButton
                label={t("mobile:set.rules.delete")}
                confirm={t("settings:splits.reallyDelete")}
                onConfirm={() => {
                  void updateSettings((cur) => ({ aiAutomationRules: cur.aiAutomationRules.filter((r) => r.id !== rule.id) }));
                  onClose();
                }}
              />
            )}
          </div>
        </Col>
      </Cols>
    </form>
  );
}

function ActionValue({ action: a, onChange }: { action: AiAutomationAction; onChange: (value: string) => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data: labels } = useLabels();
  const targets = useTargets();
  if (needsLabel(a.kind)) {
    const own = (labels ?? []).filter((l) => !l.isAuto).map((l): [string, string] => [String(l.id), l.name]);
    return <PickRow label={t("mobile:set.rules.label")} value={a.value} options={a.value ? own : [["", t("settings:rules.pickLabel")], ...own]} onChange={onChange} />;
  }
  if (a.kind === "route_to") return <PickRow label={t("settings:labels.tab")} value={a.value} options={a.value ? targets : [["", t("settings:rules.pickTab")], ...targets]} onChange={onChange} />;
  if (needsText(a.kind)) return <div className={css.block}><Input label={t("mobile:set.rules.text")} value={a.value} onChange={(e) => onChange(e.target.value)} /></div>;
  if (a.kind === "webhook") {
    return (
      <div className={css.block}>
        <Input label={t("settings:rules.webhookUrl")} inputMode="url" autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="https://" value={a.value} onChange={(e) => onChange(e.target.value)} />
      </div>
    );
  }
  return null;
}
