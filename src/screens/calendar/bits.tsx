import type { ComponentProps } from "react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@kit/button/button";
import s from "./screen.module.css";

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/** Today's date on a calendar leaf. */
export function TodayIcon({ day }: { day: number }) {
  return (
    <svg className="lucide" width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" aria-hidden="true">
      <path d="M8 2v3.5M16 2v3.5" />
      <rect x="3" y="4" width="18" height="17" rx="4" />
      <text x="12" y="17" textAnchor="middle" fill="currentColor" stroke="none" fontSize="10" fontWeight={600}>{day}</text>
    </svg>
  );
}

/** A square kit button holding just an icon. */
export function IconAction({ icon: Icon, label, className, ...rest }: { icon: LucideIcon; label: string } & Omit<ComponentProps<typeof Button>, "children">) {
  return (
    <Button type="button" variant="ghost" aria-label={label} title={label} className={cx(s.icon, className)} {...rest}>
      <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
    </Button>
  );
}
