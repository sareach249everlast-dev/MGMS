import { AccountForm } from "@/components/account/account-form";
import { ProfileFields } from "@/components/account/fields";
import { revokeSession, savePreferences, saveProfile } from "@/lib/account/actions";
import { readAccountData, type Profile } from "@/lib/account/gateway";
import { requireServerSession } from "@/lib/auth/bff-session";
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { accessToken } = await requireServerSession("/settings");
  const [profile, active] = await Promise.all([
    readAccountData<Profile>(accessToken, "me"),
    readAccountData<{ sessions: { id: string; createdAt: string; expiresAt: string }[] }>(
      accessToken,
      "auth/sessions",
    ),
  ]);
  const user = profile.data,
    prefs = user.preferences;
  return (
    <article className="account-page">
      <div>
        <p className="text-xs font-medium text-[var(--text-muted)]">
          <span className="text-[var(--wgms-primary)]">Dashboard</span> / Settings
        </p>
        <h1>Account settings</h1>
      </div>
      <section>
        <h2>Profile</h2>
        <p>{user.emailNormalized}</p>
        <AccountForm key={user.version} action={saveProfile.bind(null, null)} label="Save profile">
          <ProfileFields user={user} />
        </AccountForm>
      </section>
      <section>
        <h2>Preferences</h2>
        {prefs ? (
          <AccountForm key={prefs.version} action={savePreferences} label="Save preferences">
            <input type="hidden" name="version" value={prefs.version} />
            <label>
              Preferred language
              <select name="locale" defaultValue={prefs.locale}>
                <option value="en">English</option>
                <option value="km">Khmer</option>
              </select>
            </label>
            <label>
              Theme
              <select name="theme" defaultValue={prefs.theme}>
                <option value="system">Use device theme</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </label>
            <label>
              Time zone
              <input
                required
                name="timezone"
                maxLength={64}
                defaultValue={prefs.timezone}
                placeholder="Asia/Phnom_Penh"
              />
            </label>
          </AccountForm>
        ) : (
          <p>Preferences are unavailable for this profile.</p>
        )}
      </section>
      <section>
        <h2>Active sessions</h2>
        {active.data.sessions.length === 0 && <p>No active sessions.</p>}
        {active.data.sessions.map((s) => (
          <div key={s.id} className="account-row">
            <p>
              Started <time dateTime={s.createdAt}>{new Date(s.createdAt).toUTCString()}</time>
            </p>
            <AccountForm action={revokeSession.bind(null, s.id)} label="End session" />
          </div>
        ))}
      </section>
    </article>
  );
}
