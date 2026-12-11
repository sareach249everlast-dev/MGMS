import type { Profile, DirectoryRole } from "@/lib/account/gateway";
export function ProfileFields({ user }: { user?: Profile }) {
  return (
    <>
      {user ? (
        <input type="hidden" name="version" value={user.version} />
      ) : (
        <label>
          Email address
          <input type="email" name="email" autoComplete="email" required maxLength={320} />
        </label>
      )}
      {!user && (
        <label>
          Initial status
          <select name="status" defaultValue="INVITED">
            <option value="INVITED">Invited</option>
            <option value="ACTIVE">Active</option>
          </select>
        </label>
      )}
      <label>
        Display name
        <input
          name="displayName"
          required
          minLength={2}
          maxLength={120}
          defaultValue={user?.displayName}
        />
      </label>
      <label>
        Phone (optional)
        <input type="tel" name="phone" maxLength={24} defaultValue={user?.phone ?? ""} />
      </label>
    </>
  );
}
export function RoleFields({ role }: { role?: DirectoryRole }) {
  return (
    <>
      {role ? (
        <input type="hidden" name="version" value={role.version} />
      ) : (
        <label>
          Scope
          <select name="scope">
            <option value="PLATFORM">Platform</option>
            <option value="EVENT">Wedding event</option>
          </select>
        </label>
      )}
      <label>
        Role name
        <input
          name="name"
          required
          pattern="[A-Z0-9_]{2,64}"
          title="Use 2 to 64 uppercase letters, digits or underscores"
          defaultValue={role?.name}
        />
      </label>
      <label>
        Description
        <input
          name="description"
          required
          minLength={3}
          maxLength={240}
          defaultValue={role?.description}
        />
      </label>
    </>
  );
}
