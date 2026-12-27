import type { ComponentProps } from "react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@kit/button/button";
import s from "./screen.module.css";

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/** A square kit button holding just an icon. */
export function IconAction({ icon: Icon, label, className, ...rest }: { icon: LucideIcon; label: string } & Omit<ComponentProps<typeof Button>, "children">) {
  return (
    <Button type="button" variant="ghost" aria-label={label} title={label} className={cx(s.icon, className)} {...rest}>
      <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
    </Button>
  );
}
