import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Folder, Search, Sparkles } from "lucide-react";
import { commandScore } from "@core/keyboard/commandScore";
import { buildCommandContext } from "@core/keyboard/context";
import { getCommands, shortcutFor, type Command } from "@core/keyboard/registry";
import { describeIntent, looksLikeInstruction, parseAiCommand, runAiCommand, runAiIntent } from "@core/lib/aiCommand";
import { folderLeafName, isUserFolder } from "@core/lib/folders";
import { useAiStatus, useFolders } from "@core/queries/hooks";
import { useUi } from "@core/stores/ui";
import { Dialog, DialogContent } from "@kit/dialog/dialog";
import { whatIsPossible } from "../input/commands";
import { searchFor } from "../state/actions";
import { useMobile } from "../state/mobile";
import { cx } from "./basics";

interface Item { id: string; label: string; section: string; keys?: string; icon?: React.ReactNode; note?: string; run: () => void }

/** Everything the app can do right now, found by typing. Made for keyboards, reachable by touch from the account sheet. */
export function CommandMenu() {
  const { t } = useTranslation();
  const open = useUi((s) => s.paletteOpen);
  const set = (paletteOpen: boolean) => useUi.getState().set({ paletteOpen });
  return (
    <Dialog open={open} onOpenChange={set}>
      <DialogContent bare title={t("commands:title.palette")} className="command-menu">
        <Menu onDone={() => set(false)} />
      </DialogContent>
    </Dialog>
  );
}

const titleOf = (c: Command, t: (key: string, o?: Record<string, unknown>) => string) => c.title?.() ?? t(c.titleKey, c.titleParams);

function Menu({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const q = query.trim();
  const { data: ai } = useAiStatus();
  const { data: folders } = useFolders(useUi((s) => s.accountFilter));

  // What fits the screen behind the menu; read once, it doesn't change while this is open.
  const [offered] = useState<Item[]>(() => whatIsPossible(() => {
    const context = { ...buildCommandContext(), paletteOpen: false };
    return getCommands()
      .filter((c) => !c.hiddenInPalette && c.id !== "palette" && (!c.when || c.when(context)))
      .map((c) => ({ id: c.id, label: titleOf(c, t), section: t(`commands:section.${c.section}`), keys: shortcutFor(c), run: () => c.run(buildCommandContext()) }));
  }));
  const aliases = useMemo(() => new Map(getCommands().map((c) => [c.id, c.aliases])), []);

  // A sentence is read by the AI while it is typed, so the row can say what it understood.
  const settled = useDeferredValue(q);
  const asks = looksLikeInstruction(q) && !!ai?.configured;
  const [asked, setAsked] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setAsked(settled), 500);
    return () => clearTimeout(timer);
  }, [settled]);
  const { data: intent } = useQuery({
    queryKey: ["aiIntent", asked], queryFn: () => parseAiCommand(asked), enabled: asks && asked === q, staleTime: 300_000, retry: false,
  });

  const items = useMemo<Item[]>(() => {
    if (!q) return offered;
    const mail = () => useMobile.getState().setTab("mail");
    const own: Item[] = (folders ?? []).filter(isUserFolder).map((f) => ({
      id: `folder:${f.id}`, label: t("commands:title.goToFolder", { name: folderLeafName(f) }), section: t("commands:section.Go to"),
      icon: <Folder size={18} strokeWidth={1.75} />, run: () => { mail(); useUi.getState().selectFolder(f.id); },
    }));
    const ranked = [...offered, ...own]
      .map((item) => ({ item, score: Math.max(commandScore(item.label, q), ...(aliases.get(item.id) ?? []).map((a) => commandScore(a, q) * 0.9)) }))
      .filter((x) => x.score > 0.02)
      .sort((a, b) => b.score - a.score)
      .slice(0, 30)
      .map((x) => x.item);
    const understood = intent && asked === q ? describeIntent(intent) : null;
    const ask: Item = {
      id: "ask", label: understood?.title ?? t("commands:aiIntent.row", { query: q }), note: understood?.detail ?? undefined, section: t("commands:section.AI"),
      icon: <Sparkles size={18} strokeWidth={1.75} />,
      run: () => (intent && asked === q ? runAiIntent(intent, q) : void runAiCommand(q)),
    };
    const search: Item = { id: "search-for", label: t("commands:searchFor", { query: q }), section: t("commands:title.search"), icon: <Search size={18} strokeWidth={1.75} />, run: () => searchFor(q) };
    return [...(asks ? [ask] : []), ...ranked, search];
  }, [q, offered, folders, aliases, intent, asked, asks, t]);

  const active = Math.min(at, items.length - 1);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active, items]);
  const pick = (item: Item | undefined) => {
    if (!item) return;
    onDone();
    // After the menu gave the focus back, so whatever opens next can take it.
    setTimeout(item.run, 0);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    const next = { ArrowDown: Math.min(active + 1, items.length - 1), ArrowUp: Math.max(active - 1, 0) }[e.key];
    if (next != null) setAt(next);
    else if (e.key === "Enter") pick(items[active]);
    else return;
    e.preventDefault();
  };
  let section = "";
  return (
    <>
      <div className="flex shrink-0 items-center gap-3 border-b border-line-soft px-4">
        <Search size={20} strokeWidth={1.75} className="shrink-0 text-muted" aria-hidden />
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="command-list"
          aria-activedescendant={items[active] && `command-${items[active].id}`}
          aria-label={t("common:palette.placeholder")}
          placeholder={t("common:palette.placeholder")}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setAt(0);
          }}
          onKeyDown={onKeyDown}
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none"
          spellCheck={false}
          enterKeyHint="go"
        />
      </div>
      <div ref={list} id="command-list" role="listbox" aria-label={t("commands:title.palette")} className="scroll min-h-0 flex-1 p-2">
        {items.length === 0 && <p className="px-3 py-4 text-muted">{t("common:palette.empty")}</p>}
        {items.map((item, i) => {
          const head = !q && item.section !== section ? (section = item.section) : null;
          return (
            <div key={item.id} role="presentation">
              {head && <p className="px-3 pt-3 pb-1 text-sm font-medium text-muted">{head}</p>}
              <button
                id={`command-${item.id}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={i === active}
                onPointerMove={(e) => e.pointerType === "mouse" && setAt(i)}
                onClick={() => pick(item)}
                className={cx("flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left mouse:min-h-10", i === active && "bg-bg2")}
              >
                {item.icon && <span className="text-soft" aria-hidden>{item.icon}</span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{item.label}</span>
                  {item.note && <span className="block truncate text-sm text-muted">{item.note}</span>}
                </span>
                {item.keys && <span className="hidden shrink-0 text-sm text-muted sm:inline">{item.keys}</span>}
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}

/** Every shortcut that works here, in the groups of the menu. */
export function ShortcutHelp() {
  const { t } = useTranslation();
  const open = useUi((s) => s.helpOpen);
  const groups = new Map<string, Command[]>();
  if (open) {
    const seen = new Set<string>();
    for (const c of getCommands()) {
      const keys = shortcutFor(c);
      const line = `${titleOf(c, t)} ${keys}`;
      if (!keys || /-\d+$/.test(c.id) || seen.has(line)) continue;
      seen.add(line);
      groups.set(c.section, [...(groups.get(c.section) ?? []), c]);
    }
  }
  return (
    <Dialog open={open} onOpenChange={(helpOpen) => useUi.getState().set({ helpOpen })}>
      <DialogContent title={t("commands:title.help")} className="shortcut-help">
        <div className="scroll max-h-[min(70dvh,44rem)] gap-x-10 sm:columns-2">
          {[...groups].map(([section, list]) => (
            <section key={section} className="break-inside-avoid pb-5">
              <h3 className="pb-1 text-sm font-medium text-muted">{t(`commands:section.${section}`)}</h3>
              <dl>
                {list.map((c) => (
                  <div key={c.id} className="flex items-baseline justify-between gap-4 py-1.5">
                    <dt className="min-w-0">{titleOf(c, t)}</dt>
                    <dd className="shrink-0 rounded-md bg-bg2 px-1.5 text-sm text-soft">{shortcutFor(c)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
