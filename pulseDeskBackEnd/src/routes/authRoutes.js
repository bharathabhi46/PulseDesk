import rateLimit from "express-rate-limit";
import express from "express";
import {
  changePassword,
  createStaff,
  forgotPassword,
  listUsers,
  login,
  logout,
  me,
  refresh,
  resetPassword,
  signup,
  setupLink,
  testEmail,
  updateUser,
} from "../controllers/authController.js";
import { authorize, protect } from "../middleware/auth.js";

const router = express.Router();

router.post("/signup", signup);
router.post("/logout", protect, logout);
router.post("/login", login);
router.post("/refresh", refresh);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);

router.get("/me", protect, me);
router.post(
  "/test-email",
  protect,
  authorize("superadmin", "admin"),
  rateLimit({ windowMs: 600000, limit: 2 }),
  testEmail,
);
router.post("/change-password", protect, changePassword);

// Team & User Management
router.get("/users", protect, authorize("superadmin", "admin", "manager"), listUsers);
router.post("/users", protect, authorize("superadmin", "admin"), createStaff);
router.post("/users/:id/setup", protect, authorize("superadmin", "admin"), setupLink);
router.patch("/users/:id", protect, authorize("superadmin", "admin"), updateUser);

export default router;
