import dotenv from "dotenv";

dotenv.config();

if (
  process.env.NODE_ENV === "production" &&
  (!process.env.MONGO_URI ||
    !process.env.CLIENT_URL?.replace(/\/$/, "") ||
    (process.env.JWT_SECRET?.length || 0) < 32 ||
    process.env.JWT_SECRET.startsWith("replace-with"))
)
  throw new Error("Set MONGO_URI, CLIENT_URL and a random JWT_SECRET of 32+ characters");
const required = ["MONGO_URI", "JWT_SECRET"];

for (const key of required) {
  if (!process.env[key]) {
    console.warn(`[env] Missing ${key}. Set it in pulseDeskBackEnd/.env before running production.`);
  }
}

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: process.env.PORT || 5000,
  clientUrl: process.env.CLIENT_URL?.replace(/\/$/, "") || "http://localhost:5173",
  backendUrl: process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 5000}`,
  mongoUri: process.env.MONGO_URI || "mongodb://127.0.0.1:27017/pulsedesk",
  jwtSecret: process.env.JWT_SECRET || "dev-only-secret",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "30m",
  openAiKey: process.env.OPENAI_API_KEY,
  resendKey: process.env.RESEND_API_KEY?.trim(),
  uploadDir: "public/uploads",
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  },
  smtp: {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.MAIL_FROM || "PulseDesk <support@pulsedesk.local>",
  },
};
