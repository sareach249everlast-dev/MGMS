import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const services =
  "auth user event guest invitation gift collection reporting notification file audit".split(" ");

function docker(args, input) {
  const result = spawnSync("docker", args, { input, encoding: "utf8" });
  if (result.error) throw result.error;
  // PostgreSQL diagnostics can include the input statement and passwords.
  if (result.status !== 0) throw new Error(`Docker command failed: ${args.join(" ")}`);
  return result.stdout.trim();
}

const endpoint =
  process.env.DOCKER_HOST ||
  docker(["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"]);
if (!/^(unix|npipe):/.test(endpoint)) throw new Error("Select a local Docker engine");
const binding = docker(["compose", "port", "postgres", "5432"]);
const port = /^127\.0\.0\.1:(\d+)$/.exec(binding)?.[1];
if (!port) throw new Error("Start the local PostgreSQL Compose service on loopback first");

function passwordFor(service, role, file) {
  const key = service.toUpperCase() + "_DATABASE_URL";
  const prefix = `${key}=postgresql://${service}_${role}:`;
  const suffix = `@127.0.0.1:${port}/wgms_${service}_db?connection_limit=${role === "app" ? 5 : 1}`;
  const password = randomBytes(32).toString("hex");
  try {
    writeFileSync(file, prefix + password + suffix + "\n", { flag: "wx", mode: 0o600 });
    return password;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  const line = readFileSync(file, "utf8").trim();
  const existing = line.slice(prefix.length, -suffix.length);
  if (line !== prefix + existing + suffix || !/^[0-9a-f]{64}$/.test(existing)) {
    throw new Error(`Check existing local credentials and port in ${file}`);
  }
  return existing;
}

function sql(input) {
  docker(
    [
      "compose",
      "exec",
      "-T",
      "postgres",
      "psql",
      "-X",
      "-q",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "postgres",
      "-d",
      "postgres",
    ],
    input,
  );
}

sql("REVOKE CONNECT, TEMPORARY ON DATABASE postgres, template1 FROM PUBLIC;");

for (const service of services) {
  const database = `wgms_${service}_db`;
  const owner = `${service}_migrator`;
  const runtime = `${service}_app`;
  const directory = `apps/${service}-service`;
  const roles = [
    [owner, passwordFor(service, "migrator", directory + "/.env.migrate.local")],
    [runtime, passwordFor(service, "app", directory + "/.env.runtime.local")],
  ];
  // Session lock also covers CREATE DATABASE, which must run outside a transaction.
  const statements = ["SELECT pg_advisory_lock(183704, 1);"];
  for (const [role, password] of roles) {
    statements.push(`SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD %L', '${role}', '${password}')
      WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${role}') \\gexec`);
  }
  statements.push(`SELECT 'CREATE DATABASE ${database} OWNER ${owner} ALLOW_CONNECTIONS false'
    WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '${database}') \\gexec
    REVOKE ALL ON DATABASE ${database} FROM PUBLIC;
    GRANT CONNECT ON DATABASE ${database} TO ${runtime};
    ALTER DATABASE ${database} ALLOW_CONNECTIONS true;`);
  // Authenticate over the bridge even on retries, so a stale credential file
  // cannot silently claim an already-initialized volume.
  for (const [role, password] of roles) {
    statements.push(`\\setenv PGPASSWORD ${password}\n\\connect ${database} ${role} postgres 5432`);
  }
  sql(statements.join("\n"));
  console.log(`Provisioned ${database}`);
}
