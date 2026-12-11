"use client";
import { Button } from "@wgms/ui";
export default function AccountPageError({ reset }: { reset: () => void }) {
  return (
    <section role="alert">
      <h2>Unable to load this page</h2>
      <p>Try again to reload your workspace data.</p>
      <Button onClick={reset}>Retry</Button>
    </section>
  );
}
