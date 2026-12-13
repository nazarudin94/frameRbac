import express, { type ErrorRequestHandler } from "express";
import { env } from "./config/env";
import { authRouter } from "./modules/auth/auth.routes";
import { rbacRouter } from "./modules/rbac/rbac.routes";
import { savingsRouter } from "./modules/savings/savings.routes";
import { openApiSpec } from "./swagger";

export const app = express();

app.use((req, res, next) => {
  const origin = req.header("origin");
  if (origin === env.corsOrigin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type");
  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }
  next();
});
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});
app.get("/api-docs", (_req, res) => {
  res.type("html").send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>frameRbac API - Swagger UI</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css">
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.onload = () => SwaggerUIBundle({
        url: "/api-docs.json",
        dom_id: "#swagger-ui"
      });
    </script>
  </body>
</html>`);
});
app.get("/api-docs.json", (_req, res) => {
  res.json(openApiSpec);
});
app.use("/api/auth", authRouter);
app.use("/api/rbac", rbacRouter);
app.use("/api/savings", savingsRouter);

const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const databaseCode =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code
      : undefined;
  if (databaseCode === "23505") {
    res.status(409).json({ message: "A record with the same unique value already exists" });
    return;
  }
  if (databaseCode === "23503") {
    res.status(409).json({ message: "The operation conflicts with related records" });
    return;
  }
  if (["23502", "23514", "22P02", "22001", "22003"].includes(databaseCode ?? "")) {
    res.status(400).json({ message: "The submitted data violates a database constraint" });
    return;
  }
  console.error("Unhandled API error:", error);
  res.status(500).json({
    message: "Internal server error",
    ...(env.nodeEnv === "development" && {
      detail: error instanceof Error ? error.message : String(error),
    }),
  });
};

app.use(errorHandler);
