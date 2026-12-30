import request from "supertest";
import { createApp } from "../app.js";
import { env } from "../config/env.js";
import { sendMail } from "../services/mailService.js";
import User from "../models/User.js";

const app = createApp();
const email = "tester@example.com";
const message = { to: email, subject: "Receipt", html: "<p>Received</p>" };

beforeEach(() => {
  env.resendKey = "test-key";
  env.smtp = { from: "PulseDesk <team@example.com>" };
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  env.smtp = {};
  env.resendKey = undefined;
  vi.unstubAllGlobals();
});

it("reports ready with MongoDB connected", async () => {
  await request(app).get("/health").expect(200, { ok: true, service: "PulseDesk API" });
});

it("sends a reset link over HTTPS without SMTP credentials", async () => {
  await User.create({ name: "Tester", email, password: "Example123!" });
  fetch.mockResolvedValueOnce(Response.json({ id: "test-id" }));
  await request(app).post("/api/auth/forgot-password").send({ email }).expect(200);
  expect(fetch).toHaveBeenCalledTimes(1);
  const [url, options] = fetch.mock.calls[0];
  expect(url).toBe("https://api.resend.com/emails");
  expect(options.headers.Authorization).toBe("Bearer test-key");
  const body = JSON.parse(options.body);
  expect(body.to).toEqual([email]);
  expect(body.html).toContain("/reset-password?token=");
});

it("clears the pending reset when delivery fails", async () => {
  await User.create({ name: "Tester", email, password: "Example123!" });
  fetch.mockResolvedValueOnce(new Response("rejected", { status: 403 }));
  await request(app).post("/api/auth/forgot-password").send({ email }).expect(500);
  expect((await User.findOne({ email })).passwordResetToken).toBeUndefined();
});

it("rejects missing sender configuration before sending", async () => {
  env.smtp.from = "support@pulsedesk.local";
  await request(app).post("/api/auth/forgot-password").send({ email }).expect(503);
  expect(fetch).not.toHaveBeenCalled();
});

it("requires a provider message id before treating a request as accepted", async () => {
  fetch.mockResolvedValueOnce(Response.json({}));
  await expect(sendMail(message)).rejects.toThrow("did not accept");
});

it("sends through Brevo with a verified sender and rejects missing receipts", async () => {
  vi.stubEnv("BREVO_API_KEY", "fake");
  vi.stubEnv("BREVO_SENDER_EMAIL", "support@example.com");
  try {
    fetch.mockResolvedValueOnce(Response.json({ messageId: "ok" })).mockResolvedValueOnce(Response.json({}));
    await sendMail(message);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(JSON.parse(options.body).to).toEqual([{ email }]);
    await expect(sendMail(message)).rejects.toThrow("did not accept");
  } finally {
    vi.unstubAllEnvs();
  }
});

it("limits the test message to the configured sender", async () => {
  const { signToken } = await import("../utils/jwt.js");
  const user = await User.create({ name: "Test", email, password: "Testing123!", role: "admin" });
  vi.stubEnv("BREVO_API_KEY", "mock");
  vi.stubEnv("BREVO_SENDER_EMAIL", "sender@example.com");
  try {
    fetch.mockResolvedValueOnce(Response.json({ messageId: "ok" }));
    await request(app)
      .post("/api/auth/test-email")
      .auth(signToken(user), { type: "bearer" })
      .send({ to: "other@example.com" })
      .expect(200);
    expect(JSON.parse(fetch.mock.calls[0][1].body).to).toEqual([{ email: "sender@example.com" }]);
  } finally {
    vi.unstubAllEnvs();
  }
});
