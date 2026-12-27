import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@kit/button/button";
import { RadioGroup } from "@kit/radio-group/radio-group";
import { SearchField } from "@kit/search-field/search-field";
import { call } from "@core/ipc/commands";
import type { AiTier, Settings } from "@core/ipc/types";
import { splitModelTags, tagsFor, toggleModelTag, type ModelTag } from "@core/lib/modelTags";
import { usesOpenRouter } from "@core/lib/openrouter";
import { usageSeries, type UsageRange } from "@core/lib/aiUsageSeries";
import { dateLocale } from "@core/lib/dateLocale";
import { queryClient } from "@core/queries/client";
import { useAiModels, useAiStatus, useAiUsage, useLearnVoice } from "@core/queries/hooks";
import { updateSettings } from "@core/queries/settings";
import { ChipGroup } from "../../kit/chip-group/chip-group";
import { PasswordField } from "../../kit/password-field/password-field";
import { useConnection } from "../onboarding/connection";
import { Bars } from "./bars";
import {
  ActionRow, Col, Cols, complain, ConfirmButton, css, Fact, Flip, Group, LinkRow, Note, PaneSheet, PickRow, save, say, Segmented, TextRow, useBusy,
} from "./parts";

const APPLE = "apple://intelligence";

/** Address and first model of each known provider. */
const PROVIDERS: { url: string; name: string; model?: string }[] = [
  { url: APPLE, name: "Apple Intelligence", model: "apple-intelligence" },
  { url: "https://openrouter.ai/api/v1", name: "OpenRouter", model: "openai/gpt-6-luna" },
  { url: "https://api.anthropic.com/v1", name: "Anthropic", model: "claude-sonnet-5-5" },
  { url: "https://api.openai.com/v1", name: "OpenAI", model: "gpt-6-luna" },
  { url: "https://generativelanguage.googleapis.com/v1beta/openai", name: "Google Gemini", model: "gemini-flash-latest" },
  { url: "https://api.mistral.ai/v1", name: "Mistral", model: "mistral-large-latest" },
  { url: "https://api.groq.com/openai/v1", name: "Groq", model: "openai/gpt-oss-120b" },
  { url: "https://api.deepseek.com/v1", name: "DeepSeek", model: "deepseek-v4.1-flash" },
  { url: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1", name: "Alibaba Qwen", model: "qwen-plus" },
  { url: "https://api.moonshot.ai/v1", name: "Kimi", model: "kimi-k3" },
  { url: "https://api.minimax.io/v1", name: "MiniMax", model: "MiniMax-M3" },
  { url: "https://api.z.ai/api/paas/v4", name: "Z.ai", model: "glm-5.3" },
  { url: "http://localhost:11434/v1", name: "Ollama" },
  { url: "http://localhost:1234/v1", name: "LM Studio" },
];

const TIERS = [["instant", "aiModelInstant"], ["cheap", "aiModelCheap"], ["intelligent", "aiModelIntelligent"]] as const;
const JOBS = [["ask", "aiTierAsk"], ["draft", "aiTierDraft"], ["summarize", "aiTierSummarize"], ["voice", "aiTierVoice"]] as const;

/** Whether the AI is ready, and its models, after the provider or key changed. */
const refreshAi = () => Promise.all(["aiStatus", "aiModels"].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));

export function useTiers(): [AiTier, string][] {
  const { t } = useTranslation("settings");
  return TIERS.map(([tier]) => [tier, t(`ai.tier.${tier}`)]);
}

/** The model a job runs on. */
export const modelFor = (s: Settings, tier: AiTier) => s[TIERS.find(([id]) => id === tier)![1]] || s.aiModel;

export function AiPage({ s }: { s: Settings }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data: status } = useAiStatus();
  const server = useConnection((c) => c.mode === "server");
  const [keyOpen, setKeyOpen] = useState(false);
  const [testing, test] = useBusy();
  const tiers = useTiers();
  const apple = s.aiBaseUrl === APPLE;
  const offered = PROVIDERS.filter((p) => p.url !== APPLE || apple || status?.appleIntelligence === "available");
  const known = offered.some((p) => p.url === s.aiBaseUrl);
  const local = /localhost|127\.0\.0\.1/.test(s.aiBaseUrl);
  const setProvider = (aiBaseUrl: string, aiModel?: string) =>
    void updateSettings({ aiBaseUrl, ...(aiModel != null && { aiModel }) }).then(refreshAi);
  return (
    <Cols>
      <Col>
        <Group title={t("mobile:settings.ai.provider")} scope="shared" note={apple ? t("settings:ai.appleProviderHint") : t(server ? "mobile:settings.ai.keyServer" : "mobile:settings.ai.keyDirect")}>
          <PickRow
            label={t("settings:ai.providerLabel")}
            value={known ? s.aiBaseUrl : "custom"}
            options={[...offered.map((p): [string, string] => [p.url, p.name]), ["custom", t("settings:ai.customProvider")]]}
            onChange={(url) => (url === "custom" ? setProvider("https://") : setProvider(url, PROVIDERS.find((p) => p.url === url)?.model ?? ""))}
          />
          {(!known || local) && (
            <TextRow
              code
              label={t("settings:ai.baseUrlLabel")}
              hint={local ? t("mobile:set.ai.localHint") : undefined}
              about={local ? t("mobile:set.ai.localHint") : t("settings:ai.endpointHint")}
              value={s.aiBaseUrl}
              placeholder="https://"
              onSave={(url) => setProvider(url)}
            />
          )}
          {!apple && (
            <LinkRow label={t("mobile:settings.ai.key")} detail={status && t(status.configured ? "mobile:settings.ai.keySet" : "mobile:settings.ai.keyMissing")} onClick={() => setKeyOpen(true)} />
          )}
          {!apple && <ModelRow s={s} label={t("settings:ai.modelLabel")} value={s.aiModel} onChange={(aiModel) => void updateSettings({ aiModel }).then(refreshAi)} />}
          {usesOpenRouter(s) && <Flip s={s} k="aiZeroRetention" label={t("settings:ai.zeroRetentionLabel")} hint={t("mobile:settings.ai.retentionHint")} />}
          <ActionRow
            label={t("mobile:set.ai.test")}
            hint={t("mobile:set.ai.testHint", { model: modelFor(s, s.aiTierTranslate) || t("settings:ai.state.noModel") })}
            action={t("mobile:set.test")}
            busy={testing}
            disabled={!status?.configured}
            onClick={() => void test(async () => {
              const start = performance.now();
              await call("ai_translate", { text: "Good morning", target: "fr", targetName: "French", source: "en" });
              say(t("mobile:set.ai.testOk", { model: modelFor(s, s.aiTierTranslate), ms: Math.round(performance.now() - start) }));
            })}
          />
        </Group>
        {!apple && (
          <Group title={t("settings:ai.tasksSection")} scope="shared" note={t("mobile:set.ai.blank", { model: s.aiModel || t("settings:ai.tierFallback") })}>
            {TIERS.map(([tier, field]) => (
              <ModelRow key={tier} s={s} optional label={t(`settings:ai.tier.${tier}`)} hint={t(`settings:ai.tierHint.${tier}`)} value={s[field]} onChange={(model) => save({ [field]: model })} />
            ))}
          </Group>
        )}
        {!apple && (
          <Group title={t("mobile:set.ai.jobs")} scope="shared">
            {JOBS.map(([job, field]) => (
              <PickRow key={job} label={t(`settings:ai.route.${job}`)} hint={t(`settings:ai.route.${job}Hint`)} value={s[field]} options={tiers} onChange={(tier) => save({ [field]: tier })} />
            ))}
          </Group>
        )}
      </Col>
      <Col>
        <Group title={t("mobile:settings.ai.writing")} scope="shared">
          <Flip s={s} k="aiQuickReplies" label={t("settings:ai.quickRepliesLabel")} hint={t("mobile:settings.ai.repliesHint")} />
        </Group>
        <Voice s={s} ready={!!status?.configured} />
        <Usage />
      </Col>
      {keyOpen && <KeySheet onClose={() => setKeyOpen(false)} />}
    </Cols>
  );
}

function KeySheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const [text, setText] = useState("");
  const [busy, run] = useBusy();
  return (
    <PaneSheet title={t("mobile:settings.ai.key")} onClose={onClose}>
      <form
        className={css.form}
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await call("set_ai_key", { apiKey: text.trim() });
            say(t(text.trim() ? "settings:ai.keySaved" : "settings:ai.keyCleared"));
            await refreshAi();
          }).then((ok) => ok && onClose());
        }}
      >
        <PasswordField label={t("mobile:settings.ai.key")} description={t("mobile:settings.ai.keyHint")} autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" size="lg" loading={busy}>{t("mobile:settings.ai.save")}</Button>
      </form>
    </PaneSheet>
  );
}

const SHOWN_MODELS = 40;

/** Picks a model from what the provider offers, or takes any name typed in. */
export function ModelRow({
  s, label, hint, value, optional, onChange,
}: { s: Settings; label: string; hint?: string; value: string; /** Blank uses the default model. */ optional?: boolean; onChange: (model: string) => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const [open, setOpen] = useState(false);
  return (
    <>
      <LinkRow label={label} hint={hint} detail={value || t(optional ? "mobile:set.ai.default" : "mobile:settings.ai.keyMissing")} onClick={() => setOpen(true)} />
      {open && (
        <PaneSheet title={label} onClose={() => setOpen(false)}>
          <ModelPicker s={s} value={value} optional={optional} onChange={onChange} onClose={() => setOpen(false)} />
        </PaneSheet>
      )}
    </>
  );
}

function ModelPicker({ s, value, optional, onChange, onClose }: { s: Settings; value: string; optional?: boolean; onChange: (model: string) => void; onClose: () => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data: models, error, isLoading } = useAiModels(s.aiBaseUrl);
  const [find, setFind] = useState("");
  const [base, tags] = splitModelTags(value);
  const needle = find.trim().toLowerCase();
  const all = useMemo(() => [...new Set([...(base ? [base] : []), ...(models ?? [])])], [models, base]);
  const hits = all.filter((m) => m.toLowerCase().includes(needle));
  const offered = tagsFor(s.aiBaseUrl);
  const pick = (model: string) => {
    onChange(model);
    onClose();
  };
  return (
    <>
      <SearchField label={t("mobile:set.ai.findModel")} value={find} onValueChange={setFind} autoCapitalize="none" autoComplete="off" spellCheck={false} />
      {base && offered.length > 0 && !needle && (
        <div>
          <p className={css.blockLabel}>{t("settings:ai.modelTagRoute")}</p>
          <ChipGroup
            label={t("settings:ai.modelTagRoute")}
            multiple
            options={offered.map((tag) => ({ value: tag, label: t(`settings:ai.modelTag.${tag}`).split(":")[0] }))}
            value={tags}
            onValueChange={(next) => {
              const changed = offered.find((tag) => next.includes(tag) !== tags.includes(tag));
              if (changed) onChange(toggleModelTag(value, changed as ModelTag));
            }}
          />
        </div>
      )}
      <div className={css.radios}>
        <RadioGroup
          label={t("mobile:set.ai.models")}
          options={[
            ...(optional && !needle ? [{ value: "", label: t("mobile:set.ai.useDefault", { model: s.aiModel }) }] : []),
            ...hits.slice(0, SHOWN_MODELS).map((m) => ({ value: m, label: m })),
          ]}
          value={base}
          onValueChange={(m) => pick(m && [m, ...tags].join(":"))}
        />
      </div>
      {hits.length > SHOWN_MODELS && <p className={css.note}>{t("mobile:set.ai.moreModels", { count: hits.length - SHOWN_MODELS })}</p>}
      {isLoading && <p className={css.note}>{t("settings:ai.state.loading")}</p>}
      {error && <Note>{t("settings:ai.modelsFailed", { error: error.message })}</Note>}
      {needle && !all.includes(find.trim()) && <Button variant="secondary" onClick={() => pick(find.trim())}>{t("mobile:set.ai.useTyped", { model: find.trim() })}</Button>}
    </>
  );
}

function Voice({ s, ready }: { s: Settings; ready: boolean }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const learn = useLearnVoice();
  const [open, setOpen] = useState(false);
  const learned = s.voiceProfile.trim() !== "";
  useEffect(() => {
    if (learn.error) complain(learn.error);
  }, [learn.error]);
  return (
    <Group title={t("settings:voice.section")} scope="shared">
      <Flip s={s} k="voiceDrafting" label={t("settings:voice.draftLabel")} hint={t("mobile:settings.ai.voiceHint")} />
      <ActionRow
        label={t("settings:voice.profileLabel")}
        hint={learned ? t("settings:voice.learnedOn", { date: new Date(s.voiceLearnedAt).toLocaleDateString(dateLocale(), { dateStyle: "medium" }) }) : t("settings:voice.notLearned")}
        action={t(learned ? "mobile:set.ai.relearn" : "mobile:set.ai.learn")}
        busy={learn.isPending}
        disabled={!ready}
        onClick={() => learn.mutate(undefined, { onSuccess: () => say(t("settings:voice.learnedToast")) })}
      />
      {learned && <LinkRow label={t("mobile:set.ai.viewVoice")} onClick={() => setOpen(true)} />}
      {open && (
        <PaneSheet title={t("settings:voice.profileLabel")} onClose={() => setOpen(false)}>
          <p className={css.pre}>{s.voiceProfile}</p>
          <ConfirmButton
            label={t("mobile:set.ai.clearVoice")}
            confirm={t("mobile:set.ai.clearVoiceSure")}
            onConfirm={() => {
              save({ voiceProfile: "", voiceLearnedAt: 0 });
              setOpen(false);
            }}
          />
        </PaneSheet>
      )}
    </Group>
  );
}

function Usage() {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data } = useAiUsage();
  const [range, setRange] = useState<UsageRange>("30d");
  const series = useMemo(() => data && usageSeries(data.days, range), [data, range]);
  const short = (n: number) => n.toLocaleString(dateLocale(), { notation: "compact", maximumFractionDigits: 1 });
  if (!data || !series) return null;
  const day = (d: Date) => d.toLocaleDateString(dateLocale(), { day: "numeric", month: "short" });
  return (
    <Group title={t("settings:ai.usage.section")} note={t("settings:ai.usage.intro")}>
      <div className={css.figures}>
        <p>{t("settings:ai.usage.today")}<strong>{short(data.todayTokens)}</strong></p>
        <p>{t("settings:ai.usage.last7")}<strong>{short(data.last7DaysTokens)}</strong></p>
        <p>{t("settings:ai.usage.last30")}<strong>{short(data.last30DaysTokens)}</strong></p>
        <p>{t("settings:ai.usage.total")}<strong>{short(data.totalTokens)}</strong></p>
      </div>
      <Segmented<UsageRange> label={t("mobile:set.ai.period")} value={range} options={(["30d", "90d", "12m"] as const).map((r) => [r, t(`settings:ai.usage.range.${r}`)])} onChange={setRange} />
      <div className={css.block}>
        <Bars
          label={t(series.unit === "day" ? "settings:ai.usage.chartDaily" : "settings:ai.usage.chartWeekly")}
          bars={series.buckets.map((b) => ({
            key: day(b.start),
            value: b.tokens,
            text: `${series.unit === "day" ? day(b.start) : t("settings:ai.usage.weekOf", { date: day(b.start) })}: ${t("settings:ai.usage.tooltipTokens", { tokens: b.tokens.toLocaleString(dateLocale()) })}, ${t("settings:ai.usage.requests", { count: b.requests })}`,
          }))}
        />
      </div>
      <Fact label={t("settings:ai.usage.dailyAverage")} value={short(series.dailyAverage)} />
      <Fact label={t("settings:ai.usage.requestsLabel")} value={series.requests.toLocaleString(dateLocale())} />
    </Group>
  );
}
