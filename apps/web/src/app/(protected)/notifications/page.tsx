import { Card, CardContent, CardHeader, CardTitle } from "@wgms/ui";
import { requireProtectedSession } from "@/lib/auth/bff-session";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  await requireProtectedSession("/notifications");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Notifications</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-[var(--text-muted)]">
          No notifications yet. In-app operational alerts and verification notices will appear here
          once notification streams are active.
        </p>
      </CardContent>
    </Card>
  );
}
