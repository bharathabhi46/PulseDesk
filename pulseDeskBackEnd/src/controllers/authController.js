import crypto from "crypto";
import { env } from "../config/env.js";
import Ticket from "../models/Ticket.js";
import User from "../models/User.js";
import { mailConfigured, sendMail } from "../services/mailService.js";
import { ApiError } from "../utils/apiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { digest, signRefreshToken, signToken, verifyToken } from "../utils/jwt.js";

const authResponse = async (user, statusCode, res) => {
  const token = signToken(user);
  const refreshToken = signRefreshToken(user);

  user.refreshToken = digest(refreshToken);
  await user.save({ validateBeforeSave: false });

  res.status(statusCode).json({
    success: true,
    token,
    refreshToken,
    user: user.toSafeObject(),
  });
};

export const signup = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;

  // Basic validation
  if (![name, email, password].every((value) => typeof value === "string" && value.trim())) {
    throw new ApiError(400, "All fields are required");
  }
  if (
    typeof password !== "string" ||
    !password.trim() ||
    password.length < 8 ||
    Buffer.byteLength(password) > 72
  ) {
    throw new ApiError(400, "Use at least 8 characters and at most 72 bytes");
  }

  const existing = await User.findOne({ email });
  if (existing) throw new ApiError(409, "Email is already registered");

  const user = await User.create({ name, email, password, role: "customer" });
  await authResponse(user, 201, res);
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
    throw new ApiError(400, "Email and password are required");
  }

  const user = await User.findOne({ email: email.trim().toLowerCase() }).select("+password");
  if (!user || !(await user.comparePassword(password))) {
    throw new ApiError(401, "Invalid email or password");
  }

  if (!user.isActive) {
    throw new ApiError(403, "Your account has been deactivated. Please contact support.");
  }

  user.lastSeenAt = new Date();
  await user.save({ validateBeforeSave: false });
  await authResponse(user, 200, res);
});

export const me = asyncHandler(async (req, res) => {
  res.json({ success: true, user: req.user.toSafeObject() });
});

export const listUsers = asyncHandler(async (req, res) => {
  const manager = req.user.role === "manager";
  const users = await User.find(manager ? { role: "agent", isActive: true } : {})
    .select(manager ? "name role isActive department" : "")
    .sort({ createdAt: -1 });
  res.json({ success: true, users: users.map((u) => u.toSafeObject()) });
});

export const refresh = asyncHandler(async (req, res) => {
  const { refreshToken } = req.body;
  if (typeof refreshToken !== "string") throw new ApiError(401, "Refresh token required");
  const decoded = verifyToken(refreshToken, "refresh");
  const user = await User.findOne({ _id: decoded.id, refreshToken: digest(refreshToken), isActive: true });
  if (!user || user.sessionVersion !== decoded.version) throw new ApiError(401, "Session expired");
  res.json({ success: true, token: signToken(user) });
});

const revoke = (user, io) => {
  user.sessionVersion++;
  user.refreshToken = undefined;
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;
  io?.in?.(`user:${user._id}`).disconnectSockets(true);
};

export const logout = asyncHandler(async (req, res) => {
  revoke(req.user, req.io);
  await req.user.save();
  res.sendStatus(204);
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  if (typeof email !== "string" || !email) throw new ApiError(400, "Email is required");

  if (!mailConfigured())
    throw new ApiError(503, "Password reset email is unavailable. Contact your administrator.");
  const user = await User.findOne({ email });
  if (!user?.isActive) {
    // Return success to prevent email enumeration attacks
    return res.json({ success: true, message: "If an account exists, a reset link has been sent." });
  }

  const resetToken = crypto.randomBytes(32).toString("hex");
  user.passwordResetToken = crypto.createHash("sha256").update(resetToken).digest("hex");
  user.passwordResetExpires = Date.now() + 10 * 60 * 1000; // 10 minutes

  await user.save({ validateBeforeSave: false });

  const resetUrl = `${env.clientUrl}/reset-password?token=${resetToken}`;
  const html = `
    <div style="font-family: sans-serif; padding: 20px; color: #16211f; background-color: #f7f8f3;">
      <h2 style="color: #16211f;">PulseDesk Password Reset</h2>
      <p>You requested a password reset. Please click the button below to set a new password. This link is valid for 10 minutes.</p>
      <a href="${resetUrl}" style="display: inline-block; padding: 12px 20px; background-color: #16211f; color: #ffffff; text-decoration: none; font-weight: bold; margin-top: 10px;">Reset Password</a>
      <p style="margin-top: 20px; font-size: 12px; color: #888;">If you did not request this email, you can safely ignore it.</p>
    </div>
  `;

  try {
    await sendMail({
      to: user.email,
      subject: "PulseDesk Password Reset Request",
      html,
    });
    res.json({ success: true, message: "If an account exists, a reset link has been sent." });
  } catch (err) {
    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    await user.save({ validateBeforeSave: false });
    throw new ApiError(500, "Error sending email. Try again later.");
  }
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  if (typeof token !== "string" || !token || typeof password !== "string" || !password.trim()) {
    throw new ApiError(400, "Token and new password are required");
  }
  if (
    typeof password !== "string" ||
    !password.trim() ||
    password.length < 8 ||
    Buffer.byteLength(password) > 72
  ) {
    throw new ApiError(400, "Use at least 8 characters and at most 72 bytes");
  }

  const hashedToken = crypto.createHash("sha256").update(token).digest("hex");
  const user = await User.findOneAndUpdate(
    {
      isActive: true,
      passwordResetToken: hashedToken,
      passwordResetExpires: { $gt: Date.now() },
    },
    { $unset: { passwordResetToken: 1, passwordResetExpires: 1 } },
    { new: true },
  );

  if (!user) {
    throw new ApiError(400, "Password reset token is invalid or has expired");
  }

  user.password = password;
  revoke(user, req.io);
  await user.save();
  res.json({ success: true });
});

// Admin User Management
export const createStaff = asyncHandler(async (req, res) => {
  const { name, email, password, role, department } = req.body;

  if (![name, email, password].every((value) => typeof value === "string" && value.trim()) || !role) {
    throw new ApiError(400, "Name, email, password, and role are required");
  }

  if (["superadmin", "admin"].includes(role) && req.user.role !== "superadmin")
    throw new ApiError(403, "Only superadmins can grant this role");
  if (!["admin", "superadmin", "manager", "agent", "customer"].includes(role)) {
    throw new ApiError(400, "Invalid staff role specified");
  }

  const existing = await User.findOne({ email });
  if (existing) throw new ApiError(409, "Email is already registered");

  const user = await User.create({
    name,
    email,
    password,
    role,
    department,
    isActive: true,
  });

  res.status(201).json({ success: true, user: user.toSafeObject() });
});

export const updateUser = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, email, role, isActive, department, password } = req.body;

  const user = await User.findById(id);
  if (!user) throw new ApiError(404, "User not found");

  if (user.id === String(req.user._id)) throw new ApiError(400, "You cannot change your own access");
  if (req.user.role !== "superadmin" && [role, user.role].some((r) => ["admin", "superadmin"].includes(r)))
    throw new ApiError(403, "Only superadmins can manage this role");
  if (isActive !== undefined && typeof isActive !== "boolean")
    throw new ApiError(400, "Invalid account status");
  if (role !== undefined && !["superadmin", "admin", "manager", "agent", "customer"].includes(role))
    throw new ApiError(400, "Invalid role");
  // Prevent modifying the last superadmin/admin if there's only one
  if (user.role === "superadmin" && (isActive === false || (role && role !== "superadmin"))) {
    const superadminCount = await User.countDocuments({ role: "superadmin", isActive: true });
    if (superadminCount <= 1) {
      throw new ApiError(400, "Cannot change the role of the only active Super Admin");
    }
  }

  if (name !== undefined) user.name = name;
  if (email !== undefined) user.email = email;
  if (role !== undefined) user.role = role;
  if (isActive !== undefined) user.isActive = isActive;
  if (department !== undefined) user.department = department;
  if (password !== undefined) {
    if (
      typeof password !== "string" ||
      !password.trim() ||
      password.length < 8 ||
      Buffer.byteLength(password) > 72
    ) {
      throw new ApiError(400, "Use at least 8 characters and at most 72 bytes");
    }
    user.password = password;
  }

  const releaseTickets =
    (user.isModified("isActive") && !user.isActive) || (user.isModified("role") && user.role === "customer");
  if (["password", "role", "email", "isActive"].some((key) => user.isModified(key))) revoke(user, req.io);
  await user.save();
  if (releaseTickets) {
    await Ticket.updateMany({ assignedTo: user._id }, { $unset: { assignedTo: 1 } });
    req.io?.to("staff").emit("tickets:changed");
  }
  res.json({ success: true, user: user.toSafeObject() });
});

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, password } = req.body;
  if (
    typeof currentPassword !== "string" ||
    typeof password !== "string" ||
    !password.trim() ||
    password.length < 8 ||
    Buffer.byteLength(password) > 72
  )
    throw new ApiError(400, "Use at least 8 characters and at most 72 bytes");
  const user = await User.findById(req.user._id).select("+password");
  if (!user?.isActive || !(await user.comparePassword(currentPassword)))
    throw new ApiError(403, "Current password is incorrect");
  if (currentPassword === password) throw new ApiError(400, "Choose a different password");
  user.password = password;
  revoke(user, req.io);
  await user.save();
  res.sendStatus(204);
});

export const setupLink = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user?.isActive) throw new ApiError(400, "Activate this account first.");
  if (
    user.id === req.user.id ||
    (req.user.role !== "superadmin" && ["admin", "superadmin"].includes(user.role))
  )
    throw new ApiError(403, "You cannot reset this account.");
  const token = crypto.randomBytes(32).toString("hex");
  const updated = await User.updateOne(
    { _id: user._id, role: user.role, isActive: true, sessionVersion: user.sessionVersion },
    { $set: { passwordResetToken: digest(token), passwordResetExpires: new Date(Date.now() + 600000) } },
  );
  if (!updated.matchedCount) throw new ApiError(409, "Account changed. Refresh and retry.");
  res.set("Cache-Control", "no-store").json({ url: env.clientUrl + "/reset-password#" + token });
});

export const testEmail = asyncHandler(async (_req, res) => {
  const to = process.env.BREVO_SENDER_EMAIL?.trim();
  if (!process.env.BREVO_API_KEY?.trim() || !to) throw new ApiError(503, "Brevo sender is not configured.");
  try {
    await sendMail({
      to,
      subject: "PulseDesk delivery check",
      html: "<h2>PulseDesk</h2><p>Your support workspace can send email through Brevo.</p>",
    });
  } catch {
    throw new ApiError(502, "Provider rejected the test. Check sender verification and API access.");
  }
  res.json({ success: true });
});
