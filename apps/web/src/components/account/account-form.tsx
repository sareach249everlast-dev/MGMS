"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@wgms/ui";
import type { FormResult } from "@/lib/account/actions";

export function AccountForm({
  action,
  label,
  children,
  recovery = false,
}: {
  action: (form: FormData) => Promise<FormResult>;
  label: string;
  children?: ReactNode;
  recovery?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<FormResult | null>(null);
  const router = useRouter();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setResult(null);
    try {
      const response = await action(data);
      setResult(response);
      if (response.ok) {
        if (recovery) form.reset();
        else router.refresh();
      }
    } catch {
      setResult({
        ok: false,
        message: "Unable to reach the service. Check your connection and retry.",
      });
    } finally {
      setPending(false);
    }
  }
  return (
    <form method="post" onSubmit={submit} aria-label={label} className="account-form">
      <fieldset disabled={pending || (recovery && result?.ok)}>
        {children}
        <Button type="submit" loading={pending}>
          {pending ? "Submitting…" : label}
        </Button>
      </fieldset>
      {result && <p role={result.ok ? "status" : "alert"}>{result.message}</p>}
    </form>
  );
}
