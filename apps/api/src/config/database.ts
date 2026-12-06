
import dotenv from "dotenv";
import { Pool } from "pg";

dotenv.config({ path: "../../.env" });

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  host: process.env.DATABASE_URL ? undefined : (process.env.DB_HOST || "localhost"),
  port: process.env.DATABASE_URL ? undefined : Number(process.env.DB_PORT || 5433),
  database: process.env.DATABASE_URL ? undefined : process.env.POSTGRES_DB,
  user: process.env.DATABASE_URL ? undefined : process.env.POSTGRES_USER,
  password: process.env.DATABASE_URL ? undefined : process.env.POSTGRES_PASSWORD,
  ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : undefined,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
});

pool.on("error", (error) => {
  console.error("Unexpected PostgreSQL pool error:", error);
});
