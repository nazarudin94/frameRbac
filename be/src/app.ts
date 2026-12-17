import express from "express";
import { createRbacErrorHandler } from "@nazarudin94/framerbac-backend";
import { env } from "./config/env";
import { authRouter, rbacRouter } from "./rbac";
import { savingsRouter } from "./modules/savings/savings.routes";
import { openApiSpec } from "./swagger";

export const app = express();
app.disable("x-powered-by");

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Vary", "Origin");

  const origin = req.header("origin");
  if (origin && env.corsOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type");
  }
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
if (env.nodeEnv !== "production") {
  app.get("/api-docs", (_req, res) => {
    res.type("html").send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>frameRbac API - Swagger UI</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui.css">
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui-bundle.js"></script>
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
}
app.use("/api/auth", authRouter);
app.use("/api/rbac", rbacRouter);
app.use("/api/savings", savingsRouter);

app.use(
  createRbacErrorHandler({
    includeErrorDetail: env.nodeEnv === "development",
  }),
);
