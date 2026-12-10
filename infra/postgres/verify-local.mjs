import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseEnv } from "node:util";

const services =
  "auth user event guest invitation gift collection reporting notification file audit".split(" ");
for (const [index, service] of services.entries()) {
  const directory = resolve("apps", service + "-service");
  const {
    default: { PrismaClient },
  } = await import(pathToFileURL(resolve(directory, "generated/prisma/index.js")));
  const database = `wgms_${service}_db`;
  for (const [profile, role] of [
    ["runtime", "app"],
    ["migrate", "migrator"],
  ]) {
    const settings = parseEnv(readFileSync(resolve(directory, `.env.${profile}.local`), "utf8"));
    const url = new URL(settings[service.toUpperCase() + "_DATABASE_URL"]);
    assert.equal(url.hostname, "127.0.0.1");
    assert.equal(url.pathname, "/" + database);
    const client = new PrismaClient({ datasourceUrl: url.href });
    try {
      const [identity] =
        await client.$queryRaw`SELECT current_user::text AS username, current_database()::text AS db`;
      assert.equal(identity.username, service + "_" + role);
      assert.equal(identity.db, database);
      const permitted = await client.$queryRaw`SELECT datname::text AS name FROM pg_database
        WHERE starts_with(datname, 'wgms_') AND has_database_privilege(datname, 'CONNECT')`;
      assert.deepEqual(permitted, [{ name: database }]);
      if (role === "app") {
        const [permissions] = await client.$queryRaw`SELECT
          has_schema_privilege('public', 'USAGE') AS usable,
          has_schema_privilege('public', 'CREATE') AS ddl,
          has_table_privilege('public._prisma_migrations', 'UPDATE') AS ledger_write`;
        assert.deepEqual(permissions, { usable: true, ddl: false, ledger_write: false });
      } else {
        const [migration] =
          await client.$queryRaw`SELECT count(*)::int AS applied FROM _prisma_migrations
          WHERE migration_name = '20261210000000_service_isolation' AND finished_at IS NOT NULL`;
        assert.equal(migration.applied, 1);
      }
    } finally {
      await client.$disconnect();
    }
    url.pathname = "/wgms_" + services[(index + 1) % services.length] + "_db";
    const foreign = new PrismaClient({ datasourceUrl: url.href });
    try {
      await assert.rejects(
        foreign.$connect(),
        (error) =>
          error.errorCode === "P1010" || /permission denied for database/i.test(error.message),
      );
    } finally {
      await foreign.$disconnect();
    }
  }
  console.log(`Passed role and migration checks for ${service}`);
}
