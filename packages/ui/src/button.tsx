import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "./utils.js";

export type ButtonVariant = "primary" | "secondary" | "outline" | "danger";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  readonly loading?: boolean;
  readonly children: ReactNode;
}

const VARIANT_CLASSES: Readonly<Record<ButtonVariant, string>> = {
  primary: "bg-[#741f3d] text-[#fcfaf7] hover:bg-[#5e1831] focus-visible:outline-[#741f3d]",
  secondary: "bg-[#f1e3cf] text-[#1f1d20] hover:bg-[#e7d4b8] focus-visible:outline-[#b48a48]",
  outline:
    "border border-[#b48a48]/60 bg-transparent text-[#1f1d20] hover:bg-[#f1e3cf]/40 focus-visible:outline-[#741f3d]",
  danger: "bg-[#b91c1c] text-[#fcfaf7] hover:bg-[#991b1b] focus-visible:outline-[#b91c1c]",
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
        "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60",
        VARIANT_CLASSES[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
