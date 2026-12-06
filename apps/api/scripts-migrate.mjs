import pg from "pg";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

dotenv.config({ path: "../../.env" });

const here = path.dirname(fileURLToPath(import.meta.url));

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  host: process.env.DATABASE_URL
    ? undefined
    : process.env.DB_HOST || "localhost",
  port: process.env.DATABASE_URL
    ? undefined
    : Number(process.env.DB_PORT || 5433),
  database: process.env.DATABASE_URL ? undefined : process.env.POSTGRES_DB,
  user: process.env.DATABASE_URL ? undefined : process.env.POSTGRES_USER,
  password: process.env.DATABASE_URL
    ? undefined
    : process.env.POSTGRES_PASSWORD,
  ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : undefined,
});

const migrations = [
  "001_initial_schema.sql",
  "002_platform.sql",
  "003_auth_security.sql",
  "004_beneficiary_unique.sql",
];

try {
  await client.connect();

  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  for (const name of migrations) {
    const done = await client.query(
      "SELECT 1 FROM schema_migrations WHERE name = $1",
      [name],
    );

    if (done.rowCount) {
      console.log(`skip ${name}`);
      continue;
    }

    const filePath = path.resolve(here, "../../db/migrations", name);

    const sql = fs.readFileSync(filePath, "utf8");

    await client.query("BEGIN");

    try {
      await client.query(sql);

      await client.query("INSERT INTO schema_migrations(name) VALUES($1)", [
        name,
      ]);

      await client.query("COMMIT");

      console.log(`applied ${name}`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }
} catch (error) {
  console.error("Migration failed:", error);
  process.exitCode = 1;
} finally {
  await client.end();
}
