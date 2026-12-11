export interface ShellNavItem {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  readonly section: "workspace" | "admin" | "account";
  readonly requiredPlatformPermission?: "users.manage" | "roles.read";
}

export const SHELL_NAV_ITEMS: readonly ShellNavItem[] = [
  { id: "dashboard", label: "Dashboard", href: "/dashboard", section: "workspace" },
  { id: "events", label: "Wedding Events", href: "/events", section: "workspace" },
  { id: "notifications", label: "Notifications", href: "/notifications", section: "workspace" },
  {
    id: "admin-users",
    label: "Users",
    href: "/admin/users",
    section: "admin",
    requiredPlatformPermission: "users.manage",
  },
  {
    id: "admin-roles",
    label: "Roles & Permissions",
    href: "/admin/roles",
    section: "admin",
    requiredPlatformPermission: "roles.read",
  },
  { id: "settings", label: "Settings", href: "/settings", section: "account" },
];

/**
 * Filters navigation links dynamically against the actor's authoritative platform permissions.
 * UI visibility is convenience only; backend APIs remain authoritative.
 */
export function filterVisibleNavItems(
  platformPermissions: readonly string[],
): readonly ShellNavItem[] {
  const permissionSet = new Set(platformPermissions);
  return SHELL_NAV_ITEMS.filter(
    (item) =>
      !item.requiredPlatformPermission || permissionSet.has(item.requiredPlatformPermission),
  );
}
