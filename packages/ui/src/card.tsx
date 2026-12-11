import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "./utils.js";

export function Card({
  className,
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { readonly children: ReactNode }) {
  return (
    <div
      className={cn(
        "rounded-[16px] border border-[var(--border-subtle,#e7e8f5)] bg-[var(--surface,#ffffff)] p-6 shadow-[0_2px_10px_rgba(55,67,125,0.04)]",
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className,
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return <div className={cn("mb-3 flex flex-col gap-1", className)}>{children}</div>;
}

export function CardTitle({
  className,
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return <h2 className={cn("text-lg font-semibold tracking-tight", className)}>{children}</h2>;
}

export function CardContent({
  className,
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return <div className={cn("text-sm", className)}>{children}</div>;
}
