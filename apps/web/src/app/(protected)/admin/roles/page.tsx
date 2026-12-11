import { AlertBanner } from "@wgms/ui";
import { AccountForm } from "@/components/account/account-form";
import { RoleFields } from "@/components/account/fields";
import { saveRole, setPermissions } from "@/lib/account/actions";
import {
  readAccountData,
  type DirectoryRole,
  type DirectoryPermission,
} from "@/lib/account/gateway";
import { requireServerSession } from "@/lib/auth/bff-session";
export const dynamic = "force-dynamic";
export default async function AdminRolesPage() {
  const { accessToken, platformPermissions } = await requireServerSession("/admin/roles");
  if (!platformPermissions.includes("roles.read"))
    return (
      <AlertBanner tone="error" title="Access denied">
        Role catalogue permission is required.
      </AlertBanner>
    );
  const [roles, permissions] = await Promise.all([
    readAccountData<DirectoryRole[]>(accessToken, "roles"),
    readAccountData<DirectoryPermission[]>(accessToken, "permissions"),
  ]);
  const manage = platformPermissions.includes("roles.manage");
  return (
    <article className="account-page">
      <div>
        <p className="text-xs font-medium text-[var(--text-muted)]">
          <span className="text-[var(--wgms-primary)]">Dashboard</span> / Administration / Roles
          &amp; Permissions
        </p>
        <h1>Roles and permissions</h1>
      </div>
      {manage && (
        <section>
          <details>
            <summary>Create role</summary>
            <AccountForm action={saveRole.bind(null, null)} label="Create role">
              <RoleFields />
            </AccountForm>
          </details>
        </section>
      )}
      <section>
        <h2>Role catalogue</h2>
        {roles.data.length === 0 && <p>No roles available.</p>}
        {roles.data.map((role) => {
          const canEdit =
            manage &&
            !role.isSystem &&
            (role.scope === "EVENT" ||
              role.permissionCodes.every((p) => platformPermissions.includes(p)));
          const available = permissions.data.filter(
            (p) =>
              p.scope === role.scope &&
              (role.scope === "EVENT" || platformPermissions.includes(p.code)),
          );
          return (
            <details className="account-row" key={role.id}>
              <summary>
                {role.name} · {role.scope}
              </summary>
              <p>{role.description}</p>
              {canEdit ? (
                <div key={role.version}>
                  <AccountForm action={saveRole.bind(null, role.id)} label="Save role">
                    <RoleFields role={role} />
                  </AccountForm>
                  <AccountForm action={setPermissions.bind(null, role.id)} label="Save permissions">
                    <input type="hidden" name="version" value={role.version} />
                    <fieldset>
                      <legend>Granted permissions</legend>
                      {available.map((p) => (
                        <label key={p.code}>
                          <input
                            type="checkbox"
                            name="permission"
                            value={p.code}
                            defaultChecked={role.permissionCodes.includes(p.code)}
                          />
                          {p.code} · {p.description}
                        </label>
                      ))}
                    </fieldset>
                  </AccountForm>
                </div>
              ) : (
                <p>{role.permissionCodes.join(", ") || "No permissions assigned."}</p>
              )}
            </details>
          );
        })}
      </section>
    </article>
  );
}
