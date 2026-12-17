import { rbacOpenApiPaths, rbacOpenApiSchemas } from "@nazarudin94/framerbac-backend";

export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "frameRbac API",
    version: "1.0.0",
    description:
      "Unified authentication and permission-based access control for the school application.",
  },
  servers: [{ url: "/api", description: "Current API server" }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
    },
    schemas: {
      ...rbacOpenApiSchemas,
    },
  },
  paths: {
    ...rbacOpenApiPaths,
    "/savings/rbac-check": {
      get: {
        tags: ["Savings"],
        summary: "Check access to a savings-module route",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Permission granted" },
          "401": { description: "Missing or invalid token" },
          "403": { description: "Missing savings:account:read permission" },
        },
      },
    },
  },
} as const;
