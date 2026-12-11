import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "./utils.js";

export type ButtonVariant = "primary" | "secondary" | "outline" | "danger";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  readonly loading?: boolean;
  readonly children: ReactNode;
}

const VARIANT_CLASSES: Readonly<Record<ButtonVariant, string>> = {
  primary:
    "bg-[#a220b3] text-[#ffffff] shadow-xs hover:bg-[#891998] focus-visible:outline-[#a220b3] dark:bg-[#d946ef] dark:text-[#121324] dark:hover:bg-[#e879f9]",
  secondary:
    "bg-[#37437d] text-[#ffffff] shadow-xs hover:bg-[#2b3564] focus-visible:outline-[#37437d] dark:bg-[#49579e] dark:hover:bg-[#5c6bb5]",
  outline:
    "border border-[#e4e5f3] bg-[var(--surface,#ffffff)] text-[var(--foreground,#1e2246)] hover:bg-[#f5eefe] hover:border-[#e15cf3]/50 focus-visible:outline-[#a220b3] dark:border-[#2e3256] dark:hover:bg-[#252847]",
  danger:
    "bg-[#dc2626] text-[#ffffff] shadow-xs hover:bg-[#b91c1c] focus-visible:outline-[#dc2626]",
};

export function Button({
  variant = "primary",
  loading = false,
  disabled,
  className,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  const isDisabled = Boolean(disabled || loading);
  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        "inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-full px-5 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60",
        VARIANT_CLASSES[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
