import type { ReactNode } from "react";
import { cn } from "./utils.js";

export type AlertTone = "info" | "success" | "warning" | "error";

const TONE_CLASSES: Readonly<Record<AlertTone, string>> = {
  info: "border-[#b48a48]/50 bg-[#f1e3cf]/40 text-[#1f1d20]",
  success: "border-[#15803d]/40 bg-[#dcfce7] text-[#166534]",
  warning: "border-[#b45309]/40 bg-[#fef3c7] text-[#92400e]",
  error: "border-[#b91c1c]/40 bg-[#fee2e2] text-[#991b1b]",
};

export function AlertBanner({
  tone = "info",
  title,
  children,
  className,
}: {
  readonly tone?: AlertTone;
  readonly title: string;
  readonly children?: ReactNode;
  readonly className?: string;
}) {
  const role = tone === "error" || tone === "warning" ? "alert" : "status";
  return (
    <div
      role={role}
      className={cn("rounded-lg border px-4 py-3 text-sm", TONE_CLASSES[tone], className)}
    >
      <p className="font-semibold">{title}</p>
      {children ? <div className="mt-1">{children}</div> : null}
    </div>
  );
}
