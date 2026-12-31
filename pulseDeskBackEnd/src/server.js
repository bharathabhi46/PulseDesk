import http from "http";
import { demoAnalysis } from "./services/aiService.js";
import mongoose from "mongoose";
import cloudinary from "./config/cloudinary.js";
import { Server } from "socket.io";
import { connectDB } from "./config/db.js";
import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { registerSocketHandlers } from "./sockets/socketHandler.js";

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
      // Optional one-shot synthetic check. No ticket or customer data is read.
      const checkId = process.env.PULSEDESK_GEMINI_CHECK;
      if (checkId && process.env.GEMINI_API_KEY) {
        void reportAccess("Gemini synthetic analysis", true, async () => {
          const probes = mongoose.connection.collection("providerChecks");
          const claim = await probes.updateOne(
            { _id: "gemini:" + checkId },
            { $setOnInsert: { startedAt: new Date() } },
            { upsert: true },
          );
          if (!claim.upsertedCount) {
            const previous = await probes.findOne({ _id: "gemini:" + checkId });
            if (!previous?.valid) throw new Error("Previous check incomplete");
            return console.info("Gemini synthetic response previously validated");
          }
          const result = await demoAnalysis(
            { title: "Synthetic network interruption", description: "Demo router is offline. Five test clients cannot connect." },
            [{ steps: "Check the test router indicator and confirm connectivity." }],
          );
          await probes.updateOne({ _id: claim.upsertedId }, { $set: { valid: !!result } });
          if (!result) throw new Error("No valid structured answer");
          console.info("Gemini synthetic response validated");
        });
      }
    }
  });
};

bootstrap().catch((error) => {
  console.error("Failed to start PulseDesk API", error.name);
  process.exit(1);
});
