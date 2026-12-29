import mongoose from "mongoose";
import OpenAI from "openai";
import { env } from "../config/env.js";
import cloudinary from "../config/cloudinary.js";
import { getTransporter } from "../services/mailService.js";

async function check(name, configured, probe) {
  if (!configured) {
    console.log(name, "missing");
    process.exitCode = 1;
    return;
  }
  try {
    await probe();
    console.log(name, "connected");
  } catch {
    console.log(name, "connection failed");
    process.exitCode = 1;
  }
}
const mail = getTransporter();
await Promise.all([
  check("MongoDB", env.mongoUri, async () => {
    try {
      await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });
      await mongoose.connection.db.admin().ping();
    } finally {
      await mongoose.disconnect();
    }
  }),
  check("SMTP", mail, () => mail.verify()),
  check("Cloudinary", Object.values(env.cloudinary).every(Boolean), () =>
    cloudinary.api.ping({ timeout: 10000 }),
  ),
  check("OpenAI", env.openAiKey, () =>
    new OpenAI({ apiKey: env.openAiKey, timeout: 10000, maxRetries: 0 }).models.retrieve("gpt-4o-mini"),
  ),
]);
