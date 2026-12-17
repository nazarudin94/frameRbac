import { Pool } from "pg";
import { env } from "./env";

const poolConfig = env.databaseUrl
  ? {
      connectionString: env.databaseUrl,
      ...(env.database.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
    }
  : (() => {
      const { host, name, user, password, port, ssl } = env.database;
      if (!host || !name || !user || !password) {
        throw new Error(
          "Configure DATABASE_URL or all of DB_HOST, DB_NAME, DB_USER, and DB_PASSWORD",
        );
      }
      return {
        host,
        port,
        database: name,
        user,
        password,
        ssl: ssl ? { rejectUnauthorized: true } : false,
      };
    })();

export const pool = new Pool({
  ...poolConfig,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

pool.on("error", (error) => {
  console.error("Unexpected PostgreSQL pool error:", error);
});
