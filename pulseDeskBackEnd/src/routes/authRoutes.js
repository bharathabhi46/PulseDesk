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
router.post("/change-password", protect, changePassword);

// Team & User Management
router.get("/users", protect, authorize("superadmin", "admin", "manager", "agent"), listUsers);
router.post("/users", protect, authorize("superadmin", "admin"), createStaff);
router.patch("/users/:id", protect, authorize("superadmin", "admin"), updateUser);

export default router;
