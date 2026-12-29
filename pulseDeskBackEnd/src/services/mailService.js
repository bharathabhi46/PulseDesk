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

export const sendMail = async ({ to, subject, html }) => {
  const client = getTransporter();
  if (!client) {
    if (env.nodeEnv === "development") console.info("SMTP missing. Notification email skipped.");
    return;
  }

  await client.sendMail({ from: env.smtp.from, to, subject, html });
};
