import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Bold, Italic, Plus, Trash2 } from "lucide-react";
import { Button } from "@kit/button/button";
import i18n from "@core/i18n";
import { Input } from "@kit/input/input";
import { Textarea } from "@kit/textarea/textarea";
import { call } from "@core/ipc/commands";
import type { Settings, Signature } from "@core/ipc/types";
import { htmlToText, isHtmlEmpty } from "@core/lib/richtext";
import { sanitizeSignatureHtml, signaturesForAccount } from "@core/lib/signatures";
import { useAccounts, useAiStatus } from "@core/queries/hooks";
import { updateSettings } from "@core/queries/settings";
import { useUi } from "@core/stores/ui";
import { useShownAccounts } from "./accounts";
import { IconButton } from "../../ui/basics";
import { css, Group, LinkRow, PaneSheet, ToggleRow, useBusy } from "./parts";

export function SignaturesPage({ s, onOpen }: { s: Settings; onOpen: (id: string) => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const accounts = useShownAccounts();
  const add = async (accountId: number) => {
    const sig: Signature = { id: crypto.randomUUID(), accountId, name: t("settings:signature.newName"), html: "" };
    if (await updateSettings((now) => ({ signatureList: [...now.signatureList, sig] }))) onOpen(sig.id);
  };
  return accounts?.map((a) => {
    const uses = s.signatureDefaults[String(a.id)];
    return (
      <Group key={a.id} title={a.email} scope="shared">
        {signaturesForAccount(s, a.id).map((sig) => {
          const badges = [uses?.newId === sig.id && t("settings:signature.defaultNewBadge"), uses?.replyId === sig.id && t("settings:signature.defaultReplyBadge")].filter(Boolean);
          return (
            <LinkRow
              key={sig.id}
              label={sig.name || t("settings:signature.untitled")}
              hint={htmlToText(sig.html).trim().split("\n")[0]}
              detail={badges.join(", ")}
              onClick={() => onOpen(sig.id)}
            />
          );
        })}
        <LinkRow tone="accent" icon={<Plus size={22} strokeWidth={1.75} />} label={t("mobile:settings.signatures.add")} onClick={() => void add(a.id)} />
      </Group>
    );
  });
}

function patchSignature(id: string, patch: Partial<Signature>) {
  return updateSettings((now) => ({ signatureList: now.signatureList.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
}

function deleteSignature(id: string) {
  let before: Pick<Settings, "signatureList" | "signatureDefaults"> | null = null;
  void updateSettings((now) => {
    before = { signatureList: now.signatureList, signatureDefaults: now.signatureDefaults };
    return {
      signatureList: now.signatureList.filter((x) => x.id !== id),
      signatureDefaults: Object.fromEntries(
        Object.entries(now.signatureDefaults).map(([k, d]) => [k, { newId: d.newId === id ? null : d.newId, replyId: d.replyId === id ? null : d.replyId }]),
      ),
    };
  });
  useUi.getState().pushToast({
    kind: "info",
    message: i18n.t("mobile:settings.signatures.deleted"),
    actionLabel: i18n.t("mobile:undo"),
    onAction: () => void updateSettings(() => before),
    durationMs: 6000,
  });
}

export function SignatureEditor({ s, id, onClose }: { s: Settings; id: string; onClose: () => void }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const sig = s.signatureList.find((x) => x.id === id);
  const editor = useRef<HTMLDivElement>(null);
  const pending = useRef<{ timer: number; run: () => void } | null>(null);
  const [name, setName] = useState(sig?.name ?? "");

  const later = (patch: Partial<Signature>) => {
    clearTimeout(pending.current?.timer);
    const earlier = pending.current?.run;
    const run = () => {
      pending.current = null;
      void patchSignature(id, patch);
    };
    // The other field may still be waiting: save it now, not never.
    if (earlier && Object.keys(patch)[0] !== lastField.current) earlier();
    lastField.current = Object.keys(patch)[0];
    pending.current = { run, timer: window.setTimeout(run, 500) };
  };
  const lastField = useRef("");

  useEffect(() => {
    if (editor.current) editor.current.innerHTML = sanitizeSignatureHtml(sig?.html ?? "");
    return () => {
      clearTimeout(pending.current?.timer);
      pending.current?.run();
    };
    // Loaded once: the editor owns its content while it is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const { data: status } = useAiStatus();
  const { data: accounts } = useAccounts();
  const [html, setHtml] = useState<string | null>(null);
  const [writing, write] = useBusy();

  if (!sig) return null;
  const uses = s.signatureDefaults[String(sig.accountId)] ?? {};
  const use = (key: "newId" | "replyId", on: boolean) =>
    void updateSettings((now) => ({
      signatureDefaults: { ...now.signatureDefaults, [sig.accountId]: { ...now.signatureDefaults[String(sig.accountId)], [key]: on ? id : null } },
    }));
  const typed = () => {
    const html = editor.current!.innerHTML;
    later({ html: isHtmlEmpty(html) ? "" : html });
  };
  const replace = (next: string) => {
    const clean = sanitizeSignatureHtml(next);
    if (editor.current) editor.current.innerHTML = clean;
    later({ html: clean });
  };
  const account = accounts?.find((a) => a.id === sig.accountId);
  const format = (command: "bold" | "italic") => () => {
    document.execCommand(command);
    typed();
  };
  return (
    <>
      <Input
        label={t("settings:signature.nameLabel")}
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          later({ name: e.target.value });
        }}
      />
      <div>
        <p className={css.fieldLabel}>{t("settings:signature.editorLabel")}</p>
        <div className={css.editorBox}>
          <div
            ref={editor}
            role="textbox"
            aria-multiline
            aria-label={t("settings:signature.editorLabel")}
            contentEditable
            suppressContentEditableWarning
            data-placeholder={t("settings:signature.placeholder")}
            onInput={typed}
            className={css.editor}
          />
          {/* Keep the selection: pressing these must not take the focus. */}
          <div className={css.tools} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>
            <IconButton icon={Bold} label={t("mobile:settings.signatures.bold")} onClick={format("bold")} />
            <IconButton icon={Italic} label={t("mobile:settings.signatures.italic")} onClick={format("italic")} />
          </div>
        </div>
        <p className={css.note}>{t("mobile:settings.signatures.saved")}</p>
        <div className={css.adds} style={{ paddingInline: 0 }}>
          {status?.configured && account && (
            <Button size="sm" variant="secondary" loading={writing} onClick={() => void write(async () => replace(await call("ai_signature", { name: account.displayName ?? "", email: account.email })))}>{t("mobile:set.signature.write")}</Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setHtml(editor.current!.innerHTML)}>{t("mobile:set.signature.html")}</Button>
        </div>
      </div>
      {html != null && (
        <PaneSheet title={t("settings:signature.htmlLabel")} onClose={() => setHtml(null)}>
          <form
            className={css.form}
            onSubmit={(e) => {
              e.preventDefault();
              replace(html);
              setHtml(null);
            }}
          >
            <Textarea label={t("settings:signature.htmlLabel")} description={t("settings:signature.htmlHint")} placeholder={t("settings:signature.htmlPlaceholder")} rows={8} autoCapitalize="none" spellCheck={false} value={html} onChange={(e) => setHtml(e.target.value)} />
            <Button type="submit" size="lg">{t("mobile:set.done")}</Button>
          </form>
        </PaneSheet>
      )}
      <Group title={t("settings:signature.defaultsTitle")} scope="shared">
        <ToggleRow label={t("mobile:settings.signatures.useNew")} on={uses.newId === id} onChange={(on) => use("newId", on)} />
        <ToggleRow label={t("mobile:settings.signatures.useReply")} on={uses.replyId === id} onChange={(on) => use("replyId", on)} />
      </Group>
      <Button
        variant="danger"
        className={css.start}
        onClick={() => {
          clearTimeout(pending.current?.timer);
          pending.current?.run();
          onClose();
          deleteSignature(id);
        }}
      >
        <Trash2 size={20} strokeWidth={1.75} aria-hidden />
        {t("mobile:settings.signatures.delete")}
      </Button>
    </>
  );
}
