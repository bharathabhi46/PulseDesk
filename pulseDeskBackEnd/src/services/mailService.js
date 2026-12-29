import nodemailer from "nodemailer";
import { env } from "../config/env.js";

let transporter;

export const getTransporter = () => {
  if (!env.smtp.host || !env.smtp.user || !env.smtp.pass) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtp.host,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      port: env.smtp.port,
      secure: env.smtp.port === 465,
      auth: { user: env.smtp.user, pass: env.smtp.pass },
    });
  }
  return transporter;
};

export const mailConfigured = () => {
  if (env.resendKey) return Boolean(env.smtp.from?.trim() && !env.smtp.from.includes("@pulsedesk.local"));
  return Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);
};

export const sendMail = async ({ to, subject, html }) => {
  if (env.resendKey) {
    if (!mailConfigured()) throw new Error("Configure a verified MAIL_FROM for Resend");
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + env.resendKey,
        "Content-Type": "application/json",
        "User-Agent": "PulseDesk/1.0",
      },
      body: JSON.stringify({ from: env.smtp.from, to: [to], subject, html }),
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    });
    if (!response.ok || !(await response.json())?.id)
      throw new Error("Email provider did not accept the message");
    return;
  }
  const client = getTransporter();
  if (!client) {
    if (env.nodeEnv === "development") console.info("SMTP missing. Notification email skipped.");
    return;
  }

  await client.sendMail({ from: env.smtp.from, to, subject, html });
};
