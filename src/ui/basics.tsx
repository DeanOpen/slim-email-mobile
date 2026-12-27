import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import type { Address } from "@core/ipc/types";
import { addressName, hueOf } from "@core/lib/format";
import { useSenderAvatar, useSettings } from "@core/queries/hooks";
import { Avatar as KitAvatar } from "@kit/avatar/avatar";
import { Button, type ButtonProps } from "@kit/button/button";
import { EmptyState } from "../kit/empty-state/empty-state";
import type { ThreadAction } from "../state/actions";

/* The kit's parts in the shapes a touch screen needs. */

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/** The app's icon, light or dark with the theme chosen in the app. */
export function Logo({ size, label, className }: { size: number; label?: boolean; className?: string }) {
  return (["light", "dark"] as const).map((theme) => (
    <img key={theme} src={`/logo-${theme}.png`} alt={label ? "Slim Email" : ""} width={size} height={size} draggable={false} data-logo={theme} className={cx("shrink-0", className)} />
  ));
}

/** A quiet round button, with 44px to touch however small it looks. */
export function IconButton({
  icon: Icon, label, active, danger, className, variant = "ghost", ...rest
}: { icon: LucideIcon; label: string; active?: boolean; danger?: boolean } & Omit<ButtonProps, "children">) {
  return (
    <Button
      variant={variant}
      aria-label={label}
      title={label}
      className={cx("w-10 shrink-0 p-0!", !rest.style?.borderRadius && "rounded-full!", active && "bg-chosen! text-accent!", danger && "text-danger!", className)}
      {...rest}
    >
      <Icon size={20} strokeWidth={1.75} aria-hidden />
    </Button>
  );
}

/** An icon in a bar. Its name is below it for whoever turned names on, and always there for a long press and a screen reader. */
export function BarButton({ action, bare, className }: { action: ThreadAction; bare?: boolean; className?: string }) {
  const Icon = action.icon;
  return (
    <Button
      variant="ghost"
      onClick={action.run}
      aria-label={action.label}
      title={action.label}
      className={cx("min-w-12 flex-1 px-0!", !bare && "h-14", className)}
    >
      <span className="flex flex-col items-center gap-1">
        <Icon size={22} strokeWidth={1.75} aria-hidden />
        {!bare && <span className="text-xs leading-none whitespace-nowrap">{action.short ?? action.label}</span>}
      </span>
    </Button>
  );
}

/** Large tile for the lower half of a half-open device. */
export function DeckButton({ action, primary }: { action: ThreadAction; primary?: boolean }) {
  const Icon = action.icon;
  return (
    <Button variant={primary ? "primary" : action.danger ? "danger" : "secondary"} onClick={action.run} className="h-full min-h-14 px-2!">
      <span className="flex flex-col items-center gap-2">
        <Icon size={24} strokeWidth={1.75} aria-hidden />
        <span>{action.label}</span>
      </span>
    </Button>
  );
}

/** Pixels of the normal size, following the size chosen for the app. */
export const rem = (px: number) => `${px / 16}rem`;

/** The one main action of a bar: an icon in the accent colour, with its name for whoever wants names. */
export function MainButton({ icon: Icon, label, names, className, ...rest }: { icon: LucideIcon; label: string; names: boolean } & Omit<ButtonProps, "children">) {
  return (
    <Button variant="primary" aria-label={label} title={label} className={cx("shrink-0", names ? "px-4!" : "w-12 p-0!", className)} {...rest}>
      <Icon size={20} strokeWidth={1.75} aria-hidden />
      {names && label}
    </Button>
  );
}

const TONES = ["violet", "sky", "teal", "green", "amber", "rose", "orchid"];

/** The sender's photo, or initials in a tint that stays the same for that sender. */
export function Avatar({ person, size = 44, lookup = true }: { person: Address; size?: number; lookup?: boolean }) {
  const { data: settings } = useSettings();
  const { data: src } = useSenderAvatar(person.email, lookup && !!person.email && settings?.showSenderPhotos !== false);
  const tone = `var(--tone-${TONES[hueOf(person.email.toLowerCase()) % TONES.length]})`;
  return (
    <KitAvatar
      aria-hidden
      name={addressName(person)}
      src={src ?? undefined}
      style={{
        width: rem(size), height: rem(size), fontSize: rem(size * 0.34), borderColor: "transparent",
        background: `color-mix(in oklab, ${tone} 15%, var(--surface))`, color: tone,
      }}
    />
  );
}

export function Empty({ title, body, icon, children }: { title: string; body?: string; icon?: ReactNode; children?: ReactNode }) {
  return (
    <div className="grid h-full place-items-center">
      <EmptyState title={title} description={body} icon={icon} action={children} />
    </div>
  );
}

export function TextButton({ primary, className, ...rest }: { primary?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <Button variant={primary ? "primary" : "secondary"} className={cx("shrink-0", className)} {...(rest as ButtonProps)} />;
}
