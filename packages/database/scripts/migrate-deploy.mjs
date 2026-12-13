import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";

export const WHISTLE_CUTOVER_MIGRATION = "20261209000001_whistle_local_quota";
export const RIDE_M4_CUTOVER_MIGRATION = "20261213010000_ride_agreed_dropoff";

/** Release acknowledgement only: never a proof that older processes have drained. */
export function requireCutoverAcknowledgement(
  pending,
  databaseUrl,
  env,
  migration,
  acknowledgement,
) {
  if (!pending) return;
  let loopback = false;
  try {
    const url = new URL(databaseUrl);
    loopback =
      ["postgres:", "postgresql:"].includes(url.protocol) &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch {
    /* An invalid target never qualifies for the isolated-CI exception. */
  }
  const railway = [
    "RAILWAY_PROJECT_ID",
    "RAILWAY_SERVICE_ID",
    "RAILWAY_ENVIRONMENT_ID",
    "RAILWAY_DEPLOYMENT_ID",
  ].some((key) => Boolean(env[key]));
  const isolatedGithubTest =
    env.NODE_ENV === "test" &&
    env.CI === "true" &&
    env.GITHUB_ACTIONS === "true" &&
    loopback &&
    !railway;
  if (isolatedGithubTest || env[acknowledgement] === migration) return;
  throw new Error(
    `${migration} requires a coordinated cutover acknowledgement. No migrations started. ` +
      `After the release operator coordinates the required service transition, set ${acknowledgement}=${migration} ` +
      `for the migration-owning services. This acknowledgement records authorization only; it does not check or prove that older writers have drained.`,
  );
}

export function requireWhistleCutoverAcknowledgement(pending, databaseUrl, env) {
  requireCutoverAcknowledgement(
    pending,
    databaseUrl,
    env,
    WHISTLE_CUTOVER_MIGRATION,
    "HOOMA_WHISTLE_CUTOVER_ACK",
  );
}

export function requireRideM4CutoverAcknowledgement(pending, databaseUrl, env) {
  requireCutoverAcknowledgement(
    pending,
    databaseUrl,
    env,
    RIDE_M4_CUTOVER_MIGRATION,
    "HOOMA_RIDE_M4_CUTOVER_ACK",
  );
}

export async function coordinatedMigrationPending(database, migration) {
  const tables = await database.$queryRaw`SELECT to_regclass('"_prisma_migrations"')::text AS name`;
  if (!tables[0]?.name) return true;
  const applied = await database.$queryRaw`
    SELECT 1 FROM "_prisma_migrations"
    WHERE "migration_name" = ${migration}
      AND "finished_at" IS NOT NULL AND "rolled_back_at" IS NULL LIMIT 1
  `;
  return applied.length === 0;
}

export function whistleMigrationPending(database) {
  return coordinatedMigrationPending(database, WHISTLE_CUTOVER_MIGRATION);
}

async function main() {
  if (process.argv.slice(2).some((arg) => arg !== "--check")) {
    console.error("Usage: migrate-deploy.mjs [--check]");
    return 2;
  }
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is required; no migrations started.");
    return 1;
  }
  const database = new PrismaClient();
  let whistlePending;
  let rideM4Pending;
  try {
    [whistlePending, rideM4Pending] = await Promise.all([
      coordinatedMigrationPending(database, WHISTLE_CUTOVER_MIGRATION),
      coordinatedMigrationPending(database, RIDE_M4_CUTOVER_MIGRATION),
    ]);
  } catch {
    console.error("Cannot verify migration history; no migrations started.");
    return 1;
  } finally {
    await database.$disconnect();
  }
  try {
    requireWhistleCutoverAcknowledgement(whistlePending, process.env.DATABASE_URL, process.env);
    requireRideM4CutoverAcknowledgement(rideM4Pending, process.env.DATABASE_URL, process.env);
  } catch (error) {
    console.error(error.message);
    return 1;
  }
  console.log(
    whistlePending || rideM4Pending
      ? "Coordinated migration entries permitted; acknowledgements do not verify service draining."
      : "Coordinated migrations already recorded; normal migration deploy permitted.",
  );
  if (process.argv.includes("--check")) return 0;
  const require = createRequire(import.meta.url);
  const child = spawn(
    process.execPath,
    [require.resolve("prisma/build/index.js"), "migrate", "deploy", "--schema", "prisma"],
    {
      cwd: fileURLToPath(new URL("../", import.meta.url)),
      env: process.env,
      stdio: "inherit",
    },
  );
  return new Promise((resolve) => {
    child.once("error", () => {
      console.error("Could not start Prisma migrate deploy.");
      resolve(1);
    });
    child.once("exit", (code) => resolve(code ?? 1));
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exitCode = await main();
}
