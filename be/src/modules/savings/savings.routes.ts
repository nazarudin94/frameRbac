import { Router } from "express";
import { authenticateToken, requirePermission } from "../../rbac/rbac.middleware";

export const savingsRouter = Router();

savingsRouter.get(
  "/rbac-check",
  authenticateToken,
  requirePermission("savings:account:read"),
  (req, res) => {
    res.json({
      message: "Permission granted",
      user: req.authUser,
      permission: "savings:account:read",
    });
  },
);
