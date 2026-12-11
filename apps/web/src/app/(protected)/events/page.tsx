import { Card, CardContent, CardHeader, CardTitle } from "@wgms/ui";
import { requireProtectedSession } from "@/lib/auth/bff-session";

export const dynamic = "force-dynamic";

export default async function EventsPage() {
  await requireProtectedSession("/events");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Wedding Events</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-[var(--text-muted)]">
          Authorized event-scoped listings and controls will be wired in Sprint 3 (`WG-S3`). Every
          event route remains protected by server-side BFF session verification.
        </p>
      </CardContent>
    </Card>
  );
}
