export const rbacOpenApiSchemas = {
      AccessResponse: {
        type: "object",
        required: ["token", "user", "roles", "permissions", "menus"],
        properties: {
          token: { type: "string" },
          user: {
            type: "object",
            properties: {
              id: { type: "integer" },
              username: { type: "string" },
              email: { type: "string" },
              full_name: { type: "string" },
              is_active: { type: "boolean" },
            },
          },
          roles: { type: "array", items: { type: "object" } },
          permissions: { type: "array", items: { type: "string" } },
          menus: {
            type: "array",
            items: { $ref: "#/components/schemas/Menu" },
          },
        },
      },
      Menu: {
        type: "object",
        properties: {
          code: { type: "string" },
          label: { type: "string" },
          path: { type: "string", nullable: true },
          permission_code: { type: "string", nullable: true },
          children: {
            type: "array",
            items: { $ref: "#/components/schemas/Menu" },
          },
        },
      },
      UserInput: {
        type: "object",
        required: ["username", "email", "full_name", "password"],
        properties: {
          username: { type: "string" },
          email: { type: "string", format: "email" },
          full_name: { type: "string" },
          password: { type: "string", format: "password", minLength: 12 },
          is_active: { type: "boolean" },
        },
      },
      UserPatch: {
        type: "object",
        properties: {
          username: { type: "string" },
          email: { type: "string", format: "email" },
          full_name: { type: "string" },
          password: { type: "string", format: "password", minLength: 12 },
          is_active: { type: "boolean" },
        },
      },
      RoleInput: {
        type: "object",
        required: ["code", "name"],
        properties: {
          code: { type: "string" },
          name: { type: "string" },
          is_system: { type: "boolean" },
        },
      },
      RolePatch: {
        type: "object",
        properties: {
          code: { type: "string" },
          name: { type: "string" },
          is_system: { type: "boolean" },
        },
      },
      PermissionInput: {
        type: "object",
        required: ["module_id", "code"],
        properties: {
          module_id: { type: "integer" },
          code: { type: "string", example: "savings:account:read" },
          description: { type: "string", nullable: true },
        },
      },
      PermissionPatch: {
        type: "object",
        properties: {
          module_id: { type: "integer" },
          code: { type: "string" },
          description: { type: "string", nullable: true },
        },
      },
      MenuInput: {
        type: "object",
        required: ["module_id", "code", "label"],
        properties: {
          module_id: { type: "integer" },
          parent_id: { type: "integer", nullable: true },
          code: { type: "string" },
          label: { type: "string" },
          path: { type: "string", nullable: true },
          icon: { type: "string", nullable: true },
          permission_code: { type: "string", nullable: true },
          sort_order: { type: "integer" },
          is_active: { type: "boolean" },
        },
      },
      MenuPatch: {
        type: "object",
        properties: {
          module_id: { type: "integer" },
          parent_id: { type: "integer", nullable: true },
          code: { type: "string" },
          label: { type: "string" },
          path: { type: "string", nullable: true },
          icon: { type: "string", nullable: true },
          permission_code: { type: "string", nullable: true },
          sort_order: { type: "integer" },
          is_active: { type: "boolean" },
        },
      },
    } as const;

export const rbacOpenApiPaths = {
    "/auth/login": {
      post: {
        tags: ["Authentication"],
        summary: "Login and return the user's RBAC access tree",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["username", "password"],
                properties: {
                  username: { type: "string", example: "bendahara" },
                  password: { type: "string", format: "password" },
                },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Authenticated user with roles, permissions, and menus",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AccessResponse" },
              },
            },
          },
          "400": { description: "Invalid request body" },
          "401": { description: "Invalid credentials" },
          "429": { description: "Too many failed login attempts" },
        },
      },
    },
    "/auth/me/access": {
      get: {
        tags: ["Authentication"],
        summary: "Return the current user's up-to-date RBAC access tree",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": {
            description: "Current user with roles, permissions, and menus",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AccessResponse" },
              },
            },
          },
          "401": { description: "Missing or invalid token" },
        },
      },
    },
    "/rbac/users": {
      get: {
        tags: ["RBAC - Users"],
        summary: "List users (core:user:read)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "User list" }, "401": { description: "Unauthenticated" }, "403": { description: "Forbidden" } },
      },
      post: {
        tags: ["RBAC - Users"],
        summary: "Create a user (core:user:manage)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/UserInput" } } },
        },
        responses: { "201": { description: "Created; password hash is never returned" }, "400": { description: "Invalid input" }, "409": { description: "Username or email already exists" } },
      },
    },
    "/rbac/modules": {
      get: {
        tags: ["RBAC - Modules"],
        summary: "List registered modules (core:module:read, core:role:read, or core:menu:read)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Module list" }, "403": { description: "Requires core:module:read, core:role:read, or core:menu:read" } },
      },
      post: {
        tags: ["RBAC - Modules"],
        summary: "Create a module (core:module:manage)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["code", "name"],
                properties: {
                  code: { type: "string", pattern: "^[a-z0-9_]+$" },
                  name: { type: "string" },
                  icon: { type: "string", nullable: true },
                  sort_order: { type: "integer", minimum: 0 },
                  is_active: { type: "boolean" },
                },
              },
            },
          },
        },
        responses: { "201": { description: "Created module" }, "400": { description: "Invalid input" }, "409": { description: "Module code already exists" } },
      },
    },
    "/rbac/modules/{id}": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
      get: {
        tags: ["RBAC - Modules"],
        summary: "Get a module (core:module:read)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Module" }, "404": { description: "Not found" } },
      },
      patch: {
        tags: ["RBAC - Modules"],
        summary: "Update a module (core:module:manage)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  code: { type: "string", readOnly: true },
                  name: { type: "string" },
                  icon: { type: "string", nullable: true },
                  sort_order: { type: "integer", minimum: 0 },
                  is_active: { type: "boolean" },
                },
              },
            },
          },
        },
        responses: { "200": { description: "Updated module" }, "400": { description: "Invalid input" }, "404": { description: "Not found" }, "409": { description: "Module code is immutable or the core module cannot be deactivated" } },
      },
      delete: {
        tags: ["RBAC - Modules"],
        summary: "Delete a module and its menus and permissions (core:module:manage)",
        security: [{ bearerAuth: [] }],
        responses: { "204": { description: "Deleted" }, "404": { description: "Not found" }, "409": { description: "The core module cannot be deleted" } },
      },
    },
    "/rbac/users/{id}": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
      get: {
        tags: ["RBAC - Users"],
        summary: "Get a user",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "User" }, "404": { description: "Not found" } },
      },
      patch: {
        tags: ["RBAC - Users"],
        summary: "Update a user",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/UserPatch" } } },
        },
        responses: { "200": { description: "Updated user" }, "400": { description: "Invalid input" }, "404": { description: "Not found" } },
      },
      delete: {
        tags: ["RBAC - Users"],
        summary: "Delete a user and cascading assignments",
        security: [{ bearerAuth: [] }],
        responses: { "204": { description: "Deleted" }, "404": { description: "Not found" } },
      },
    },
    "/rbac/roles": {
      get: {
        tags: ["RBAC - Roles"],
        summary: "List roles (core:role:read or core:user:manage)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Role list" }, "403": { description: "Forbidden" } },
      },
      post: {
        tags: ["RBAC - Roles"],
        summary: "Create a role (core:role:manage)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/RoleInput" } } },
        },
        responses: { "201": { description: "Created role" }, "400": { description: "Invalid input" }, "409": { description: "Role code already exists" } },
      },
    },
    "/rbac/roles/{id}": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
      get: {
        tags: ["RBAC - Roles"],
        summary: "Get a role",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Role" }, "404": { description: "Not found" } },
      },
      patch: {
        tags: ["RBAC - Roles"],
        summary: "Update a role",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/RolePatch" } } },
        },
        responses: { "200": { description: "Updated role" }, "400": { description: "Invalid input" }, "404": { description: "Not found" } },
      },
      delete: {
        tags: ["RBAC - Roles"],
        summary: "Delete a role and cascading assignments",
        security: [{ bearerAuth: [] }],
        responses: { "204": { description: "Deleted" }, "404": { description: "Not found" } },
      },
    },
    "/rbac/permissions": {
      get: {
        tags: ["RBAC - Permissions"],
        summary: "List permissions (core:role:read or core:menu:read)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Permission list" }, "403": { description: "Forbidden" } },
      },
      post: {
        tags: ["RBAC - Permissions"],
        summary: "Create a permission (core:role:manage)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/PermissionInput" } } },
        },
        responses: { "201": { description: "Created permission" }, "400": { description: "Invalid module or permission code" }, "409": { description: "Permission code already exists" } },
      },
    },
    "/rbac/permissions/{id}": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
      get: {
        tags: ["RBAC - Permissions"],
        summary: "Get a permission",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Permission" }, "404": { description: "Not found" } },
      },
      patch: {
        tags: ["RBAC - Permissions"],
        summary: "Update a permission",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/PermissionPatch" } } },
        },
        responses: { "200": { description: "Updated permission" }, "400": { description: "Invalid input" }, "404": { description: "Not found" } },
      },
      delete: {
        tags: ["RBAC - Permissions"],
        summary: "Delete a permission and cascading role assignments",
        security: [{ bearerAuth: [] }],
        responses: { "204": { description: "Deleted" }, "404": { description: "Not found" } },
      },
    },
    "/rbac/menus": {
      get: {
        tags: ["RBAC - Menus"],
        summary: "List menu records (core:menu:read)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Flat menu records with module details" }, "403": { description: "Forbidden" } },
      },
      post: {
        tags: ["RBAC - Menus"],
        summary: "Create a menu (core:menu:manage)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/MenuInput" } } },
        },
        responses: { "201": { description: "Created menu" }, "400": { description: "Invalid references or input" }, "409": { description: "Menu code already exists" } },
      },
    },
    "/rbac/menus/{id}": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
      get: {
        tags: ["RBAC - Menus"],
        summary: "Get a menu",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Menu record" }, "404": { description: "Not found" } },
      },
      patch: {
        tags: ["RBAC - Menus"],
        summary: "Update a menu",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/MenuPatch" } } },
        },
        responses: { "200": { description: "Updated menu" }, "400": { description: "Invalid references or menu cycle" }, "404": { description: "Not found" } },
      },
      delete: {
        tags: ["RBAC - Menus"],
        summary: "Delete a menu and cascading children",
        security: [{ bearerAuth: [] }],
        responses: { "204": { description: "Deleted" }, "404": { description: "Not found" } },
      },
    },
    "/rbac/users/{userId}/roles": {
      parameters: [{ name: "userId", in: "path", required: true, schema: { type: "integer" } }],
      get: {
        tags: ["RBAC - Assignments"],
        summary: "List roles assigned to a user",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Assigned roles" }, "403": { description: "Forbidden" } },
      },
      put: {
        tags: ["RBAC - Assignments"],
        summary: "Replace a user's role assignments",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["role_ids"],
                properties: { role_ids: { type: "array", items: { type: "integer" } } },
              },
            },
          },
        },
        responses: { "200": { description: "Assignments replaced" }, "400": { description: "Unknown or invalid role IDs" }, "404": { description: "User not found" } },
      },
    },
    "/rbac/roles/{roleId}/permissions": {
      parameters: [{ name: "roleId", in: "path", required: true, schema: { type: "integer" } }],
      get: {
        tags: ["RBAC - Assignments"],
        summary: "List permissions assigned to a role",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Assigned permissions" }, "404": { description: "Role not found" } },
      },
      put: {
        tags: ["RBAC - Assignments"],
        summary: "Replace a role's permission assignments",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["permission_ids"],
                properties: { permission_ids: { type: "array", items: { type: "integer" } } },
              },
            },
          },
        },
        responses: { "200": { description: "Assignments replaced" }, "400": { description: "Unknown or invalid permission IDs" }, "404": { description: "Role not found" } },
      },
    },
    "/rbac/users/{userId}/access": {
      parameters: [{ name: "userId", in: "path", required: true, schema: { type: "integer" } }],
      get: {
        tags: ["RBAC - Assignments"],
        summary: "Inspect a user's roles, effective permissions, overrides, and menu access matrix (core:user:read)",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "User access matrix" },
          "403": { description: "Forbidden" },
          "404": { description: "User not found" },
        },
      },
    },
    "/rbac/users/{userId}/permissions": {
      parameters: [{ name: "userId", in: "path", required: true, schema: { type: "integer" } }],
      put: {
        tags: ["RBAC - Assignments"],
        summary: "Replace a user's direct allow/deny permission overrides (core:user:manage)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["overrides"],
                properties: {
                  overrides: {
                    type: "array",
                    items: {
                      type: "object",
                      required: ["permission_id", "effect"],
                      properties: {
                        permission_id: { type: "integer" },
                        effect: { type: "string", enum: ["allow", "deny"] },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "User permission overrides updated" },
          "400": { description: "Invalid overrides payload" },
          "403": { description: "Forbidden" },
          "404": { description: "User not found" },
        },
      },
    },
    "/rbac/users/{userId}/scopes": {
      parameters: [{ name: "userId", in: "path", required: true, schema: { type: "integer" } }],
      get: {
        tags: ["RBAC - User scopes"],
        summary: "List scopes assigned to a user",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "User scopes" }, "404": { description: "User not found" } },
      },
      post: {
        tags: ["RBAC - User scopes"],
        summary: "Add a user scope",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["scope_type", "scope_id"],
                properties: { scope_type: { type: "string" }, scope_id: { type: "string" } },
              },
            },
          },
        },
        responses: { "201": { description: "Scope created" }, "409": { description: "Scope already exists" } },
      },
    },
    "/rbac/users/{userId}/scopes/{scopeId}": {
      parameters: [
        { name: "userId", in: "path", required: true, schema: { type: "integer" } },
        { name: "scopeId", in: "path", required: true, schema: { type: "integer" } },
      ],
      delete: {
        tags: ["RBAC - User scopes"],
        summary: "Delete a user scope",
        security: [{ bearerAuth: [] }],
        responses: { "204": { description: "Deleted" }, "404": { description: "Scope not found" } },
      },
      patch: {
        tags: ["RBAC - User scopes"],
        summary: "Update a user scope",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: { scope_type: { type: "string" }, scope_id: { type: "string" } },
              },
            },
          },
        },
        responses: { "200": { description: "Updated scope" }, "404": { description: "Scope not found" } },
      },
    },
} as const;
