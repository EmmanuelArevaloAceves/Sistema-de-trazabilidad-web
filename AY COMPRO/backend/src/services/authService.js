import crypto from 'crypto';
import { query } from '../db.js';
import { config } from '../config.js';
import { sendMail, isMailConfigured } from './emailService.js';

function rand() {
  return crypto.randomBytes(32).toString('hex');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

function appBaseUrl(origin) {
  const fromConfig = String(config.mail?.appPublicUrl || '').trim();
  const fromOrigin = String(origin || '').trim();
  const base = fromConfig || fromOrigin || 'http://localhost:3000';
  return base.replace(/\/$/, '');
}

function clientIp(reqInfo = {}) {
  return String(reqInfo.ip || reqInfo['x-forwarded-for'] || '').split(',')[0].trim().slice(0, 80);
}

async function permissionsFor(userId) {
  const rows = await query(
    `SELECT permission_key 
     FROM user_permissions 
     WHERE user_id = ? AND can_access = 1`,
    [userId]
  );

  return rows.map(r => r.permission_key);
}

function publicUser(u) {
  return {
    id: u.id,
    full_name: u.full_name,
    name: u.full_name,
    username: u.username,
    email: u.email,
    phone: u.phone,
    role: u.role,
    image_url: u.image_url || u.photo_url || '',
    photo_url: u.image_url || u.photo_url || 'assets/logo.png'
  };
}

export async function login({ identifier, password, recaptchaToken }) {
  if (recaptchaToken !== 'local-captcha-ok') {
    throw new Error('Confirma el reCAPTCHA para continuar.');
  }

  const id = String(identifier || '').trim();

  if (!id || !password) {
    throw new Error('Correo/usuario y contraseña son obligatorios.');
  }

  const rows = await query(
    `SELECT * 
     FROM app_users 
     WHERE is_active = 1 
       AND (email = ? OR username = ?) 
     LIMIT 1`,
    [id, id]
  );

  if (!rows.length) {
    throw new Error('Usuario no encontrado o inactivo.');
  }

  const u = rows[0];

  if (String(u.password_text || '') !== String(password || '')) {
    throw new Error('Contraseña incorrecta.');
  }

  const token = rand();

  await query(
    `INSERT INTO app_sessions (user_id, token, expires_at) 
     VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 12 HOUR))`,
    [u.id, token]
  );

  return {
    token,
    user: publicUser(u),
    permissions: await permissionsFor(u.id)
  };
}

export async function validateToken(token) {
  const cleanToken = String(token || '').trim();

  if (!cleanToken) {
    throw new Error('Token requerido.');
  }

  const rows = await query(
    `SELECT s.id AS session_id, u.* 
     FROM app_sessions s 
     JOIN app_users u ON u.id = s.user_id 
     WHERE s.token = ? 
       AND s.expires_at > NOW() 
       AND u.is_active = 1 
     LIMIT 1`,
    [cleanToken]
  );

  if (!rows.length) {
    throw new Error('Sesión inválida o expirada.');
  }

  const u = rows[0];

  return {
    user: publicUser(u),
    permissions: await permissionsFor(u.id)
  };
}

export async function requestPasswordReset({ identifier, recaptchaToken, origin, ip, userAgent }) {
  if (recaptchaToken !== 'local-captcha-ok') {
    throw new Error('Confirma el reCAPTCHA para continuar.');
  }

  const id = String(identifier || '').trim();

  if (!id) {
    throw new Error('Escribe tu correo o usuario.');
  }

  const rows = await query(
    `SELECT * 
     FROM app_users 
     WHERE is_active = 1 
       AND (email = ? OR username = ?) 
     LIMIT 1`,
    [id, id]
  );

  // Seguridad: no confirmamos públicamente si existe o no, pero si no existe no insertamos nada.
  if (!rows.length) {
    return {
      email_sent: false,
      mail_configured: isMailConfigured(),
      message: 'Si el usuario existe y tiene correo, recibirá un enlace de recuperación.'
    };
  }

  const u = rows[0];
  const toEmail = String(u.email || '').trim();

  if (!toEmail) {
    throw new Error('Este usuario no tiene correo registrado. Agrega un correo en Usuarios y permisos.');
  }

  const rawToken = rand();
  const tokenHash = hashToken(rawToken);
  const minutes = Math.max(5, Number(config.mail?.resetExpiresMinutes || 60));
  const resetUrl = `${appBaseUrl(origin)}/reset-password.html?token=${encodeURIComponent(rawToken)}`;
  const ipAddress = clientIp({ ip });
  const cleanUserAgent = String(userAgent || '').slice(0, 500);

  await query(
    `UPDATE password_resets 
     SET used_at = NOW(), email_status = 'REEMPLAZADO'
     WHERE user_id = ? AND used_at IS NULL`,
    [u.id]
  );

  const insertResult = await query(
    `INSERT INTO password_resets 
      (user_id, email, token, reset_url, ip_address, user_agent, email_sent, email_status, expires_at) 
     VALUES (?, ?, ?, ?, ?, ?, 0, 'PENDIENTE', DATE_ADD(NOW(), INTERVAL ? MINUTE))`,
    [u.id, toEmail, tokenHash, resetUrl, ipAddress || null, cleanUserAgent || null, minutes]
  );

  const subject = 'Recuperar contraseña AY COMPRO';
  const text = `Hola ${u.full_name || u.username || ''}.\n\nRecibimos una solicitud para cambiar tu contraseña de AY COMPRO POS.\n\nAbre este enlace temporal:\n${resetUrl}\n\nEl enlace vence en ${minutes} minutos. Si tú no solicitaste este cambio, ignora este correo.`;
  const html = `
    <div style="font-family:Arial,sans-serif;background:#f4f7fb;padding:24px;color:#0f172a">
      <div style="max-width:560px;margin:auto;background:#ffffff;border-radius:18px;padding:24px;border:1px solid #dbe7ff">
        <h2 style="margin:0 0 10px;color:#0b1c72">Recuperar contraseña</h2>
        <p>Hola <b>${u.full_name || u.username || 'usuario'}</b>, recibimos una solicitud para cambiar tu contraseña de AY COMPRO POS.</p>
        <p>Da clic en el botón para crear una nueva contraseña. El enlace vence en <b>${minutes} minutos</b>.</p>
        <p style="text-align:center;margin:28px 0">
          <a href="${resetUrl}" style="background:#2563eb;color:white;text-decoration:none;padding:14px 22px;border-radius:12px;font-weight:bold;display:inline-block">Cambiar contraseña</a>
        </p>
        <p style="font-size:13px;color:#64748b">Si el botón no abre, copia este enlace:</p>
        <p style="font-size:12px;word-break:break-all;color:#2563eb">${resetUrl}</p>
        <p style="font-size:13px;color:#64748b">Si tú no solicitaste este cambio, ignora este correo.</p>
      </div>
    </div>
  `;

  let emailSent = false;
  let emailError = null;
  let messageId = null;

  try {
    const info = await sendMail({ to: toEmail, subject, text, html });
    emailSent = true;
    messageId = info?.messageId || null;
  } catch (error) {
    emailError = error.message || 'No se pudo enviar el correo.';
  }

  await query(
    `UPDATE password_resets 
     SET email_sent = ?, email_status = ?, email_error = ?
     WHERE id = ?`,
    [emailSent ? 1 : 0, emailSent ? 'ENVIADO' : 'ERROR', emailError, insertResult.insertId]
  );

  await query(
    `INSERT INTO user_email_notifications 
      (user_id, to_email, subject, message, status, sent_at) 
     VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
    [
      u.id,
      toEmail,
      subject,
      emailSent
        ? `Correo enviado para recuperación de contraseña. MessageId: ${messageId || 'N/A'}`
        : `No se pudo enviar el correo de recuperación. Error: ${emailError}. Enlace generado: ${resetUrl}`,
      emailSent ? 'ENVIADO' : 'ERROR'
    ]
  );

  if (!emailSent) {
    throw new Error(`Se generó el enlace, pero no se pudo enviar el correo: ${emailError}`);
  }

  return {
    email_sent: true,
    mail_configured: isMailConfigured(),
    expires_minutes: minutes,
    reset_url: config.mail?.exposeResetUrl ? resetUrl : undefined
  };
}

export async function resetPassword({ token, password }) {
  const cleanToken = String(token || '').trim();

  if (!cleanToken) {
    throw new Error('Token requerido.');
  }

  if (!password || String(password).length < 4) {
    throw new Error('La contraseña debe tener al menos 4 caracteres.');
  }

  const tokenHash = hashToken(cleanToken);
  const rows = await query(
    `SELECT * 
     FROM password_resets 
     WHERE token = ? 
       AND used_at IS NULL 
       AND expires_at > NOW() 
     LIMIT 1`,
    [tokenHash]
  );

  if (!rows.length) {
    throw new Error('El enlace expiró o ya fue utilizado.');
  }

  const r = rows[0];

  try {
    await query(
      `UPDATE app_users 
       SET password_text = ?, password_changed_at = NOW(), last_password_reset_at = NOW()
       WHERE id = ?`,
      [password, r.user_id]
    );
  } catch (error) {
    const msg = String(error?.message || '').toLowerCase();
    if (!msg.includes('unknown column')) throw error;
    await query(
      `UPDATE app_users 
       SET password_text = ? 
       WHERE id = ?`,
      [password, r.user_id]
    );
  }

  await query(
    `UPDATE password_resets 
     SET used_at = NOW(), email_status = 'USADO'
     WHERE id = ?`,
    [r.id]
  );

  await query(
    `UPDATE password_reset_tokens 
     SET used_at = NOW() 
     WHERE user_id = ? AND used_at IS NULL`,
    [r.user_id]
  ).catch(() => null);

  await query(
    `DELETE FROM app_sessions 
     WHERE user_id = ?`,
    [r.user_id]
  );

  await query(
    `DELETE FROM user_sessions 
     WHERE user_id = ?`,
    [r.user_id]
  ).catch(() => null);

  return {
    updated: true
  };
}
