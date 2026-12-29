import http from "http";
import OpenAI from "openai";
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
