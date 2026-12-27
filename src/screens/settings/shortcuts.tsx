import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@kit/button/button";
import type { Settings } from "@core/ipc/types";
import { commandKeys, displayShortcut, getCommands, normalizeEvent, type Command } from "@core/keyboard/registry";
import { recordStep, resetKeys, shortcutRows, unbindSlot, type Conflict } from "@core/keyboard/shortcuts";
import { SearchField } from "@kit/search-field/search-field";
import { bind, conflictsOf, keyCommands } from "./keys";
import { ActionRow, Col, Cols, css, Flip, Group, LinkRow, PaneSheet, save } from "./parts";

/** One row: a title, and the commands that share it. */
type Row = { section: string; title: string; ids: string[] };
const find = (id: string) => getCommands().find((c) => c.id === id)!;

export function ShortcutsPage({ s }: { s: Settings }) {
  const { t } = useTranslation(["mobile", "settings", "commands"]);
  const [open, setOpen] = useState<Row | null>(null);
  const [query, setQuery] = useState("");
  const [sure, setSure] = useState(false);
  const map = s.keyboardShortcuts;
  const rows: Row[] = shortcutRows(keyCommands(), (c) => (c.title ? c.title() : t(c.titleKey as never, c.titleParams) as string));
  const needle = query.trim().toLowerCase();
  const shown = rows.filter((r) => `${r.title} ${commandKeys(find(r.ids[0]), map).map(displayShortcut).join(" ")}`.toLowerCase().includes(needle));
  const sections = [...new Set(shown.map((r) => r.section))];
  // Two columns of about the same length, in the order the sections come.
  const half = sections.findIndex((_, i) => shown.filter((r) => sections.indexOf(r.section) <= i).length >= shown.length / 2) + 1;
  const group = (section: string) => (
    <Group key={section} title={t(`commands:section.${section}` as never)} scope="shared">
      {shown.filter((r) => r.section === section).map((r) => (
        <LinkRow key={r.ids[0]} label={r.title} detail={commandKeys(find(r.ids[0]), map).map(displayShortcut).join(", ") || t("settings:shortcuts.none")} onClick={() => setOpen(r)} />
      ))}
    </Group>
  );
  return (
    <>
      <p className={css.note} style={{ padding: "0 16px" }}>{t("mobile:set.keys.about")}</p>
      <div className={css.find}><SearchField label={t("settings:shortcuts.filter")} placeholder={t("settings:shortcuts.filter")} value={query} onValueChange={setQuery} autoComplete="off" /></div>
      {shown.length === 0 && <p role="status" className={css.none}>{t("settings:shortcuts.noMatches", { query: query.trim() })}</p>}
      <Cols>
        <Col>{sections.slice(0, half).map(group)}</Col>
        <Col>
          {sections.slice(half).map(group)}
          {!needle && (
            <Group title={t("mobile:set.keys.computer")} scope="shared" note={t("mobile:set.keys.computerHint")}>
              <Flip s={s} k="selectAdvance" label={t("settings:selectAdvance.label")} hint={t("mobile:set.keys.selectHint")} />
              <Flip s={s} k="hoverActions" label={t("settings:hoverActions.label")} />
              <Flip s={s} k="dragSelect" label={t("settings:dragSelect.label")} hint={t("settings:dragSelect.hint")} />
              <Flip s={s} k="escToPrimaryTab" label={t("settings:escToPrimaryTab.label")} />
            </Group>
          )}
          {Object.keys(map).length > 0 && (
            <Group title={t("mobile:set.keys.reset")}>
              <ActionRow
                label={t(sure ? "settings:shortcuts.resetAllConfirm" : "mobile:set.keys.changed", { count: Object.keys(map).length })}
                action={t("settings:shortcuts.resetAll")}
                onClick={() => {
                  if (sure) save({ keyboardShortcuts: {} });
                  setSure(!sure);
                }}
              />
            </Group>
          )}
        </Col>
      </Cols>
      {open && (
        <PaneSheet title={open.title} onClose={() => setOpen(null)}>
          <KeyForm s={s} row={open} />
        </PaneSheet>
      )}
    </>
  );
}

function KeyForm({ s, row }: { s: Settings; row: Row }) {
  const command: Command = find(row.ids[0]);
  const { t } = useTranslation(["mobile", "settings", "commands"]);
  const titleOf = (c: Command) => (c.title ? c.title() : (t(c.titleKey as never, c.titleParams) as string));
  const map = s.keyboardShortcuts;
  const keys = commandKeys(command, map);
  /** The shortcut being replaced, or null for a new one. */
  const [slot, setSlot] = useState<number | null | undefined>(undefined);
  const [first, setFirst] = useState<string | null>(null);
  const [reserved, setReserved] = useState("");
  const [clash, setClash] = useState<{ key: string; with: Conflict[] } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const recording = slot !== undefined;
  useEffect(() => {
    if (recording) box.current?.focus();
  }, [recording]);
  const stop = () => {
    setSlot(undefined);
    setFirst(null);
    setReserved("");
    setClash(null);
  };
  const store = (key: string, unbind: Conflict[]) => {
    save({ keyboardShortcuts: bind(map, row.ids, slot ?? null, key, unbind) });
    stop();
  };
  const settle = (key: string) => {
    const others = conflictsOf(row.ids, key, map);
    if (others.length) setClash({ key, with: others });
    else store(key, []);
  };
  // A single letter may start a sequence, so wait a moment for the second key.
  useEffect(() => {
    if (!first) return;
    const timer = setTimeout(() => settle(first), 1200);
    return () => clearTimeout(timer);
  }, [first]);
  return (
    <div className={css.form}>
      {keys.length > 0 && !recording && (
        <div className={css.group}>
          {keys.map((k, i) => (
            <div key={k} className={css.fact}>
              <span className={css.key}>{displayShortcut(k)}</span>
              <span className={css.keys}>
                <Button size="sm" variant="ghost" aria-label={t("settings:shortcuts.remove", { keys: displayShortcut(k), command: row.title })} onClick={() => save({ keyboardShortcuts: row.ids.reduce((next, id) => unbindSlot(next, find(id), i), map) })}>{t("settings:splits.cond.remove")}</Button>
                <Button size="sm" variant="secondary" aria-label={t("settings:shortcuts.change", { keys: displayShortcut(k), command: row.title })} onClick={() => setSlot(i)}>{t("mobile:set.keys.change")}</Button>
              </span>
            </div>
          ))}
        </div>
      )}
      {recording && (
        <div
          ref={box}
          tabIndex={0}
          role="application"
          aria-label={t("settings:shortcuts.recording")}
          className={css.keyBox}
          onKeyDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const step = recordStep(first, normalizeEvent(e.nativeEvent));
            if (step.kind === "cancel") return stop();
            setClash(null);
            setReserved(step.kind === "reserved" ? step.key : "");
            if (step.kind === "pending") setFirst(step.first);
            if (step.kind === "done") {
              setFirst(null);
              settle(step.keys);
            }
          }}
        >
          {clash ? displayShortcut(clash.key) : first ? `${displayShortcut(first)} …` : t("settings:shortcuts.recording")}
        </div>
      )}
      {recording && !clash && <p className={css.note}>{reserved ? t("settings:shortcuts.reserved", { keys: displayShortcut(reserved) }) : t("mobile:set.keys.recordHint")}</p>}
      {clash && (
        <>
          <p role="alert" className={css.error}>{t("settings:shortcuts.conflict", { keys: displayShortcut(clash.key), commands: [...new Set(clash.with.map((c) => titleOf(find(c.id))))].join(", ") })}</p>
          <Button onClick={() => store(clash.key, clash.with)}>{t("settings:shortcuts.replace")}</Button>
        </>
      )}
      {recording
        ? <Button variant="secondary" onClick={stop}>{t("settings:shortcuts.cancel")}</Button>
        : <Button variant="secondary" onClick={() => setSlot(null)}>{t("mobile:set.keys.add")}</Button>}
      {row.ids.some((id) => map[id]) && !recording && (
        <Button variant="ghost" onClick={() => save({ keyboardShortcuts: resetKeys(map, getCommands(), row.ids, command.keys.flatMap((k) => conflictsOf(row.ids, k, map))) })}>{t("mobile:set.keys.back")}</Button>
      )}
    </div>
  );
}
