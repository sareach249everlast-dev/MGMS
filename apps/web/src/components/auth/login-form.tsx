"use client";

import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AlertBanner, Button } from "@wgms/ui";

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
  const [showPassword, setShowPassword] = useState(false);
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
    <div className="flex w-full max-w-sm flex-col gap-6">
      <div className="flex items-center gap-3">
        <span className="inline-flex size-10 items-center justify-center rounded-[12px] bg-gradient-to-br from-[#e15cf3] to-[#37437d] text-sm font-extrabold text-white shadow-xs">
          W
        </span>
        <div>
          <p className="text-base font-extrabold tracking-tight text-[var(--wgms-navy)] dark:text-[var(--foreground)]">
            WGMS
          </p>
          <p className="text-xs text-[var(--text-muted)]">Private Event &amp; Gift Console</p>
        </div>
      </div>

      <div>
        <h1 className="text-2xl font-bold tracking-tight">Sign In</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Hello, welcome back! Sign in using your workspace email and password.
        </p>
      </div>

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
          <label htmlFor="login-email" className="text-sm font-semibold">
            Email address <span className="text-[#dc2626]">*</span>
          </label>
          <div className="relative flex items-center">
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-10 w-full rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] py-2 pr-9 pl-3.5 text-sm transition-colors focus:border-[var(--wgms-orchid)] focus:bg-[var(--surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            />
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute right-3 size-4 text-[var(--text-muted)]"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
            >
              <rect x="2.5" y="4.5" width="15" height="11" rx="1.8" />
              <path d="m3.5 5.5 6.5 5 6.5-5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="login-password" className="text-sm font-semibold">
            Password <span className="text-[#dc2626]">*</span>
          </label>
          <div className="relative flex items-center">
            <input
              id="login-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="min-h-10 w-full rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-muted)] py-2 pr-10 pl-3.5 text-sm transition-colors focus:border-[var(--wgms-orchid)] focus:bg-[var(--surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2.5 rounded p-1 text-[var(--text-muted)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <svg
                aria-hidden="true"
                className="size-4"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              >
                <path d="M2.5 10s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5Z" />
                <circle cx="10" cy="10" r="2.2" />
                {!showPassword && <path d="m3.5 16.5 13-13" strokeLinecap="round" />}
              </svg>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-end">
          <Link
            className="text-sm font-semibold text-[var(--wgms-primary)] underline-offset-4 hover:underline"
            href="/forgot-password"
          >
            Forgot your password?
          </Link>
        </div>

        <Button type="submit" loading={submitting} className="w-full">
          {submitting ? "Signing in..." : "Sign in"}
        </Button>
      </form>

      <p className="border-t border-[var(--border-subtle)] pt-4 text-xs text-[var(--text-muted)]">
        Invite-only access: accounts are provisioned by an authorized administrator.
      </p>
    </div>
  );
}
