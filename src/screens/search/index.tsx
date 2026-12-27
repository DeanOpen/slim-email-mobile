import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Check, ChevronDown, Clock, Paperclip, Search, SearchX, Sparkles, Star, X } from "lucide-react";
import type { SearchChip, SearchHit, ThreadSummary } from "@core/ipc/types";
import { call } from "@core/ipc/commands";
import { dateLocale } from "@core/lib/dateLocale";
import { addressName, participantSummary, primaryCorrespondent, relativeTime } from "@core/lib/format";
import { clearRecentSearches, forgetSearch, loadRecentSearches, rememberSearch } from "@core/lib/recentSearches";
import { useAccounts, useAiStatus, useContactSuggestions, useSearch, useSearchExplain } from "@core/queries/hooks";
import { useUi } from "@core/stores/ui";
import { chipLabel, describe, OPERATOR_VALUES, replaceSpan, tierHeaders } from "@core/components/search/searchSyntax";
import { Avatar } from "@kit/avatar/avatar";
import { Badge } from "@kit/badge/badge";
import { Button } from "@kit/button/button";
import { Input } from "@kit/input/input";
import { SearchField } from "@kit/search-field/search-field";
import { Skeleton } from "@kit/skeleton/skeleton";
import { TextShimmer } from "@kit/text-shimmer/text-shimmer";
import { ChipGroup } from "../../kit/chip-group/chip-group";
import { EmptyState } from "../../kit/empty-state/empty-state";
import type { ScreenProps } from "../calendar";
import { IconAction } from "../calendar/bits";
import { PaneSheet } from "../calendar/PaneSheet";
import { usePane } from "../calendar/usePane";
import { Highlight } from "./Highlight";
import { useAiFilter } from "./useAiFilter";
import s from "../calendar/screen.module.css";
import css from "./search.module.css";
import "./strings";

const LIMIT = 60; // what the shared query asks for

/** Filters that are simply on or off: operator, value, label. */
const TOGGLES: [SearchChip["kind"], string, string][] = [
  ["is", "unread", "unread"], ["has", "attachment", "files"], ["from", "me", "mine"], ["is", "starred", "starred"],
];

type Choice = { kind: "last" | "in"; title: string; any: string };

export function SearchScreen({ onOpenThread }: ScreenProps) {
  const { t } = useTranslation("mobile");
  const { ref, layout, region, fold } = usePane();
  const account = useUi((s) => s.accountFilter);
  const openId = useUi((s) => s.openThreadId);
  // Kept in the shared store: other screens fill it in, and it is still there on the way back.
  const input = useUi((s) => s.searchQuery);
  const setInput = (searchQuery: string) => useUi.getState().set({ searchQuery, generatedSearchFilter: null });
  const filter = useAiFilter();
  const ai = useAiStatus().data?.configured === true;
  const query = useSettled(input.trim());
  const [recent, setRecent] = useState(() => loadRecentSearches());
  const [choice, setChoice] = useState<Choice | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const { data: results, isFetching, isError, refetch } = useSearch(query, account);
  const { data: lastExplain } = useSearchExplain(input);
  const explain = input.trim() ? lastExplain : undefined;
  // Words only: a filter such as is:unread is not somebody's name.
  const words = explain?.chips.length ? "" : query;
  const { data: people } = useContactSuggestions(words, account);

  useEffect(() => {
    // Braces matter: newer engines return a promise from scrollTo.
    list.current?.scrollTo({ top: 0 });
  }, [query]);
  // The search by meaning is slow to start; get it ready while typing goes on.
  useEffect(() => {
    if (input.trim().length < 3) return;
    const timer = setTimeout(() => void call("warm_search_embedding", { query: input }).catch(() => {}), 250);
    return () => clearTimeout(timer);
  }, [input]);
  // Remember what was searched once it has been on screen for a moment.
  useEffect(() => {
    if (!query) return;
    const timer = setTimeout(() => setRecent(rememberSearch(query)), 2500);
    return () => clearTimeout(timer);
  }, [query]);

  const chip = (kind: SearchChip["kind"], value?: string) =>
    explain?.chips.find((c) => c.kind === kind && (value == null || c.value === value));
  const setFilter = (kind: SearchChip["kind"], value: string | null) => {
    const old = chip(kind);
    const rest = old ? replaceSpan(input, old.start, old.end) : input;
    setInput(value ? `${rest.trim()} ${kind}:${value} `.trimStart() : rest);
  };
  const toggle = (kind: SearchChip["kind"], value: string) => {
    const on = chip(kind, value);
    // Several is: filters can hold at once, so add to them rather than replace.
    setInput(on ? replaceSpan(input, on.start, on.end) : `${input.trim()} ${kind}:${value} `.trimStart());
  };

  const open = (id: number) => {
    void call("record_search_open", { query, threadId: id }).catch(() => {});
    setRecent(rememberSearch(query));
    onOpenThread(id);
  };
  const restore = (before: string[], message: string) =>
    useUi.getState().pushToast({
      kind: "info",
      message,
      actionLabel: t("undo"),
      durationMs: 6000,
      onAction: () => {
        clearRecentSearches();
        for (const q of [...before].reverse()) rememberSearch(q);
        setRecent(loadRecentSearches());
      },
    });

  // Keyboard layer: arrows walk the rows, and back up into the field.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const rows = [...(list.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];
    const next = rows.indexOf(document.activeElement as HTMLElement) + (e.key === "ArrowDown" ? 1 : -1);
    if (next >= rows.length) return;
    e.preventDefault();
    (rows[next] ?? field.current)?.focus();
  };

  const headers = useMemo(() => tierHeaders(results?.hits ?? [], t), [results, t]);
  const threads = results?.threads ?? [];
  const last = chip("last");
  const inside = chip("in");
  const stale = input.trim() !== query;
  const on = TOGGLES.filter(([kind, v]) => chip(kind, v)).map(([, v]) => v);

  return (
    <section
      ref={ref}
      aria-label={t("nav.search")}
      onKeyDown={onKeyDown}
      className={s.screen}
      // On an open book everything stays on the left page.
      style={fold ? { paddingRight: `calc(100% - ${fold.left}px)` } : undefined}
    >
      <div className={`${s.column} ${css.top}`}>
        <form
          role="search"
          className={css.form}
          data-short={layout.short || undefined}
          onSubmit={(e) => {
            e.preventDefault();
            // Put the keyboard away so the results get the space.
            field.current?.blur();
            if (query) setRecent(rememberSearch(query));
          }}
        >
          <div className={css.field}>
            <SearchField
              ref={field}
              label={t("common:search.modeSearch")}
              value={input}
              onValueChange={setInput}
              placeholder={t("common:search.placeholder")}
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </div>
        </form>

        <div className={css.filters}>
          {ai && input.trim() && (
            <Button type="button" variant="secondary" className={css.pick} title={t("searchScreen.aiHint")} disabled={filter.busy} onClick={() => void filter.run(input.trim())}>
              <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" />
              {t("common:search.aiFilter")}
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            aria-haspopup="dialog"
            className={css.pick}
            data-on={last ? "" : undefined}
            onClick={() => setChoice({ kind: "last", title: t("searchScreen.whenTitle"), any: t("searchScreen.when") })}
          >
            {last ? value("last", last.value) : t("searchScreen.when")}
            <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="secondary"
            aria-haspopup="dialog"
            className={css.pick}
            data-on={inside ? "" : undefined}
            onClick={() => setChoice({ kind: "in", title: t("searchScreen.whereTitle"), any: t("searchScreen.where") })}
          >
            {inside ? value("in", inside.value) : t("searchScreen.where")}
            <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
          </Button>
          <ChipGroup
            className={css.chips}
            label={t("searchScreen.filters")}
            options={TOGGLES.map(([, v, name]) => ({ value: v, label: t(`searchScreen.${name}`) }))}
            value={on}
            onValueChange={(next) => {
              const changed = TOGGLES.find(([, v]) => on.includes(v) !== next.includes(v));
              if (changed) toggle(changed[0], changed[1]);
            }}
          />
        </div>

        {filter.state && (
          <div className={css.ask}>
            {filter.busy && <TextShimmer>{t("common:search.aiFilterWorking")}</TextShimmer>}
            {filter.state.error && <p role="alert" className={css.wrong}>{t("common:search.aiFilterFailed", { error: filter.state.error })}</p>}
            {filter.state.ask && <Question key={filter.state.history.length} ask={filter.state.ask} onAnswer={filter.answer} />}
            <Button type="button" variant="ghost" onClick={filter.cancel}>{t("common:search.aiFilterCancel")}</Button>
          </div>
        )}
        {explain?.warnings.map((w) => (
          <p key={w.start} className={css.warning}>
            <span>{t(`common:search.warn.${w.kind}`, { token: w.token })}</span>
            {w.suggestion && (
              <Button type="button" variant="ghost" onClick={() => setInput(replaceSpan(input, w.start, w.end, w.suggestion!))}>
                {t("common:search.warn.use", { fix: w.suggestion })}
              </Button>
            )}
          </p>
        ))}
        {explain && explain.chips.length > 0 && !layout.short && <p className={css.sentence}>{describe(explain, t, dateLocale())}</p>}
      </div>

      <div ref={list} className={s.scroll} aria-busy={isFetching || stale}>
        <div className={`${s.column} ${css.list}`}>{body()}</div>
      </div>

      {choice && (
        <PaneSheet title={choice.title} region={fold ? { ...region, width: fold.left } : region} onClose={() => setChoice(null)}>
          {(close) => [null, ...OPERATOR_VALUES[choice.kind]].map((v) => {
            const active = (chip(choice.kind)?.value ?? null) === v;
            return (
              <button key={v ?? "any"} type="button" className={css.option} aria-pressed={active} onClick={() => { setFilter(choice.kind, v); close(); }}>
                <span>{v ? value(choice.kind, v) : choice.any}</span>
                {active && <Check size={20} strokeWidth={1.75} aria-hidden="true" />}
              </button>
            );
          })}
        </PaneSheet>
      )}
    </section>
  );

  function value(kind: string, v: string) {
    // A typed value such as last:5d has no ready-made name.
    return t(`common:search.values.${kind}.${v}`, { defaultValue: v });
  }

  function body(): ReactNode {
    if (!query) return start();
    if (isError) {
      return (
        <EmptyState
          icon={<SearchX size={24} strokeWidth={1.75} />}
          title={t("searchScreen.failed")}
          description={t("searchScreen.failedHint")}
          action={<Button type="button" onClick={() => void refetch()}>{t("retry")}</Button>}
        />
      );
    }
    if (!results) return <Skeleton avatar lines={3} className={css.loading} label={t("nav.search")} />;
    if (threads.length === 0) {
      if (stale || isFetching) return null;
      const chips = explain?.chips ?? [];
      return (
        <EmptyState
          icon={<SearchX size={24} strokeWidth={1.75} />}
          title={t("common:search.noResults", { query })}
          description={chips.length ? t("common:search.noResultsHint") : t("searchScreen.noResultsHint")}
          action={chips.length > 0 && (
            <div className={css.remove}>
              {chips.map((c) => (
                <Button key={c.start} type="button" variant="secondary" aria-label={t("common:search.removeFilter", { label: chipLabel(c, t) })} onClick={() => setInput(replaceSpan(input, c.start, c.end))}>
                  {chipLabel(c, t)}
                  <X size={16} strokeWidth={1.75} aria-hidden="true" />
                </Button>
              ))}
            </div>
          )}
        />
      );
    }
    return (
      <>
        {!!people?.length && (
          <div role="group" aria-label={t("searchScreen.people")} className={css.people}>
            {people.map((p) => (
              <Button key={p.email} type="button" variant="secondary" className={css.person} aria-label={t("searchScreen.mailFrom", { name: p.name ?? p.email })} onClick={() => setInput(`from:${p.email} `)}>
                <Avatar name={p.name ?? p.email} size="sm" aria-hidden="true" />
                {p.name ?? p.email}
              </Button>
            ))}
          </div>
        )}
        <p role="status" className={css.count}>
          {threads.length < LIMIT ? t("searchScreen.results", { count: threads.length }) : t("searchScreen.resultsMax", { count: LIMIT })}
        </p>
        {/* In the order they came: exact matches always lead. */}
        {threads.map((thread, i) => {
          const head = headers.get(thread.id);
          return (
            <Fragment key={thread.id}>
              {head && <h2 className={css.tier}>{head.label}{head.subtitle && <span>{head.subtitle}</span>}</h2>}
              <Result thread={thread} hit={results.hits[i]} terms={results.explain.terms} active={thread.id === openId} onOpen={open} />
            </Fragment>
          );
        })}
      </>
    );
  }

  function start(): ReactNode {
    if (recent.length === 0) {
      return <EmptyState icon={<Search size={24} strokeWidth={1.75} />} title={t("searchScreen.startTitle")} description={t("common:search.emptyHint")} />;
    }
    return (
      <>
        <div className={css.recentHead}>
          <h2>{t("common:search.recent")}</h2>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              const before = recent;
              clearRecentSearches();
              setRecent([]);
              restore(before, t("searchScreen.cleared"));
            }}
          >
            {t("common:search.recentClear")}
          </Button>
        </div>
        {recent.map((q) => (
          <div key={q} className={css.recent}>
            <button type="button" data-row onClick={() => setInput(q)}>
              <Clock size={20} strokeWidth={1.75} aria-hidden="true" />
              <span>{q}</span>
            </button>
            <IconAction
              icon={X}
              label={t("common:search.recentRemove", { query: q })}
              onClick={() => {
                const before = recent;
                setRecent(forgetSearch(q));
                restore(before, t("searchScreen.removed"));
              }}
            />
          </div>
        ))}
      </>
    );
  }
}

function Question({ ask, onAnswer }: { ask: { question: string; options: { label: string; value: string }[] }; onAnswer: (text: string) => void }) {
  const { t } = useTranslation("mobile");
  const [text, setText] = useState("");
  return (
    <form className={css.question} onSubmit={(e) => { e.preventDefault(); onAnswer(text); }}>
      <p role="status">{ask.question}</p>
      <div className={css.answers}>
        {ask.options.map((o) => <Button key={o.value} type="button" variant="secondary" onClick={() => onAnswer(o.value)}>{o.label}</Button>)}
      </div>
      <Input label={t("common:search.aiFilterAnswer")} value={text} onChange={(e) => setText(e.target.value)} enterKeyHint="send" autoComplete="off" />
    </form>
  );
}

function Result({
  thread, hit, terms, active, onOpen,
}: { thread: ThreadSummary; hit?: SearchHit; terms: string[]; active: boolean; onOpen: (id: number) => void }) {
  const { t } = useTranslation("mobile");
  const { data: accounts } = useAccounts();
  const self = useMemo(() => new Set(accounts?.map((a) => a.email.toLowerCase())), [accounts]);
  const who = primaryCorrespondent(thread.participants, self);
  // Subject and sender show their own marks; say so only when the match isn't visible.
  const reason = hit && ["partial", "similar"].includes(hit.reason) ? t(`common:search.reason.${hit.reason}`) : null;
  return (
    <button type="button" data-row onClick={() => onOpen(thread.id)} aria-current={active || undefined} className={css.result} data-unread={thread.unreadCount > 0 || undefined}>
      {who && <Avatar name={addressName(who)} size="lg" aria-hidden="true" />}
      <span className={css.text}>
        <span className={css.first}>
          <span className={css.who}><Highlight text={participantSummary(thread.participants, self)} terms={terms} /></span>
          {thread.isStarred && <Star size={14} aria-label={t("starredMark")} className={css.star} />}
          {thread.hasAttachments && <Paperclip size={14} strokeWidth={1.75} aria-label={t("filesMark")} />}
          <span className={css.when}>{relativeTime(thread.lastMessageAt)}</span>
        </span>
        <span className={css.subject}><Highlight text={thread.subject} terms={terms} /></span>
        <span className={css.snippet}>
          {reason && <Badge size="sm" aria-label={t("searchScreen.matched", { where: reason })}>{reason}</Badge>}
          <Highlight text={thread.snippet} terms={terms} />
        </span>
      </span>
    </button>
  );
}

/** The value once typing pauses. Clearing takes effect at once. */
function useSettled(value: string, ms = 140) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (!value) return setSettled("");
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
