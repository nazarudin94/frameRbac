import type { ErrorRequestHandler } from "express";

export interface RbacErrorHandlerOptions {
  includeErrorDetail?: boolean;
}

export function createRbacErrorHandler(
  options: RbacErrorHandlerOptions = {},
): ErrorRequestHandler {
  const includeErrorDetail = options.includeErrorDetail ?? false;

  return (error, _req, res, _next) => {
    if (
      error instanceof SyntaxError &&
      "status" in error &&
      error.status === 400 &&
      "body" in error
    ) {
      res.status(400).json({ message: "Invalid JSON payload" });
      return;
    }

    const databaseCode =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      typeof error.code === "string"
        ? error.code
        : undefined;

    if (databaseCode === "23505") {
      res
        .status(409)
        .json({ message: "A record with the same unique value already exists" });
      return;
    }
    if (databaseCode === "23503") {
      res
        .status(409)
        .json({ message: "The operation conflicts with related records" });
      return;
    }
    if (
      ["23502", "23514", "22P02", "22001", "22003"].includes(databaseCode ?? "")
    ) {
      res
        .status(400)
        .json({ message: "The submitted data violates a database constraint" });
      return;
    }

    console.error("Unhandled API error:", error);
    res.status(500).json({
      message: "Internal server error",
      ...(includeErrorDetail && {
        detail: error instanceof Error ? error.message : String(error),
      }),
    });
  };
}
