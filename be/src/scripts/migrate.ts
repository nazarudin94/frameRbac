import fs from "node:fs";
import path from "node:path";
import { pool } from "../config/db";

const migrationsDir = path.resolve(__dirname, "..", "..", "migrations");

async function runMigrations(): Promise<void> {
  const force = process.argv.includes("--force");

  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }

  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));

  if (migrationFiles.length === 0) {
    console.log("No SQL migration files found.");
    return;
  }

  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const appliedResult = await client.query<{ filename: string }>(
      "SELECT filename FROM schema_migrations",
    );
    const appliedSet = new Set(appliedResult.rows.map((row) => row.filename));

    let appliedCount = 0;
    let skippedCount = 0;

    for (const filename of migrationFiles) {
      if (!force && appliedSet.has(filename)) {
        console.log(`[SKIP]  ${filename} (already applied)`);
        skippedCount += 1;
        continue;
      }

      const filePath = path.join(migrationsDir, filename);
      const sql = fs.readFileSync(filePath, "utf8");
      console.log(`[APPLY] ${filename}`);

      try {
        await client.query(sql);
        await client.query(
          `INSERT INTO schema_migrations (filename)
           VALUES ($1)
           ON CONFLICT (filename) DO UPDATE
             SET applied_at = NOW()`,
          [filename],
        );
        console.log(`[OK]    ${filename}`);
        appliedCount += 1;
      } catch (error) {
        try {
          await client.query("ROLLBACK");
        } catch {
          // Ignore if no transaction is active.
        }
        throw new Error(
          `Migration failed on ${filename}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    console.log(
      `Migrations complete: ${appliedCount} applied, ${skippedCount} skipped.`,
    );
  } finally {
    client.release();
    await pool.end();
  }
}

runMigrations().catch((error: unknown) => {
  console.error("Database migration failed:", error);
  process.exitCode = 1;
});
