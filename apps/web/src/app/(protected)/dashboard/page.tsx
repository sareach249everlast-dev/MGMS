import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle, StatusBadge } from "@wgms/ui";
import { filterVisibleNavItems } from "@/components/shell/nav-config";
import { requireProtectedSession } from "@/lib/auth/bff-session";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { user, platformPermissions } = await requireProtectedSession("/dashboard");
  const visibleItems = filterVisibleNavItems(platformPermissions).filter(
    (item) => item.id !== "dashboard",
  );

  const kpiCards = [
    {
      label: "Authorized Modules",
      value: String(visibleItems.length),
      hint: "Permission-scoped views",
    },
    {
      label: "Session Custody",
      value: "Opaque BFF",
      hint: "HttpOnly server-verified cookie",
    },
    {
      label: "Native Currencies",
      value: "USD · KHR",
      hint: "Zero auto-conversion (D08)",
    },
  ] as const;

  const guarantees = [
    {
      title: "0s Deactivation Lockout",
      detail:
        "Deactivated accounts and revoked assignments invalidate active sessions immediately.",
    },
    {
      title: "Private Event Boundary (D03)",
      detail: "Platform admin roles cannot read or mutate private wedding event records.",
    },
    {
      title: "Append-Only Audit Trail",
      detail:
        "Security and RBAC mutations stream via RabbitMQ outbox with automatic PII redaction.",
    },
  ] as const;

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Hello {user.displayName}, welcome back!
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <StatusBadge status="ACTIVE" />
          <Link
            href="/settings"
            className="inline-flex min-h-9 items-center rounded-full bg-[var(--surface)] px-4 py-1.5 text-xs font-semibold text-[var(--foreground)] shadow-xs ring-1 ring-[var(--border-subtle)] transition-colors hover:bg-[var(--wgms-orchid-soft)] hover:text-[var(--wgms-primary)]"
          >
            Account Settings
          </Link>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        {/* Main Ventixe Left Column */}
        <div className="flex flex-col gap-6">
          <section aria-label="Workspace highlights" className="grid gap-4 sm:grid-cols-3">
            {kpiCards.map((card) => (
              <Card key={card.label} className="flex items-center gap-4 p-5">
                <span
                  aria-hidden="true"
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--wgms-orchid-soft)] text-[var(--wgms-primary)]"
                >
                  <svg
                    className="size-5"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                  >
                    <circle cx="10" cy="10" r="6.5" />
                    <path
                      d="m7.5 10 1.7 1.7 3.3-3.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-[var(--text-muted)]">
                    {card.label}
                  </p>
                  <p className="mt-0.5 text-xl font-bold tracking-tight text-[var(--foreground)]">
                    {card.value}
                  </p>
                  <p className="truncate text-[11px] text-[var(--text-muted)]">{card.hint}</p>
                </div>
              </Card>
            ))}
          </section>

          <section aria-label="Authorized workspace areas" className="flex flex-col gap-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold tracking-tight">Workspace Modules</h2>
              <span className="rounded-full bg-[var(--surface)] px-3 py-1 text-xs font-semibold text-[var(--text-muted)] ring-1 ring-[var(--border-subtle)]">
                Gate G1 Verified
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
              {visibleItems.map((item) => (
                <Card key={item.id} className="flex flex-col justify-between p-5">
                  <div>
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <span className="rounded-full bg-[var(--wgms-orchid-soft)] px-3 py-0.5 text-[11px] font-semibold text-[var(--wgms-primary)] capitalize">
                        {item.section}
                      </span>
                      <span className="text-[11px] font-medium text-[var(--text-muted)]">
                        Active
                      </span>
                    </div>
                    <CardHeader className="mb-2">
                      <CardTitle className="text-base">{item.label}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm text-[var(--text-muted)]">
                        Open your permission-scoped {item.label.toLowerCase()} workspace.
                      </p>
                    </CardContent>
                  </div>
                  <div className="mt-5 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
                    <span className="text-xs font-medium text-[var(--text-muted)]">
                      Server-verified
                    </span>
                    <Link
                      href={item.href}
                      className="rounded-full bg-[var(--surface-muted)] px-3.5 py-1 text-xs font-semibold text-[var(--wgms-primary)] transition-colors hover:bg-[var(--wgms-orchid-soft)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
                    >
                      Open {item.label}
                    </Link>
                  </div>
                </Card>
              ))}
            </div>
          </section>
        </div>

        {/* Ventixe Right Context Column */}
        <aside aria-label="Security overview" className="flex flex-col gap-5">
          <Card className="overflow-hidden p-0">
            <div className="bg-gradient-to-br from-[#37437d] via-[#4a3986] to-[#9b1fa9] p-5 text-white">
              <span className="inline-block rounded-full bg-white/20 px-3 py-0.5 text-[11px] font-semibold text-white">
                Identity &amp; RBAC
              </span>
              <h2 className="mt-3 text-lg font-bold tracking-tight">Sprint 2 Foundation</h2>
              <p className="mt-1 text-xs leading-relaxed text-indigo-100">
                Authentication, session rotation, user directory, and audit outbox verified under
                Gate G1.
              </p>
            </div>
            <div className="flex items-center justify-between p-4">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                Next: Wedding Events (S3)
              </span>
              <Link
                href="/events"
                className="rounded-full bg-[#a220b3] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#891998]"
              >
                View Events
              </Link>
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-bold tracking-tight">System Safeguards</h2>
            <ul className="mt-4 flex flex-col gap-4">
              {guarantees.map((item) => (
                <li key={item.title} className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[var(--wgms-primary)]"
                  >
                    <svg
                      className="size-3.5"
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="m5 10 3.2 3.2L15 6.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <div>
                    <p className="text-xs font-bold text-[var(--foreground)]">{item.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">
                      {item.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  );
}
