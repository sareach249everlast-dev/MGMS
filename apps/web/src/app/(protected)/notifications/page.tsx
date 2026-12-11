import { Card, CardContent, CardHeader, CardTitle } from "@wgms/ui";
import { requireProtectedSession } from "@/lib/auth/bff-session";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  await requireProtectedSession("/notifications");

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-xs font-medium text-[var(--text-muted)]">
          <span className="text-[var(--wgms-primary)]">Dashboard</span> / Notifications
        </p>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight">Notifications</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Operational Inbox</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-[var(--text-muted)]">
            No notifications yet. In-app operational alerts and verification notices will appear
            here once notification streams are active.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
