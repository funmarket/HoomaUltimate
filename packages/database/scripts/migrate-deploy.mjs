import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";

export const WHISTLE_CUTOVER_MIGRATION = "20261209000001_whistle_local_quota";

/** Release acknowledgement only: never a quota rule or proof that old processes have drained. */
export function requireWhistleCutoverAcknowledgement(pending, databaseUrl, env) {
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
  if (isolatedGithubTest || env.HOOMA_WHISTLE_CUTOVER_ACK === WHISTLE_CUTOVER_MIGRATION) return;
  throw new Error(
    `Whistle migration requires a coordinated cutover. No migrations started. ` +
      `After authorized writer/Worker draining, set HOOMA_WHISTLE_CUTOVER_ACK=${WHISTLE_CUTOVER_MIGRATION} ` +
      `for the migration-owning API services. Acknowledgement does not verify draining.`,
  );
}

export async function whistleMigrationPending(database) {
  const tables = await database.$queryRaw`SELECT to_regclass('"_prisma_migrations"')::text AS name`;
  if (!tables[0]?.name) return true;
  const applied = await database.$queryRaw`
    SELECT 1 FROM "_prisma_migrations"
    WHERE "migration_name" = ${WHISTLE_CUTOVER_MIGRATION}
      AND "finished_at" IS NOT NULL AND "rolled_back_at" IS NULL LIMIT 1
  `;
  return applied.length === 0;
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
  let pending;
  try {
    pending = await whistleMigrationPending(database);
  } catch {
    console.error("Cannot verify migration history; no migrations started.");
    return 1;
  } finally {
    await database.$disconnect();
  }
  try {
    requireWhistleCutoverAcknowledgement(pending, process.env.DATABASE_URL, process.env);
  } catch (error) {
    console.error(error.message);
    return 1;
  }
  console.log(
    pending
      ? "Whistle migration entry permitted; operator owns writer/Worker draining and release verification."
      : "Whistle transition already recorded; normal migration deploy permitted.",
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
