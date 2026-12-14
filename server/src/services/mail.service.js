import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

let cachedTransporter = null;

export function formatMailFrom() {
  const rawFrom = String(env.MAIL_FROM || '').trim();
  const user = String(env.SMTP_USER || '').trim();
  if (!rawFrom) {
    return user
      ? `"Luxury Stay HMS" <${user}>`
      : 'LuxuryStay Hospitality <no-reply@luxurystay.example>';
  }
  if (rawFrom.includes('@')) return rawFrom;
  return user
    ? `"${rawFrom.replace(/"/g, '')}" <${user}>`
    : `"${rawFrom.replace(/"/g, '')}" <no-reply@luxurystay.example>`;
}

export function resetMailTransporter() {
  cachedTransporter = null;
}

async function getTransporter() {
  if (cachedTransporter) return cachedTransporter;

  if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) {
    cachedTransporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: Number(env.SMTP_PORT) || 587,
      secure: Number(env.SMTP_PORT) === 465,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
    return cachedTransporter;
  }

  const testAccount = await nodemailer.createTestAccount();
  cachedTransporter = nodemailer.createTransport({
    host: testAccount.smtp.host,
    port: testAccount.smtp.port,
    secure: testAccount.smtp.secure,
    auth: {
      user: testAccount.user,
      pass: testAccount.pass,
    },
  });
  return cachedTransporter;
}

export async function sendMail({ to, subject, html, text, attachments = [] }) {
  if (env.NODE_ENV === 'test' || process.env.SEED_SUPPRESS_MAIL === 'true') {
    logger.debug(`Test mail suppressed to ${to}: ${subject}`);
    return {
      messageId: 'test-suppressed',
      to,
      subject,
      from: formatMailFrom(),
      attachmentCount: attachments.length,
    };
  }

  const transporter = await getTransporter();
  const from = formatMailFrom();

  const info = await transporter.sendMail({
    from,
    to,
    subject,
    text,
    html,
    ...(attachments?.length ? { attachments } : {}),
  });

  if (!env.SMTP_HOST && env.NODE_ENV !== 'production') {
    const previewUrl = nodemailer.getTestMessageUrl(info);
    if (previewUrl) {
      logger.info(`Ethereal mail preview: ${previewUrl}`);
    }
  }

  return info;
}
