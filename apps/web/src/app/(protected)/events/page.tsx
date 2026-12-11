import { Card, CardContent, CardHeader, CardTitle, StatusBadge } from "@wgms/ui";
import { requireProtectedSession } from "@/lib/auth/bff-session";

export const dynamic = "force-dynamic";

export default async function EventsPage() {
  await requireProtectedSession("/events");

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[var(--text-muted)]">
            <span className="text-[var(--wgms-primary)]">Dashboard</span> / Wedding Events
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight">Wedding Events</h1>
        </div>
        <StatusBadge status="DRAFT" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Event Directory (Upcoming in Sprint 3)</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-[var(--text-muted)]">
            Authorized event-scoped listings, lifecycle controls, and event staff assignments will
            be wired in Sprint 3 (`WG-S3`). Every event route remains protected by server-side BFF
            session verification.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
