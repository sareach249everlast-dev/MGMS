"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@wgms/ui";
import type { ShellNavItem } from "@/components/shell/nav-config";

export interface AppShellUser {
  readonly id: string;
  readonly displayName: string;
}

export interface AppShellProps {
  readonly user: AppShellUser;
  readonly navItems: readonly ShellNavItem[];
  readonly children: ReactNode;
}

export function AppShell({ user, navItems, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch("/api/bff/logout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  const renderNavLinks = () => (
    <nav aria-label="Primary navigation" className="flex flex-col gap-1">
      {navItems.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.id}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-10 items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#741f3d] ${
              active
                ? "bg-[#741f3d] text-[#fcfaf7]"
                : "text-[var(--foreground)] hover:bg-[#f1e3cf]/60 dark:hover:bg-[#2c2530]"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[#741f3d] focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-[#fcfaf7]"
      >
        Skip to content
      </a>

      <div className="flex min-h-screen">
        {/* Desktop Sidebar */}
        <aside
          aria-label="Workspace sidebar"
          className="hidden w-64 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-6 md:flex"
        >
          <div className="mb-6 px-2">
            <p className="text-xs font-semibold tracking-widest text-[#741f3d] uppercase dark:text-[#e7c998]">
              WGMS
            </p>
            <h1 className="mt-1 text-base font-semibold tracking-tight">Private Gift Ledger</h1>
          </div>
          <div className="flex-1">{renderNavLinks()}</div>
          <div className="mt-6 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2.5 text-xs text-[var(--text-muted)]">
            Event data is isolated per event assignment.
          </div>
        </aside>

        {/* Mobile Drawer */}
        {drawerOpen ? (
          <div
            className="fixed inset-0 z-40 flex md:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
          >
            <div
              className="fixed inset-0 bg-black/45"
              aria-hidden="true"
              onClick={() => setDrawerOpen(false)}
            />
            <div className="relative z-10 flex w-72 max-w-[82vw] flex-col bg-[var(--surface)] px-4 py-6 shadow-xl">
              <div className="mb-6 flex items-center justify-between px-2">
                <span className="text-sm font-semibold tracking-wide text-[#741f3d] uppercase dark:text-[#e7c998]">
                  WGMS Navigation
                </span>
                <Button
                  variant="outline"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close navigation menu"
                >
                  Close
                </Button>
              </div>
              {renderNavLinks()}
            </div>
          </div>
        ) : null}

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                className="md:hidden"
                aria-expanded={drawerOpen}
                aria-label="Open navigation menu"
                onClick={() => setDrawerOpen(true)}
              >
                Menu
              </Button>
              <div className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-medium">
                <span className="text-[var(--text-muted)]">Scope:</span>
                <span>All Authorized Events</span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Link
                href="/notifications"
                className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:bg-[#f1e3cf]/50 focus-visible:outline-2 focus-visible:outline-[#741f3d]"
              >
                Notifications
              </Link>
              <div className="flex items-center gap-2 border-l border-[var(--border-subtle)] pl-3">
                <span className="text-sm font-medium" data-testid="shell-user-name">
                  {user.displayName}
                </span>
                <Button
                  variant="secondary"
                  loading={signingOut}
                  onClick={handleSignOut}
                  aria-label="Sign out"
                >
                  Sign out
                </Button>
              </div>
            </div>
          </header>

          <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
