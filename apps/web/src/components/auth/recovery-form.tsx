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

const descriptions = {
  "forgot-password":
    "Enter your account email and we will send recovery instructions if the account is active.",
  "reset-password": "Enter your single-use recovery code and choose a strong new password.",
  "verify-email": "Confirm your email address using the single-use verification code.",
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
    <main className="mx-auto flex min-h-screen w-full items-center justify-center bg-[var(--wgms-canvas)] px-4 py-10">
      <Card className="w-full max-w-md p-7 sm:p-8">
        <div className="mb-5 flex items-center gap-3">
          <span className="inline-flex size-9 items-center justify-center rounded-[10px] bg-gradient-to-br from-[#e15cf3] to-[#37437d] text-xs font-extrabold text-white">
            W
          </span>
          <div>
            <p className="text-sm font-extrabold tracking-tight text-[var(--wgms-navy)] dark:text-[var(--foreground)]">
              WGMS
            </p>
            <p className="text-xs text-[var(--text-muted)]">Account Recovery</p>
          </div>
        </div>

        <h1 className="text-xl font-bold tracking-tight">{titles[flow]}</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">{descriptions[flow]}</p>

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

        <div className="border-t border-[var(--border-subtle)] pt-4">
          <Link
            className="text-sm font-semibold text-[var(--wgms-primary)] underline-offset-4 hover:underline"
            href="/login"
          >
            Back to sign in
          </Link>
        </div>
      </Card>
    </main>
  );
}
