import dotenv from "dotenv";
import type { SignOptions } from "jsonwebtoken";

dotenv.config();

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function parsePort(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`${name} must be a valid TCP port`);
  }
  return value;
}

function parseBoolean(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (!raw) return fallback;
  if (raw.toLowerCase() === "true") return true;
  if (raw.toLowerCase() === "false") return false;
  throw new Error(`${name} must be "true" or "false"`);
}

function parseJwtExpiresIn(): NonNullable<SignOptions["expiresIn"]> {
  const value = process.env.JWT_EXPIRES_IN?.trim() || "1d";
  if (!/^[1-9]\d*(?:ms|s|m|h|d|w|y)$/.test(value)) {
    throw new Error("JWT_EXPIRES_IN must be a positive duration such as 15m or 1d");
  }
  return value as NonNullable<SignOptions["expiresIn"]>;
}

function parseCorsOrigins(): string[] {
  const raw = process.env.CORS_ORIGIN?.trim() || "http://localhost:5173";
  const origins = raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (origins.length === 0) {
    throw new Error("CORS_ORIGIN must include at least one valid origin");
  }
  return origins;
}

const nodeEnv = process.env.NODE_ENV ?? "development";
const jwtSecret = required("JWT_SECRET");
if (jwtSecret.length < 32) {
  if (nodeEnv === "production") {
    throw new Error("JWT_SECRET must be at least 32 characters in production");
  }
  console.warn(
    "Warning: JWT_SECRET is shorter than 32 characters. Use a stronger secret in production.",
  );
}
const corsOrigins = parseCorsOrigins();

export const env = {
  nodeEnv,
  port: parsePort("PORT", 3000),
  jwtSecret,
  jwtExpiresIn: parseJwtExpiresIn(),
  databaseUrl: process.env.DATABASE_URL?.trim() || undefined,
  database: {
    host: process.env.DB_HOST?.trim() || undefined,
    port: parsePort("DB_PORT", 5432),
    name: process.env.DB_NAME?.trim() || undefined,
    user: process.env.DB_USER?.trim() || undefined,
    password: process.env.DB_PASSWORD,
    ssl: parseBoolean("DB_SSL", false),
  },
  corsOrigin: corsOrigins[0]!,
  corsOrigins,
};
