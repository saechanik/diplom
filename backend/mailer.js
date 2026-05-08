const nodemailer = require("nodemailer");

function createTransport() {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER) {
    return null;
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS || "",
    },
  });
}

async function sendMail({ to, subject, text, html }) {
  const transporter = createTransport();
  if (!transporter) {
    console.warn("[mail] SMTP не настроен (SMTP_HOST / SMTP_USER), письмо не отправлено");
    return { skipped: true };
  }
  if (!to) {
    console.warn("[mail] Нет адреса получателя (contact_email магазина пустой)");
    return { skipped: true };
  }
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  await transporter.sendMail({ from, to, subject, text, html });
  return { sent: true };
}

module.exports = { sendMail, createTransport };
