import { useEffect, useRef, useState } from "react";
import type { AiFilterTurn, AiSearchFilter } from "@core/ipc/types";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import { useUi } from "@core/stores/ui";

type Question = Extract<AiSearchFilter, { kind: "ask" }>;
interface State { request: string; history: AiFilterTurn[]; ask: Question | null; error: string | null }

/** Plain words in, a filter out. It may ask something first. */
export function useAiFilter() {
  const [state, setState] = useState<State | null>(null);
  const turn = useRef(0);
  const account = useUi((s) => s.accountFilter);
  const cancel = () => {
    turn.current++;
    setState(null);
  };
  // An answer for one account's mail says nothing about another's.
  useEffect(() => cancel, [account]);

  const run = async (text: string, history: AiFilterTurn[] = []) => {
    // Asking again starts from the words it was made from, not from its own filter.
    const made = useUi.getState().generatedSearchFilter;
    const request = made?.query === text ? made.request : text;
    const mine = ++turn.current;
    setState({ request, history, ask: null, error: null });
    try {
      const result = await call("ai_search_filter", { request, history, accountId: account });
      if (mine !== turn.current) return;
      if (result.kind === "ask") return setState({ request, history, ask: result, error: null });
      setState(null);
      useUi.getState().set({ searchQuery: result.query, generatedSearchFilter: { request, query: result.query } });
    } catch (err) {
      if (mine === turn.current) setState({ request, history, ask: null, error: errorMessage(err) });
    }
  };
  return {
    state,
    busy: state != null && !state.ask && !state.error,
    run,
    cancel,
    answer: (text: string) => {
      if (state?.ask && text.trim()) void run(state.request, [...state.history, { question: state.ask.question, answer: text.trim() }]);
    },
  };
}
