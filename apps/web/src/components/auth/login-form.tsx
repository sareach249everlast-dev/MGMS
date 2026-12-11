"use client";

import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AlertBanner, Button, Card, CardContent, CardHeader, CardTitle } from "@wgms/ui";

export interface LoginFormProps {
  readonly callbackUrl: string;
  readonly reason?: string;
}

const REASON_MESSAGES: Readonly<
  Record<string, { tone: "warning" | "info"; title: string; body: string }>
> = {
  session_expired: {
    tone: "warning",
    title: "Session expired",
    body: "Your browser session expired. Sign in again to continue.",
  },
  session_revoked: {
    tone: "warning",
    title: "Session ended",
    body: "Your session was signed out or deactivated. Sign in again with an active account.",
  },
  service_unavailable: {
    tone: "warning",
    title: "Verification unavailable",
    body: "Unable to verify your session right now. Please sign in or retry in a moment.",
  },
};

export function LoginForm({ callbackUrl, reason }: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const notice = reason ? REASON_MESSAGES[reason] : undefined;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setErrorMessage(null);

    if (!email.trim() || !password) {
      setErrorMessage("Enter both your email address and password.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await signIn("credentials", {
        email: email.trim(),
        password,
        redirect: false,
        redirectTo: callbackUrl,
      });

      if (!result || result.error) {
        setErrorMessage("Invalid email or password, or your account is not active.");
        return;
      }

      router.replace(callbackUrl);
      router.refresh();
    } catch {
      setErrorMessage("Authentication service could not be reached. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <p className="text-xs font-semibold tracking-widest text-[#741f3d] uppercase dark:text-[#e7c998]">
          Private Workspace
        </p>
        <CardTitle className="text-2xl">Sign in to WGMS</CardTitle>
        <p className="text-sm text-[var(--text-muted)]">
          Invite-only access for wedding organizers, event staff, and administrators.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {notice ? (
          <AlertBanner tone={notice.tone} title={notice.title}>
            {notice.body}
          </AlertBanner>
        ) : null}

        {errorMessage ? (
          <AlertBanner tone="error" title="Sign-in failed">
            {errorMessage}
          </AlertBanner>
        ) : null}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="login-email" className="text-sm font-medium">
              Email address
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="login-password" className="text-sm font-medium">
              Password
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="min-h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            />
          </div>

          <Button type="submit" loading={submitting} className="mt-2 w-full">
            {submitting ? "Signing in..." : "Sign in"}
          </Button>
        </form>
        <Link className="underline" href="/forgot-password">
          Forgot your password?
        </Link>
      </CardContent>
    </Card>
  );
}
