"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { AccountForm } from "@/components/account/account-form";
import { recover, type RecoveryFlow } from "@/lib/account/actions";
import { Card } from "@wgms/ui";

const titles = {
  "forgot-password": "Recover your account",
  "reset-password": "Reset your password",
  "verify-email": "Verify your email",
};
export function RecoveryForm({ flow }: { flow: RecoveryFlow }) {
  const tokenField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!tokenField.current) return;
    const url = new URL(window.location.href);
    const token =
      new URLSearchParams(url.hash.slice(1)).get("token") ?? url.searchParams.get("token");
    if (token) {
      tokenField.current.value = token;
      window.history.replaceState(window.history.state, "", url.pathname);
    }
  }, [flow]);
  return (
    <main className="mx-auto grid min-h-screen max-w-md content-center px-5">
      <Card>
        <h1>{titles[flow]}</h1>
        <AccountForm
          action={recover.bind(null, flow)}
          label={flow === "forgot-password" ? "Send reset link" : titles[flow]}
          recovery
        >
          {flow === "forgot-password" ? (
            <label>
              Email address
              <input type="email" name="email" autoComplete="email" maxLength={320} required />
            </label>
          ) : (
            <label>
              Code from your email
              <input
                ref={tokenField}
                type="password"
                name="token"
                autoComplete="off"
                required
                minLength={16}
                maxLength={256}
              />
            </label>
          )}
          {flow === "reset-password" && (
            <label>
              New password (12–128 characters)
              <input
                type="password"
                name="newPassword"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
              />
            </label>
          )}
        </AccountForm>
        <Link className="underline" href="/login">
          Back to sign in
        </Link>
      </Card>
    </main>
  );
}
