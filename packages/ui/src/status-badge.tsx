import { cn } from "./utils.js";

export type SemanticStatus =
  | "PENDING"
  | "VERIFIED"
  | "REJECTED"
  | "REQUIRES_CORRECTION"
  | "OPEN"
  | "CLOSED"
  | "DRAFT"
  | "ACTIVE"
  | "ARCHIVED";

const STATUS_META: Readonly<Record<SemanticStatus, { label: string; classes: string }>> = {
  PENDING: {
    label: "Pending",
    classes: "border-[#b45309]/40 bg-[#fef3c7] text-[#92400e]",
  },
  VERIFIED: {
    label: "Verified",
    classes: "border-[#15803d]/40 bg-[#dcfce7] text-[#166534]",
  },
  REJECTED: {
    label: "Rejected",
    classes: "border-[#b91c1c]/40 bg-[#fee2e2] text-[#991b1b]",
  },
  REQUIRES_CORRECTION: {
    label: "Correction Required",
    classes: "border-[#b45309]/40 bg-[#ffedd5] text-[#9a3412]",
  },
  OPEN: {
    label: "Open",
    classes: "border-[#15803d]/40 bg-[#dcfce7] text-[#166534]",
  },
  CLOSED: {
    label: "Closed",
    classes: "border-[#1f1d20]/30 bg-[#f3f4f6] text-[#374151]",
  },
  DRAFT: {
    label: "Draft",
    classes: "border-[#1f1d20]/30 bg-[#f3f4f6] text-[#374151]",
  },
  ACTIVE: {
    label: "Active",
    classes: "border-[#15803d]/40 bg-[#dcfce7] text-[#166534]",
  },
  ARCHIVED: {
    label: "Archived",
    classes: "border-[#1f1d20]/30 bg-[#e5e7eb] text-[#374151]",
  },
};

/**
 * Semantic status pill with explicit text label (never color-only per WCAG 2.2 AA).
 */
export function StatusBadge({
  status,
  className,
}: {
  readonly status: SemanticStatus;
  readonly className?: string;
}) {
  const meta = STATUS_META[status];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        meta.classes,
        className,
      )}
    >
      {meta.label}
    </span>
  );
}
