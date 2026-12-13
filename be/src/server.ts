import { app } from "./app";
import { env } from "./config/env";
import { pool } from "./config/db";

async function startServer(): Promise<void> {
  await pool.query("SELECT 1");
  app.listen(env.port, () => {
    console.log(`frameRbac API listening on http://localhost:${env.port}`);
    console.log(`Swagger UI available at http://localhost:${env.port}/api-docs`);
  });
}

startServer().catch(async (error: unknown) => {
  console.error("Failed to start API server:", error);
  await pool.end();
  process.exitCode = 1;
});
