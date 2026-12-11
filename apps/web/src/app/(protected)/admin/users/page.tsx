import Link from "next/link";
import { AlertBanner, StatusBadge } from "@wgms/ui";
import { AccountForm } from "@/components/account/account-form";
import { ProfileFields } from "@/components/account/fields";
import { createUser, saveProfile, changeStatus, changeGrant } from "@/lib/account/actions";
import { readAccountData, type Profile, type DirectoryRole } from "@/lib/account/gateway";
import { requireServerSession } from "@/lib/auth/bff-session";
export const dynamic = "force-dynamic";

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; cursorId?: string; cursorCreatedAt?: string }>;
}) {
  const {
    accessToken,
    user: actor,
    platformPermissions,
  } = await requireServerSession("/admin/users");
  if (!platformPermissions.includes("users.manage"))
    return (
      <AlertBanner tone="error" title="Access denied">
        Directory management permission is required.
      </AlertBanner>
    );
  const params = await searchParams;
  const query = new URLSearchParams();
  if (params.status && ["INVITED", "ACTIVE", "DISABLED"].includes(params.status))
    query.set("status", params.status);
  if (params.cursorId && params.cursorCreatedAt) {
    query.set("cursorId", params.cursorId);
    query.set("cursorCreatedAt", params.cursorCreatedAt);
  }
  const manageRoles =
    platformPermissions.includes("roles.manage") && platformPermissions.includes("roles.read");
  const [page, roles] = await Promise.all([
    readAccountData<Profile[]>(accessToken, "users?" + query),
    manageRoles ? readAccountData<DirectoryRole[]>(accessToken, "roles") : null,
  ]);
  const grantable =
    roles?.data.filter(
      (r) =>
        r.scope === "PLATFORM" && r.permissionCodes.every((p) => platformPermissions.includes(p)),
    ) ?? [];
  const next = new URLSearchParams(query);
  if (page.meta?.nextCursor) {
    const cursor = JSON.parse(page.meta.nextCursor);
    next.set("cursorId", cursor.id);
    next.set("cursorCreatedAt", cursor.createdAt);
  }
  return (
    <article className="account-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[var(--text-muted)]">
            <span className="text-[var(--wgms-primary)]">Dashboard</span> / Administration / Users
          </p>
          <h1>Users</h1>
        </div>
        <span className="rounded-full bg-[var(--surface)] px-3.5 py-1 text-xs font-semibold text-[var(--text-muted)] ring-1 ring-[var(--border-subtle)]">
          {page.data.length} shown
        </span>
      </div>
      <section>
        <details>
          <summary>Create user</summary>
          <AccountForm action={createUser} label="Create user profile">
            <ProfileFields />
          </AccountForm>
        </details>
      </section>
      <section>
        <h2>User directory</h2>
        <form className="account-form" method="get">
          <label>
            Status
            <select name="status" defaultValue={params.status ?? ""}>
              <option value="">All statuses</option>
              {["ACTIVE", "INVITED", "DISABLED"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <button type="submit">Filter users</button>
        </form>
        {page.data.length === 0 && <p>No users match this filter.</p>}
        {page.data.map((u) => (
          <details className="account-row" key={u.id}>
            <summary>
              <span className="flex flex-wrap items-center gap-2.5">
                <span>{u.displayName}</span>
                <StatusBadge
                  status={
                    u.status === "ACTIVE"
                      ? "ACTIVE"
                      : u.status === "INVITED"
                        ? "PENDING"
                        : "ARCHIVED"
                  }
                />
                <span className="sr-only">· {u.status}</span>
              </span>
            </summary>
            <p>{u.emailNormalized}</p>
            <AccountForm
              key={u.version}
              action={saveProfile.bind(null, u.id)}
              label="Save user profile"
            >
              <ProfileFields user={u} />
            </AccountForm>
            {u.status !== "ACTIVE" && (
              <AccountForm
                action={changeStatus.bind(null, u.id, "activate")}
                label="Activate account"
              >
                <input type="hidden" name="version" value={u.version} />
              </AccountForm>
            )}
            {u.id !== actor.id && u.status !== "DISABLED" && (
              <AccountForm
                action={changeStatus.bind(null, u.id, "deactivate")}
                label="Deactivate account"
              >
                <input type="hidden" name="version" value={u.version} />
                <label>
                  Reason for deactivation
                  <input name="reason" required minLength={3} maxLength={500} />
                </label>
              </AccountForm>
            )}
            {grantable.length > 0 && (
              <AccountForm action={changeGrant.bind(null, u.id)} label="Update role assignment">
                <label>
                  Platform role
                  <select name="roleId" required defaultValue="">
                    <option value="" disabled>
                      Select a role
                    </option>
                    {grantable.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Action
                  <select name="operation">
                    <option value="grant">Grant role</option>
                    <option value="revoke">Revoke role</option>
                  </select>
                </label>
              </AccountForm>
            )}
          </details>
        ))}
        {page.meta?.nextCursor && <Link href={"/admin/users?" + next}>Next page</Link>}
        {params.cursorId && (
          <Link
            href={
              query.has("status") ? "/admin/users?status=" + query.get("status") : "/admin/users"
            }
          >
            First page
          </Link>
        )}
      </section>
    </article>
  );
}
