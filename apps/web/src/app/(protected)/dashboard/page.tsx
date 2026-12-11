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

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Dashboard</h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Welcome back, {user.displayName}. Your browser session uses an opaque HttpOnly BFF
            cookie with server-side token custody.
          </p>
        </div>
        <StatusBadge status="ACTIVE" />
      </section>

      <section
        aria-label="Authorized workspace areas"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        {visibleItems.map((item) => (
          <Card key={item.id}>
            <CardHeader>
              <CardTitle>{item.label}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="text-[var(--text-muted)]">
                Open your permission-scoped {item.label.toLowerCase()} workspace.
              </p>
              <Link
                href={item.href}
                className="text-sm font-medium text-[#741f3d] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-[#741f3d] dark:text-[#e7c998]"
              >
                Open {item.label}
              </Link>
            </CardContent>
          </Card>
        ))}
      </section>
    </div>
  );
}
