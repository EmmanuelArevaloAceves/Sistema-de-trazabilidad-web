import nodemailer from 'nodemailer';
import { config } from '../config.js';

let cachedTransporter = null;

function mailReady() {
  return Boolean(
    config.mail?.enabled &&
    config.mail?.host &&
    config.mail?.fromEmail
  );
}

function transporter() {
  if (!mailReady()) return null;
  if (cachedTransporter) return cachedTransporter;

  const auth = config.mail.user || config.mail.pass
    ? { user: config.mail.user, pass: config.mail.pass }
    : undefined;

  cachedTransporter = nodemailer.createTransport({
    host: config.mail.host,
    port: config.mail.port,
    secure: config.mail.secure,
    auth
  });

  return cachedTransporter;
}

export function isMailConfigured() {
  return mailReady();
}

export async function sendMail({ to, subject, text, html }) {
  if (!to) throw new Error('No se recibió destinatario de correo.');
  if (!subject) throw new Error('No se recibió asunto de correo.');

  const tx = transporter();
  if (!tx) {
    throw new Error('Correo SMTP no configurado. Configura MAIL_ENABLED, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS y SMTP_FROM.');
  }

  const fromName = config.mail.fromName || 'Ay Compro POS';
  const fromEmail = config.mail.fromEmail || config.mail.user;

  return await tx.sendMail({
    from: `"${fromName.replace(/"/g, '')}" <${fromEmail}>`,
    to,
    subject,
    text,
    html
  });
}
