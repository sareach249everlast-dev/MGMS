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
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col items-center justify-center px-6 py-12">
      <LoginForm callbackUrl={safeCallback} reason={params.reason} />
    </main>
  );
}
