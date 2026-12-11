import { redirect } from "next/navigation";
import { getVerifiedBffSession } from "@/lib/auth/bff-session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let authenticated = false;
  try {
    const session = await getVerifiedBffSession();
    authenticated = session.status === "authenticated";
  } catch {
    authenticated = false;
  }

  if (authenticated) {
    redirect("/dashboard");
  }
  redirect("/login");
}
