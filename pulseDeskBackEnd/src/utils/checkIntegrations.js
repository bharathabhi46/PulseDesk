import mongoose from "mongoose";
import OpenAI from "openai";
import { env } from "../config/env.js";
import cloudinary from "../config/cloudinary.js";
import { getTransporter, mailConfigured, sendMail } from "../services/mailService.js";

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
async function checkEmail() {
  if (process.env.PULSEDESK_TEST_RECIPIENT) {
    return check("Mail submission", mailConfigured(), () => sendMail({
      to: process.env.PULSEDESK_TEST_RECIPIENT,
      subject: "PulseDesk delivery check",
      html: "<p>PulseDesk test message. No action is needed.</p>",
    }));
  }
  if (env.resendKey) {
    console.log("Resend", mailConfigured() ? "configured, delivery unverified" : "missing MAIL_FROM");
    process.exitCode = 1;
    return;
  }
  const mail = getTransporter();
  return check("SMTP", mail, () => mail.verify());
}
await Promise.all([
  check("MongoDB", env.mongoUri, async () => {
    try {
      await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });
      await mongoose.connection.db.admin().ping();
    } finally {
      await mongoose.disconnect();
    }
  }),
  checkEmail(),
  check("Cloudinary", Object.values(env.cloudinary).every(Boolean), () =>
    cloudinary.api.ping({ timeout: 10000 }),
  ),
  check("OpenAI", env.openAiKey, () =>
    new OpenAI({ apiKey: env.openAiKey, timeout: 10000, maxRetries: 0 }).models.retrieve("gpt-4o-mini"),
  ),
]);
