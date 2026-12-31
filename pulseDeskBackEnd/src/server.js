import http from "http";
import OpenAI from "openai";
import cloudinary from "./config/cloudinary.js";
import { Server } from "socket.io";
import { connectDB } from "./config/db.js";
import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { registerSocketHandlers } from "./sockets/socketHandler.js";

import User from "./models/User.js";
import { createHash } from "node:crypto";

// One-time operator-run account provisioning. No HTTP entry point or plaintext credentials.
async function setupReviewAccounts() {
  const input = process.env.PULSEDESK_REVIEW_BATCH?.trim();
  if (!input) return;
  const roles = ["superadmin", "admin", "manager", "agent", "customer"];
  const [checksum, batch, ...entries] = input.split(":");
  if (!/^[a-z0-9]{8}$/.test(batch) || ![3,5].includes(entries.length) ||
      checksum !== createHash("sha256").update([batch,...entries].join(":")).digest("hex").slice(0,24) ||
      entries.some(hash => !/^[a-zA-Z0-9./]{53}$/.test(hash)) ||
      new Set(entries).size !== entries.length) throw new Error("Review configuration invalid");

  await User.init();
  const existing = await User.distinct("role", {isActive:true});
  console.info("Active roles before setup", roles.filter(r => existing.includes(r)).join(", "));
  const records = roles.slice(-entries.length).map((role,index) => ({
    name: "Review " + role, email: role + "." + batch + "@pulsedesk.invalid",
    role, password: "$2b$12$" + entries[index], isActive:true, sessionVersion:0,
    createdAt:new Date(), updatedAt:new Date(), __v:0,
  }));
  const emails = records.map(record => record.email);
  const read = () => User.find({email:{$in:emails}}).select("+password").lean();
  const check = (rows) => rows.every(u => records.some(r =>
    u.email===r.email && u.role===r.role && u.isActive && u.password===r.password));
  const prior=await read();
  if (!check(prior)) throw new Error("Existing account conflict");
  const missing=records.filter(r=>!prior.some(u=>u.email===r.email));
  // These passwords have already been hashed with bcrypt cost 12 offline.
  if (missing.length) await User.collection.insertMany(missing);
  const saved=await read();
  if (saved.length!==records.length || !check(saved)) throw new Error("Verification failed");
  console.info("Review accounts verified",saved.map(u=>u.role).sort().join(", "));
}

// Render free instances have no shell. Verify provider access without sending
// customer data, creating an asset, or holding up HTTP startup.
const reportAccess = async (name, configured, probe) => {
  if (!configured) return console.info(name, "not configured");
  try {
    await probe();
    console.info(name, "connection verified");
  } catch {
    // Provider errors may contain request headers or account identifiers.
    console.warn(name, "connection check failed");
  }
};

const bootstrap = async () => {
  await connectDB();
  await setupReviewAccounts().catch(() => console.error("Review account setup incomplete"));

  const io = new Server({
    cors: { origin: env.clientUrl, credentials: true }
  });

  const app = createApp(io);
  const httpServer = http.createServer(app);
  io.attach(httpServer);
  registerSocketHandlers(io);

  httpServer.listen(env.port, () => {
    console.log(`PulseDesk API listening on port ${env.port}`);
    if (env.nodeEnv === "production") {
      void reportAccess("Cloudinary", Object.values(env.cloudinary).every(Boolean), () =>
        cloudinary.api.ping({ timeout: 10000 }),
      );
      void reportAccess("OpenAI model", env.openAiKey, () =>
        new OpenAI({ apiKey: env.openAiKey, timeout: 10000, maxRetries: 0 })
          .models.retrieve("gpt-4o-mini"),
      );
    }
  });
};

bootstrap().catch((error) => {
  console.error("Failed to start PulseDesk API", error.name);
  process.exit(1);
});
