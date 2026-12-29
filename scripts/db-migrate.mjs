import { readFile } from "node:fs/promises";
import pg from "pg";

// Prefer the direct connection for schema changes; Neon's Vercel integration sets both
const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set. Run `vercel env pull .env.local` first.");
  process.exit(1);
}

const client = new pg.Client({ connectionString });
await client.connect();
try {
  await client.query(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
  console.log("Database schema is up to date.");
} finally {
  await client.end();
}
