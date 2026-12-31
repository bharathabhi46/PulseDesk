import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import fs from "fs/promises";
import os from "node:os";
import path from "path";

let mongod;
env.smtp = {};
env.cloudinary = {};
env.openAiKey = undefined;
env.resendKey = undefined;
env.uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), "pulse-test-"));

// Set test environment configuration
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret-value-longer-than-32-characters-123456789";
env.jwtSecret = "test-secret-value-longer-than-32-characters-123456789";

beforeAll(async () => {
  // Start the in-memory MongoDB instance
  mongod = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    instanceOpts: [{ args: ["--nounixsocket", "--setParameter", "diagnosticDataCollectionEnabled=false"] }],
  });
  const uri = mongod.getUri();

  process.env.MONGO_URI = uri;
  env.mongoUri = uri;

  mongoose.set("strictQuery", true);
  await mongoose.connect(uri);
});

beforeEach(async () => {
  if (mongoose.connection.readyState !== 0) {
    const collections = mongoose.connection.collections;
    for (const key in collections) {
      await collections[key].deleteMany({});
    }
  }
});

afterAll(async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
  if (mongod) {
    await mongod.stop();
  }

  await fs.rm(env.uploadDir, { recursive: true, force: true });
});
