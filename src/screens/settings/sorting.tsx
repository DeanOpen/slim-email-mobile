import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { Button } from "@kit/button/button";
import { Input } from "@kit/input/input";
import { Textarea } from "@kit/textarea/textarea";
import { call } from "@core/ipc/commands";
import type { DecisionEndpoint, DecisionTestResult, Label, Settings } from "@core/ipc/types";
import { nextLabelColor } from "@core/lib/labelColors";
import { queryClient } from "@core/queries/client";
import { useAiStatus, useLabels } from "@core/queries/hooks";
import { updateSettings } from "@core/queries/settings";
import { ChipGroup } from "../../kit/chip-group/chip-group";
import { PasswordField } from "../../kit/password-field/password-field";
import { modelFor, useTiers } from "./ai";
import { refreshMail } from "./mail-views";
import {
  ActionRow, Col, Cols, ConfirmButton, css, Flip, Group, LinkRow, Note, PaneSheet, PickRow, save, say, Segmented, Swatches, TextRow, useBusy,
} from "./parts";

const BUILTIN = ["ComailAutoMarketing", "ComailAutoNews", "ComailAutoSocial", "ComailAutoPitch"];
/** 50% to 95%, in steps of five. */
export const CONFIDENCE = Array.from({ length: 10 }, (_, i): [number, string] => [(50 + i * 5) / 100, `${50 + i * 5}%`]);

export function SortingPage({ s }: { s: Settings }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data: status } = useAiStatus();
  const tiers = useTiers();
  const chat = s.aiModel || t("settings:ai.state.noModel");
  return (
    <Cols>
      <Col>
        <Group title={t("settings:ai.categorizeSection")} scope="shared">
          <Flip s={s} k="autoLabelsEnabled" label={t("settings:autoLabels.label")} hint={t("settings:autoLabels.hint")} />
          <Flip s={s} k="aiCategorize" label={t("settings:ai.categorizeLabel")} hint={t("settings:ai.categorizeHint")} />
          <PickRow label={t("settings:ai.routeCategorize")} hint={modelFor(s, s.aiTierCategorize)} value={s.aiTierCategorize} options={tiers} onChange={(aiTierCategorize) => save({ aiTierCategorize })} />
          <TextRow
            long
            label={t("settings:ai.categoryPromptLabel")}
            about={t("settings:ai.categoryPromptHint")}
            placeholder={t("settings:ai.categoryPromptPlaceholder")}
            value={s.aiCategoryPrompt}
            detail={t(s.aiCategoryPrompt ? "mobile:set.custom" : "mobile:set.standard")}
            onSave={(aiCategoryPrompt) => save({ aiCategoryPrompt })}
          />
        </Group>
        <Categories s={s} hasAi={!!status?.configured || !!status?.decisionConfigured} />
      </Col>
      <Col>
        <Chain s={s} />
        <Group title={t("settings:decision.useForLabel")} scope="shared" note={t("settings:decision.useForHint")}>
          <Flip s={s} k="decisionUseCategories" label={t("settings:decision.useFor.categories")} />
          <Flip s={s} k="decisionUseRules" label={t("settings:decision.useFor.rules")} />
          <Flip s={s} k="decisionUseSplits" label={t("mobile:set.sort.tabChecks")} />
          <PickRow label={t("settings:decision.confidenceLabel")} hint={t("settings:decision.confidenceHint")} value={Math.round(s.decisionMinConfidence * 20) / 20} options={CONFIDENCE} onChange={(decisionMinConfidence) => save({ decisionMinConfidence })} />
          <Flip s={s} k="decisionChatFallback" label={t("settings:decision.chatFallbackLabel")} hint={status?.configured ? t("settings:decision.chatFallbackHint", { model: chat }) : t("settings:decision.chatFallbackNone")} />
        </Group>
      </Col>
    </Cols>
  );
}

function Categories({ s, hasAi }: { s: Settings; hasAi: boolean }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data: labels } = useLabels();
  const [open, setOpen] = useState<Label | "new" | null>(null);
  const [restoring, restore] = useBusy();
  const shown = (labels ?? []).filter((l) => l.isAuto).sort((a, b) => a.position - b.position);
  const missing = labels ? BUILTIN.filter((k) => !shown.some((l) => l.keyword === k)).length : 0;
  return (
    <Group title={t("settings:categories.section")} scope="shared" note={hasAi ? t("settings:categories.intro") : t("settings:categories.needsAi")}>
      {shown.map((l) => (
        <LinkRow
          key={l.id}
          icon={<span className={css.dot} style={{ background: l.color }} />}
          label={l.name}
          hint={s.aiCategoryDescriptions[l.keyword] || (BUILTIN.includes(l.keyword) ? t(`settings:categories.builtin.${l.keyword}`) : undefined)}
          onClick={() => setOpen(l)}
        />
      ))}
      {missing > 0 && (
        <ActionRow
          label={t("mobile:set.sort.missing", { count: missing })}
          action={t("mobile:set.restore")}
          busy={restoring}
          onClick={() => void restore(async () => {
            say(t("settings:splits.restoredDefaults", { count: await call("restore_auto_labels", {}) }));
            refreshMail();
          })}
        />
      )}
      {hasAi && <LinkRow tone="accent" icon={<Plus size={22} strokeWidth={1.75} />} label={t("settings:categories.add")} onClick={() => setOpen("new")} />}
      {open && (
        <PaneSheet title={open === "new" ? t("settings:categories.add") : open.name} onClose={() => setOpen(null)}>
          <CategoryForm s={s} label={open === "new" ? null : open} color={nextLabelColor(labels?.length ?? 0)} onClose={() => setOpen(null)} />
        </PaneSheet>
      )}
    </Group>
  );
}

function CategoryForm({ s, label, color: first, onClose }: { s: Settings; label: Label | null; color: string; onClose: () => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const [name, setName] = useState(label?.name ?? "");
  const [about, setAbout] = useState((label && s.aiCategoryDescriptions[label.keyword]) ?? "");
  const [color, setColor] = useState(label?.color ?? first);
  const [busy, run] = useBusy();
  const builtin = !!label && BUILTIN.includes(label.keyword);
  const done = (work: () => Promise<unknown>) => void run(work).then((ok) => {
    refreshMail();
    if (ok) onClose();
  });
  return (
    <form
      className={css.form}
      onSubmit={(e) => {
        e.preventDefault();
        done(async () => {
          if (!label) {
            await call("create_category", { name: name.trim(), color, description: about.trim() });
            return queryClient.invalidateQueries({ queryKey: ["settings"] });
          }
          if (name.trim() !== label.name || color !== label.color) {
            await call("save_label", { label: { id: label.id, name: name.trim(), color, position: label.position, isAuto: true } });
          }
          return updateSettings((cur) => {
            const { [label.keyword]: _old, ...rest } = cur.aiCategoryDescriptions;
            return { aiCategoryDescriptions: about.trim() ? { ...rest, [label.keyword]: about.trim() } : rest };
          });
        });
      }}
    >
      <Input label={t("settings:splits.nameLabel")} placeholder={t("settings:categories.namePlaceholder")} value={name} onChange={(e) => setName(e.target.value)} />
      <Textarea
        label={t("mobile:set.sort.belongs")}
        rows={4}
        description={builtin ? t("mobile:set.sort.blank") : undefined}
        placeholder={builtin ? t(`settings:categories.builtin.${label.keyword}`) : t("settings:categories.descriptionPlaceholder")}
        value={about}
        onChange={(e) => setAbout(e.target.value)}
      />
      <Swatches bare label={t("settings:labels.colorLabel")} value={color} onChange={(c) => c && setColor(c)} />
      <Button type="submit" size="lg" loading={busy} disabled={!name.trim()}>{t("mobile:settings.ai.save")}</Button>
      {label && <ConfirmButton label={t("mobile:set.sort.remove")} confirm={t("settings:labels.reallyDelete")} onConfirm={() => done(() => call("delete_label", { labelId: label.id }))} />}
    </form>
  );
}

const SUGGESTED: Record<DecisionEndpoint["provider"], string[]> = {
  openrouter: ["typesafe/jev-1.14", "~typesafe/jev-latest", "typesafe/jev-1.13", "openai/gpt-6-luna-decisions", "liquid/d1"],
  openai: ["gpt-6-luna"],
  custom: [],
};
const FRESH: DecisionEndpoint = { provider: "openrouter", model: SUGGESTED.openrouter[0], baseUrl: "", format: "openrouter" };

/** The decision model and its backups as one list, first tried first. */
function chainOf(s: Settings): DecisionEndpoint[] {
  const first = s.decisionProvider === "off" ? [] : [{ provider: s.decisionProvider, model: s.decisionModel, baseUrl: s.decisionBaseUrl, format: s.decisionFormat }];
  return [...first, ...s.decisionBackups];
}
function saveChain([first, ...rest]: DecisionEndpoint[]) {
  return updateSettings(first
    ? { decisionProvider: first.provider, decisionModel: first.model, decisionBaseUrl: first.baseUrl, decisionFormat: first.format === "openai" ? "openai" : "openrouter", decisionBackups: rest }
    : { decisionProvider: "off", decisionBackups: [] }).then(() => queryClient.invalidateQueries({ queryKey: ["aiStatus"] }));
}

function Chain({ s }: { s: Settings }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const chain = chainOf(s);
  const [open, setOpen] = useState<number | null>(null);
  const [results, setResults] = useState<DecisionTestResult[] | null>(null);
  const [testing, test] = useBusy();
  const now = JSON.stringify(chain);
  // Answers are about the providers that were asked.
  useEffect(() => setResults(null), [now]);
  const name = (p: DecisionEndpoint["provider"]) => ({ openrouter: "OpenRouter", openai: "OpenAI", custom: t("settings:ai.customProvider") })[p];
  const answer = (r?: DecisionTestResult) =>
    r && (r.ok ? t("settings:decision.testOk", { model: r.model, ms: r.latencyMs, pct: Math.round(r.probability * 100) }) : t("settings:decision.testFailedOne", { detail: r.error }));
  return (
    <Group title={t("settings:decision.section")} scope="shared" note={t(chain.length ? "settings:decision.chainHint" : "settings:decision.introShort")}>
      {chain.map((ep, i) => (
        <LinkRow
          key={i}
          label={i === 0 ? t("settings:decision.primary") : t("settings:decision.backupN", { n: i })}
          hint={answer(results?.[i]) ?? [name(ep.provider), ep.model].filter(Boolean).join(", ")}
          onClick={() => setOpen(i)}
        />
      ))}
      {chain.length > 0 && (
        <ActionRow label={t("settings:decision.testAll")} action={t("mobile:set.test")} busy={testing} onClick={() => void test(async () => setResults(await call("test_decision_provider", {})))} />
      )}
      <LinkRow tone="accent" icon={<Plus size={22} strokeWidth={1.75} />} label={t(chain.length ? "settings:decision.addBackup" : "settings:decision.addProvider")} onClick={() => setOpen(chain.length)} />
      {open != null && (
        <PaneSheet title={open === 0 ? t("settings:decision.section") : t("settings:decision.backupN", { n: open })} onClose={() => setOpen(null)}>
          <EndpointForm
            initial={chain[open] ?? FRESH}
            onSave={(ep) => {
              void saveChain(chain[open] ? chain.map((x, i) => (i === open ? ep : x)) : [...chain, ep]);
              setOpen(null);
            }}
            onFirst={open > 0 && chain[open] ? () => {
              void saveChain([chain[open], ...chain.filter((_, i) => i !== open)]);
              setOpen(null);
            } : undefined}
            onRemove={chain[open] ? () => {
              void saveChain(chain.filter((_, i) => i !== open));
              setOpen(null);
            } : undefined}
          />
        </PaneSheet>
      )}
    </Group>
  );
}

function EndpointForm({ initial, onSave, onFirst, onRemove }: { initial: DecisionEndpoint; onSave: (ep: DecisionEndpoint) => void; onFirst?: () => void; onRemove?: () => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const [ep, setEp] = useState(initial);
  const [key, setKey] = useState<string | null>(null);
  const [busy, run] = useBusy();
  const plain = { autoCapitalize: "none", autoComplete: "off", spellCheck: false } as const;
  return (
    <form
      className={css.form}
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          if (key != null) {
            await call("set_decision_key", { provider: ep.provider, apiKey: key.trim() });
            say(t(key.trim() ? "settings:decision.keySaved" : "settings:decision.keyCleared"));
          }
        }).then((ok) => ok && onSave({ ...ep, model: ep.model.trim(), baseUrl: ep.baseUrl.trim() }));
      }}
    >
      <Segmented<DecisionEndpoint["provider"]>
        bare
        label={t("settings:decision.providerLabel")}
        value={ep.provider}
        options={[["openrouter", "OpenRouter"], ["openai", "OpenAI"], ["custom", t("mobile:set.custom")]]}
        onChange={(provider) => setEp({ provider, model: SUGGESTED[provider][0] ?? "", baseUrl: "", format: provider === "openai" ? "openai" : "openrouter" })}
      />
      {ep.provider === "custom" && (
        <>
          <Input {...plain} label={t("settings:decision.urlLabel")} placeholder="https://" value={ep.baseUrl} onChange={(e) => setEp({ ...ep, baseUrl: e.target.value })} />
          <div>
            <p className={css.fieldLabel}>{t("settings:decision.formatLabel")}</p>
            <Segmented bare label={t("settings:decision.formatLabel")} value={ep.format || "openrouter"} options={[["openrouter", t("settings:decision.format.openrouter")], ["openai", t("settings:decision.format.openai")]]} onChange={(format) => setEp({ ...ep, format })} />
          </div>
        </>
      )}
      <Input {...plain} label={t("settings:decision.modelLabel")} value={ep.model} onChange={(e) => setEp({ ...ep, model: e.target.value })} />
      {SUGGESTED[ep.provider].length > 1 && (
        <ChipGroup
          label={t("mobile:set.ai.models")}
          options={SUGGESTED[ep.provider].map((m) => ({ value: m, label: m.split("/").pop()! }))}
          value={[ep.model]}
          onValueChange={([model]) => model && setEp({ ...ep, model })}
        />
      )}
      {key == null
        ? <Button type="button" variant="secondary" onClick={() => setKey("")}>{t("mobile:set.sort.ownKey")}</Button>
        : <PasswordField label={t("settings:decision.keyLabel")} description={t(ep.provider === "openai" ? "mobile:settings.ai.keyHint" : "mobile:set.sort.keyHint")} autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} />}
      <Button type="submit" size="lg" loading={busy} disabled={ep.provider === "custom" && !/^https?:\/\/./.test(ep.baseUrl.trim())}>{t("mobile:settings.ai.save")}</Button>
      {onFirst && <Button type="button" variant="secondary" onClick={onFirst}>{t("mobile:set.sort.first")}</Button>}
      {onRemove && <ConfirmButton label={t("settings:decision.remove")} confirm={t("mobile:set.removeSure")} onConfirm={onRemove} />}
      {!onRemove && ep.provider === "openrouter" && key == null && <Note>{t("mobile:set.sort.keyHint")}</Note>}
    </form>
  );
}
