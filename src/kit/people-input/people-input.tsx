import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { call } from "@core/ipc/commands";
import type { Address } from "@core/ipc/types";
import { addressName, isValidEmail } from "@core/lib/format";
import { motionTokens } from "@kit/lib/motion-tokens";
import { Avatar, cx } from "../../ui/basics";

const same = (a: Address, b: Address) => a.email.toLowerCase() === b.email.toLowerCase();

/**
 * The kit's tag input for people. The shared one holds plain words; this one holds addresses with a photo, suggests contacts, takes a pasted
 * list, and leaves what is still being typed with the owner (`text`), so it is never lost. Backspace picks the last person first, then removes.
 */
export function PeopleInput({
  label, people, text, accountId, autoFocus, trailing, onPeople, onText,
}: {
  label: string;
  people: Address[];
  text: string;
  accountId?: number;
  autoFocus?: boolean;
  trailing?: ReactNode;
  onPeople: (next: Address[]) => void;
  onText: (next: string) => void;
}) {
  const { t } = useTranslation("mobile");
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const still = useReducedMotion();
  const [picked, setPicked] = useState(false);
  const [focused, setFocused] = useState(false);
  const [found, setFound] = useState<Address[]>([]);

  useEffect(() => {
    if (autoFocus) input.current?.focus({ preventScroll: true });
  }, [autoFocus]);
  useEffect(() => {
    if (!focused || !text.trim()) return setFound([]);
    let stale = false;
    const timer = setTimeout(() => {
      call("list_contacts", { prefix: text.trim(), accountId, limit: 5 })
        .then((hits) => !stale && setFound(hits.filter((h) => !people.some((p) => same(p, h)))))
        .catch(() => !stale && setFound([]));
    }, 80);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [text, focused, accountId, people]);

  const add = (person: Address) => {
    if (!people.some((p) => same(p, person))) onPeople([...people, person]);
    onText("");
    setFound([]);
    input.current?.focus();
  };
  const typed = (value: string) => {
    // Paste of several addresses, or a separator after one.
    const parts = value.split(/[\s,;]+/);
    if (parts.length < 2) return onText(value);
    const ready = parts.filter(isValidEmail).map((email) => ({ name: null, email }));
    if (ready.length === 0) return onText(value);
    onPeople([...people, ...ready.filter((r) => !people.some((p) => same(p, r)))]);
    onText(parts.filter((p) => p && !isValidEmail(p)).join(" "));
  };
  const commit = () => {
    if (isValidEmail(text.trim())) add({ name: null, email: text.trim() });
  };
  const bad = !focused && text.trim() !== "";

  return (
    <div className="shrink-0 border-b border-line-soft">
      <div className="flex min-h-14 items-start gap-2 pl-4" onClick={(e) => e.target === e.currentTarget && input.current?.focus()}>
        <label htmlFor={id} className="w-9 shrink-0 pt-4 text-muted">{label}</label>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 py-1">
          <AnimatePresence initial={false} mode="popLayout">
          {people.map((p, i) => (
            <motion.button
              layout={still ? false : "position"}
              initial={{ opacity: 0, scale: still ? 1 : 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: still ? 1 : 0.9, transition: { duration: motionTokens.duration.instant } }}
              transition={still ? { duration: 0 } : motionTokens.spring.morph}
              key={p.email}
              type="button"
              aria-label={t("removePerson", { name: addressName(p) })}
              title={p.email}
              onClick={() => onPeople(people.filter((x) => x !== p))}
              className="group/chip flex h-12 max-w-full items-center"
            >
              <span className={cx("flex h-9 min-w-0 items-center gap-1.5 rounded-full border pr-2.5 pl-1", picked && i === people.length - 1 ? "border-accent bg-chosen" : "border-line bg-bg1 group-active/chip:bg-bg2 over:bg-bg2")}>
                <Avatar person={p} size={26} />
                <span className="truncate text-sm font-medium">{addressName(p)}</span>
                <X size={16} strokeWidth={1.75} className="shrink-0 text-muted" aria-hidden />
              </span>
            </motion.button>
          ))}
          </AnimatePresence>
          <input
            ref={input}
            id={id}
            type="email"
            multiple
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            value={text}
            aria-invalid={bad || undefined}
            onChange={(e) => {
              setPicked(false);
              typed(e.target.value);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setFocused(false);
              setPicked(false);
              if (isValidEmail(text.trim())) {
                onPeople([...people, { name: null, email: text.trim() }]);
                onText("");
              }
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter" || (e.key === "Tab" && text.trim() && (found[0] || isValidEmail(text.trim())))) {
                e.preventDefault();
                if (found[0]) add(found[0]);
                else commit();
              } else if (e.key === "Backspace" && !text && people.length > 0) {
                if (picked) onPeople(people.slice(0, -1));
                setPicked(!picked);
              }
            }}
            className={cx("h-12 flex-1 bg-transparent", text ? "min-w-24" : "min-w-4", bad && "text-danger")}
          />
        </div>
        {trailing}
      </div>
      {found.length > 0 && (
        <ul className="pb-2">
          {found.map((c) => (
            <li key={c.email}>
              <button
                type="button"
                // Keep the keyboard up while picking.
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => add({ name: c.name, email: c.email })}
                className="flex min-h-14 w-full items-center gap-3 px-4 text-left active:bg-bg2 over:bg-bg2"
              >
                <Avatar person={c} size={36} />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{addressName(c)}</span>
                  <span className="block truncate text-sm text-muted">{c.email}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
