import { RecoveryForm } from "@/components/auth/recovery-form";
export const metadata = { referrer: "no-referrer" as const };
export default function Page() {
  return <RecoveryForm flow="forgot-password" />;
}
