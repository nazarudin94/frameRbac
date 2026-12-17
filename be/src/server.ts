import { app } from "./app";
import { env } from "./config/env";
import { pool } from "./config/db";

async function startServer(): Promise<void> {
  await pool.query("SELECT 1");
  const server = app.listen(env.port, () => {
    console.log(`frameRbac API listening on http://localhost:${env.port}`);
    if (env.nodeEnv !== "production") {
      console.log(`Swagger UI available at http://localhost:${env.port}/api-docs`);
    }
  });

  let shuttingDown = false;
  const shutdown = (signal: NodeJS.Signals) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(async (closeError) => {
      if (closeError) {
        console.error("Error while closing HTTP server:", closeError);
        process.exitCode = 1;
      }
      try {
        await pool.end();
      } catch (poolError) {
        console.error("Error while closing PostgreSQL pool:", poolError);
        process.exitCode = 1;
      }
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

startServer().catch(async (error: unknown) => {
  console.error("Failed to start API server:", error);
  await pool.end();
  process.exitCode = 1;
});
