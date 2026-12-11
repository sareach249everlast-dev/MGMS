import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { getVerifiedBffSession } from "@/lib/auth/bff-session";
import { sanitizeCallbackUrl } from "@/lib/auth/security";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly callbackUrl?: string; readonly reason?: string }>;
}) {
  const params = await searchParams;
  const safeCallback = sanitizeCallbackUrl(params.callbackUrl, "/dashboard");

  const session = await getVerifiedBffSession().catch(() => null);
  if (session?.status === "authenticated") redirect(safeCallback);

  return (
    <main className="mx-auto flex min-h-screen w-full items-center justify-center bg-[var(--wgms-canvas)] px-4 py-8 sm:px-6">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-[22px] border border-[var(--border-subtle)] bg-[var(--surface)] shadow-[0_10px_30px_rgba(55,67,125,0.08)] lg:grid-cols-2">
        <div className="flex items-center justify-center p-6 sm:p-10">
          <LoginForm callbackUrl={safeCallback} reason={params.reason} />
        </div>

        <aside
          aria-label="Workspace overview"
          className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#37437d] via-[#413880] to-[#7e229a] p-10 text-white lg:flex"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-[#e15cf3]/30 blur-2xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-24 size-72 rounded-full bg-[#e15cf3]/20 blur-2xl"
          />

          <div className="relative z-10">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1 text-xs font-semibold tracking-wide text-[#fae8ff]">
              Wedding Gift Management System
            </span>
            <h2 className="mt-5 text-3xl leading-tight font-bold tracking-tight">
              Modern event &amp; wedding gift governance.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-indigo-100">
              Built for wedding organizers, collection staff, and administrators with isolated event
              boundaries and exact USD &amp; KHR accounting.
            </p>
          </div>

          <ul className="relative z-10 mt-8 grid gap-3.5 text-sm text-indigo-50">
            <li className="rounded-[14px] border border-white/15 bg-white/10 px-4 py-3 backdrop-blur-xs">
              <p className="font-semibold text-white">Event-Scoped Access Control</p>
              <p className="mt-0.5 text-xs text-indigo-100">
                Every session, guest entry, and gift total stays bounded per wedding event.
              </p>
            </li>
            <li className="rounded-[14px] border border-white/15 bg-white/10 px-4 py-3 backdrop-blur-xs">
              <p className="font-semibold text-white">Dual-Currency Accuracy</p>
              <p className="mt-0.5 text-xs text-indigo-100">
                Native USD and KHR totals with dual-control verification and full audit trail.
              </p>
            </li>
            <li className="rounded-[14px] border border-white/15 bg-white/10 px-4 py-3 backdrop-blur-xs">
              <p className="font-semibold text-white">Invite-Only Security</p>
              <p className="mt-0.5 text-xs text-indigo-100">
                Server-custodied BFF sessions with instant deactivation and rotation protection.
              </p>
            </li>
          </ul>
        </aside>
      </div>
    </main>
  );
}
