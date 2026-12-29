import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import User from "../models/User.js";

const email = process.env.BOOTSTRAP_EMAIL?.trim();
const password = process.env.BOOTSTRAP_PASSWORD;
if (!email || !password?.trim() || password.length < 12 || Buffer.byteLength(password) > 72)
  throw new Error("Set BOOTSTRAP_EMAIL and BOOTSTRAP_PASSWORD (12+ characters, up to 72 bytes).");

try {
  await connectDB();
  await User.init();
  if (await User.exists({ role: "superadmin" }))
    throw new Error("A superadmin already exists. Use People to manage staff.");
  if (await User.exists({ email }))
    throw new Error("Email already registered. Choose a new address.");
  await User.create({ name: "Workspace administrator", email, password, role: "superadmin" });
  console.log("Administrator created. Remove the bootstrap credentials from the environment.");
} finally {
  await mongoose.disconnect();
}
