import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { Button } from "@kit/button/button";
import { Input } from "@kit/input/input";
import { Textarea } from "@kit/textarea/textarea";
import { call } from "@core/ipc/commands";
import type { AiAutomationRule, Label, Settings, Snippet, SplitRule } from "@core/ipc/types";
import { nextLabelColor } from "@core/lib/labelColors";
import { nextTabPosition } from "@core/lib/splitOrder";
import { queryClient } from "@core/queries/client";
import { useLabels, useSnippets, useSplits } from "@core/queries/hooks";
import { refreshMail } from "./mail-views";
import { ConfirmButton, css, Group, LinkRow, PaneSheet, Swatches, ToggleRow, useBusy } from "./parts";
import { newRule } from "./rule-draft";

/** The inbox tab that shows exactly this label, if there is one. */
const tabOf = (splits: SplitRule[] | undefined, id: number) =>
  splits?.find((x) => x.query.labelTabId === id && x.ai == null && x.target == null && x.condition?.kind === "label" && x.condition.id === id);
const rulesFor = (s: Settings, id: number) => s.aiAutomationRules.filter((r) => r.actions.some((a) => a.kind === "add_label" && a.value === String(id)));

export function LabelsPage({ s, onRule }: { s: Settings; onRule: (rule: AiAutomationRule) => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data: labels } = useLabels();
  const { data: splits } = useSplits();
  const [open, setOpen] = useState<Label | "new" | null>(null);
  const own = (labels ?? []).filter((l) => !l.isAuto).sort((a, b) => a.position - b.position);
  return (
    <>
      <Group title={t("settings:labels.yourLabels")} scope="shared" note={own.length ? undefined : t("settings:labels.empty")}>
        {own.map((l) => {
          const rules = rulesFor(s, l.id).length;
          return (
            <LinkRow
              key={l.id}
              icon={<span className={css.dot} style={{ background: l.color }} />}
              label={l.name}
              detail={[tabOf(splits, l.id) && t("settings:labels.tab"), rules > 0 && t("settings:labels.autoApplyCount", { count: rules })].filter(Boolean).join(", ")}
              onClick={() => setOpen(l)}
            />
          );
        })}
        <LinkRow tone="accent" icon={<Plus size={22} strokeWidth={1.75} />} label={t("settings:labels.new")} onClick={() => setOpen("new")} />
      </Group>
      {open && (
        <PaneSheet title={open === "new" ? t("settings:labels.new") : open.name} onClose={() => setOpen(null)}>
          <LabelForm s={s} label={open === "new" ? null : open} count={labels?.length ?? 0} onRule={onRule} onClose={() => setOpen(null)} />
        </PaneSheet>
      )}
    </>
  );
}

function LabelForm({ s, label, count, onRule, onClose }: { s: Settings; label: Label | null; count: number; onRule: (rule: AiAutomationRule) => void; onClose: () => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data: splits } = useSplits();
  const { data: labels } = useLabels();
  const [name, setName] = useState(label?.name ?? "");
  const [color, setColor] = useState(label?.color ?? nextLabelColor(count));
  const tab = label ? tabOf(splits, label.id) : undefined;
  const [asTab, setAsTab] = useState(!!tab);
  const [busy, run] = useBusy();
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
          const saved = await call("save_label", { label: { id: label?.id ?? null, name: name.trim(), color, position: label?.position ?? count } });
          if (asTab && !tab) {
            await call("save_split", {
              split: { id: null, name: saved.name, position: nextTabPosition(splits, labels), query: { labelTabId: saved.id }, condition: { kind: "label", id: saved.id }, target: null, countAll: false },
            });
          } else if (!asTab && tab) await call("delete_split", { splitId: tab.id, expected: tab });
        });
      }}
    >
      <Input label={t("settings:labels.nameLabel")} placeholder={t("settings:labels.namePlaceholder")} value={name} onChange={(e) => setName(e.target.value)} />
      <Swatches bare label={t("settings:labels.colorLabel")} value={color} onChange={(c) => c && setColor(c)} />
      <div className={css.group}>
        <ToggleRow label={t("mobile:set.labels.asTab")} on={asTab} onChange={setAsTab} />
        {label && (
          <LinkRow
            label={t("settings:labels.autoApply")}
            hint={t("settings:labels.autoApplyHint")}
            onClick={() => {
              const rules = rulesFor(s, label.id);
              onClose();
              // One rule per label is the usual case, so open that one.
              onRule(rules.length === 1 ? structuredClone(rules[0]) : newRule({ name: t("settings:labels.autoRuleName", { name: label.name }), actions: [{ kind: "add_label", value: String(label.id) }] }));
            }}
          />
        )}
      </div>
      <Button type="submit" size="lg" loading={busy} disabled={!name.trim()}>{t(label ? "settings:labels.saveChanges" : "settings:labels.create")}</Button>
      {label && <ConfirmButton label={t("mobile:set.labels.delete")} confirm={t("settings:labels.reallyDelete")} onConfirm={() => done(() => call("delete_label", { labelId: label.id }))} />}
    </form>
  );
}

export function SnippetsPage() {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data } = useSnippets();
  const [open, setOpen] = useState<Snippet | "new" | null>(null);
  return (
    <>
      <Group title={t("settings:snippets.title")} scope="shared" note={t(data?.length ? "mobile:set.snippets.use" : "settings:snippets.empty")}>
        {data?.map((x) => (
          <LinkRow key={x.id} label={x.name} hint={x.bodyText.split("\n")[0]} detail={x.shortcut ? `;${x.shortcut}` : undefined} onClick={() => setOpen(x)} />
        ))}
        <LinkRow tone="accent" icon={<Plus size={22} strokeWidth={1.75} />} label={t("settings:snippets.new")} onClick={() => setOpen("new")} />
      </Group>
      {open && (
        <PaneSheet title={open === "new" ? t("settings:snippets.new") : open.name} onClose={() => setOpen(null)}>
          <SnippetForm snippet={open === "new" ? null : open} onClose={() => setOpen(null)} />
        </PaneSheet>
      )}
    </>
  );
}

function SnippetForm({ snippet, onClose }: { snippet: Snippet | null; onClose: () => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const [name, setName] = useState(snippet?.name ?? "");
  const [shortcut, setShortcut] = useState(snippet?.shortcut ?? "");
  const [subject, setSubject] = useState(snippet?.subject ?? "");
  const [bodyText, setBody] = useState(snippet?.bodyText ?? "");
  const [busy, run] = useBusy();
  const done = (work: () => Promise<unknown>) => void run(work).then((ok) => {
    void queryClient.invalidateQueries({ queryKey: ["snippets"] });
    if (ok) onClose();
  });
  return (
    <form
      className={css.form}
      onSubmit={(e) => {
        e.preventDefault();
        done(() => call("save_snippet", { snippet: { id: snippet?.id ?? null, name: name.trim(), shortcut: shortcut.trim().replace(/^;+/, "") || null, subject: subject.trim() || null, bodyText } }));
      }}
    >
      <Input label={t("settings:snippets.nameLabel")} placeholder={t("settings:snippets.namePlaceholder")} value={name} onChange={(e) => setName(e.target.value)} />
      <Textarea label={t("settings:snippets.bodyLabel")} description={t("settings:snippets.placeholdersHint")} rows={6} value={bodyText} onChange={(e) => setBody(e.target.value)} />
      <Input label={t("settings:snippets.shortcutLabel")} autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder={t("settings:snippets.shortcutPlaceholder")} value={shortcut} onChange={(e) => setShortcut(e.target.value)} />
      <Input label={t("settings:snippets.subjectLabel")} placeholder={t("settings:snippets.subjectPlaceholder")} value={subject} onChange={(e) => setSubject(e.target.value)} />
      <Button type="submit" size="lg" loading={busy} disabled={!name.trim() || !bodyText.trim()}>{t(snippet ? "settings:snippets.saveChanges" : "settings:snippets.create")}</Button>
      {snippet && <ConfirmButton label={t("mobile:set.snippets.delete")} confirm={t("settings:snippets.reallyDelete")} onConfirm={() => done(() => call("delete_snippet", { snippetId: snippet.id }))} />}
    </form>
  );
}
