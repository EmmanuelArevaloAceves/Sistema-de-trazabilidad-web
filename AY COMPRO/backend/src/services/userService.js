import { query } from "../db.js";

export const PERMISSION_CATALOG = [
  { key: "users", label: "Usuarios y permisos", description: "Administra usuarios, permisos y correos. Máxima prioridad administrativa." },
  { key: "developer", label: "Desarrollador", description: "Muestra herramientas de desarrollador. No otorga acceso operativo por sí solo." },

  { key: "dashboard", label: "Dashboard POS", description: "Permite ver dashboard general del POS." },
  { key: "pos", label: "POS ventas", description: "Permite levantar pedidos, cobrar y operar POS web." },
  { key: "orders", label: "Pedidos", description: "Permite ver y mover pedidos. Si es el único permiso operativo móvil puede entrar a pedidos móvil." },
  { key: "products", label: "Productos", description: "Permite crear y editar productos, variaciones, categorías e imágenes." },
  { key: "customers", label: "Clientes", description: "Permite ver y usar clientes." },
  { key: "drivers", label: "Choferes", description: "Permite ver y usar choferes." },
  { key: "billing", label: "Facturación", description: "Permite datos fiscales/RFC." },
  { key: "movements", label: "Movimientos", description: "Permite ver movimientos operativos." },

  { key: "bordado", label: "Fábrica/Bordado web", description: "Permite fábrica y bordado en web/móvil completo." },
  { key: "costura", label: "Teléfono completo", description: "Permite ver la versión teléfono completa con módulos móviles operativos." },

  { key: "finanzas", label: "Finanzas web", description: "Permite administrar payment_accounts, gastos, pagos, tarjetas y simulación bancaria." },
  { key: "finance_statistics", label: "Ver dinero y estadísticas", description: "Permite ver montos, ventas, deuda, cobros, estadísticas financieras y dinero en dashboards. Sin este permiso se oculta dinero cuando sea posible." },

  { key: "pos_movil", label: "POS móvil aislado", description: "Permiso móvil por módulo. Entra directo a POS móvil. Si es el único permiso móvil, no muestra navegación a otros módulos." },
  { key: "fabrica_movil", label: "Fábrica móvil aislada", description: "Permiso móvil por módulo. Entra directo a Fábrica móvil. Si es el único permiso móvil, no muestra navegación a otros módulos." },
  { key: "galeria", label: "Galería móvil aislada", description: "Permiso móvil por módulo. Entra directo a Galería. Si es el único permiso móvil, no muestra navegación a otros módulos." },
  { key: "finanzas_movil", label: "Finanzas móvil aislada", description: "Permiso móvil por módulo. Entra directo a Finanzas móvil limpia, solo tarjetas, ingresos, egresos y detalles." },
  { key: "inventario_match", label: "Match de inventario móvil", description: "Permite comparar inventario de sucursal contra inventario en línea desde teléfono." },

  { key: "notifications_pos", label: "Notificaciones POS", description: "Recibe notificaciones de pedidos POS/Shopify y cambios de estado de ventas." },
  { key: "notifications_factory", label: "Notificaciones fábrica", description: "Recibe notificaciones de fábrica, producción, merma, metas e inventario." },
  { key: "notifications_finance", label: "Notificaciones finanzas", description: "Recibe notificaciones con dinero/resúmenes financieros. Debe usarse solo para usuarios autorizados a ver dinero." },

  { key: "email_movements", label: "Correos por movimientos", description: "Permite ver o recibir correos asociados a movimientos." },
  { key: "master_key", label: "Clave maestra", description: "Permiso especial heredado de clave maestra." }
]

export async function listUsers() {
  const users = await query(`SELECT * FROM app_users ORDER BY id DESC`);
  const permissions = await query(`SELECT * FROM user_permissions ORDER BY user_id, permission_key`);
  const emails = await query(`SELECT en.*, au.full_name, au.username
    FROM user_email_notifications en
    LEFT JOIN app_users au ON au.id=en.user_id
    ORDER BY en.id DESC LIMIT 200`);
  return { users, permissions, emails, permissionCatalog: PERMISSION_CATALOG };
}

export async function createUser(payload = {}) {
  const fields = {
    full_name: payload.full_name || payload.name,
    username: payload.username,
    email: payload.email || null,
    phone: payload.phone || null,
    image_url: payload.image_url || payload.photo_url || null,
    role: payload.role || "Vendedor",
    password_text: payload.password_text || payload.password || null,
    is_active: payload.is_active == null ? 1 : Number(payload.is_active),
    email_on_movement: payload.email_on_movement == null ? 0 : Number(payload.email_on_movement),
    master_key: payload.master_key || null,
    notes: payload.notes || null
  };
  if (!fields.full_name) throw new Error("El nombre del usuario es obligatorio.");
  if (!fields.username) throw new Error("El usuario de acceso es obligatorio.");
  const result = await query(`INSERT INTO app_users
    (full_name, username, email, phone, image_url, role, password_text, is_active, email_on_movement, master_key, notes)
    VALUES (:full_name, :username, :email, :phone, :image_url, :role, :password_text, :is_active, :email_on_movement, :master_key, :notes)`, fields);
  const user = await query(`SELECT * FROM app_users WHERE id=:id`, { id: result.insertId });
  return user[0];
}

export async function updateUser(userId, payload = {}) {
  const fields = {
    id: Number(userId),
    full_name: payload.full_name || payload.name,
    username: payload.username,
    email: payload.email || null,
    phone: payload.phone || null,
    image_url: payload.image_url || payload.photo_url || null,
    role: payload.role || "Vendedor",
    password_text: payload.password_text || payload.password || null,
    is_active: payload.is_active == null ? 1 : Number(payload.is_active),
    email_on_movement: payload.email_on_movement == null ? 0 : Number(payload.email_on_movement),
    master_key: payload.master_key || null,
    notes: payload.notes || null
  };
  if (!fields.full_name) throw new Error("El nombre del usuario es obligatorio.");
  if (!fields.username) throw new Error("El usuario de acceso es obligatorio.");
  await query(`UPDATE app_users SET full_name=:full_name, username=:username, email=:email, phone=:phone, image_url=:image_url, role=:role,
    password_text=:password_text, is_active=:is_active, email_on_movement=:email_on_movement, master_key=:master_key, notes=:notes
    WHERE id=:id`, fields);
  const user = await query(`SELECT * FROM app_users WHERE id=:id`, { id: Number(userId) });
  return user[0];
}

export async function updateUserProfileImage(userId, payload = {}) {
  const id = Number(userId);
  const imageUrl = String(payload.image_url || payload.photo_url || '').trim();
  if (!id) throw new Error("Usuario requerido.");
  if (!imageUrl) throw new Error("URL de imagen requerida.");
  await query(`UPDATE app_users SET image_url=:image_url WHERE id=:id`, { id, image_url: imageUrl });
  const user = await query(`SELECT * FROM app_users WHERE id=:id`, { id });
  return user[0];
}

export async function savePermissions(userId, permissions = []) {
  const id = Number(userId);
  if (!id) throw new Error("Usuario requerido.");
  await query(`DELETE FROM user_permissions WHERE user_id=:id`, { id });
  for (const permission of permissions) {
    const key = typeof permission === "string" ? permission : permission.permission_key;
    if (!key) continue;
    await query(`INSERT INTO user_permissions (user_id, permission_key, can_access)
      VALUES (:id, :key, 1)
      ON DUPLICATE KEY UPDATE can_access=1`, { id, key });
  }
  return await query(`SELECT * FROM user_permissions WHERE user_id=:id ORDER BY permission_key`, { id });
}

export async function registerEmailNotification({ user_id=null, to_email, subject, message, movement_id=null }) {
  if (!to_email) throw new Error("El usuario no tiene correo o no se recibió destinatario.");
  if (!subject) throw new Error("El asunto es obligatorio.");
  if (!message) throw new Error("El mensaje es obligatorio.");
  const result = await query(`INSERT INTO user_email_notifications
    (user_id, to_email, subject, message, movement_id, status, sent_at)
    VALUES (:user_id, :to_email, :subject, :message, :movement_id, 'REGISTRADO', CURRENT_TIMESTAMP)`,
    { user_id: user_id || null, to_email, subject, message, movement_id: movement_id || null });
  const rows = await query(`SELECT * FROM user_email_notifications WHERE id=:id`, { id: result.insertId });
  return rows[0];
}

export async function sendEmailToUser(userId, payload = {}) {
  const rows = await query(`SELECT * FROM app_users WHERE id=:id LIMIT 1`, { id: Number(userId) });
  if (!rows.length) throw new Error("Usuario no encontrado.");
  const u = rows[0];
  const subject = payload.subject || "Movimiento en sistema Ay Compro";
  const message = payload.message || "Se registró un movimiento en la plataforma.";
  return registerEmailNotification({ user_id: u.id, to_email: u.email, subject, message, movement_id: payload.movement_id || null });
}

export async function notifyUsersForMovement(movement = {}) {
  const recipients = await query(`SELECT * FROM app_users WHERE is_active=1 AND email_on_movement=1 AND email IS NOT NULL AND email <> ''`);
  const created = [];
  for (const u of recipients) {
    const subject = `Movimiento realizado: ${movement.action || 'Sistema'}`;
    const message = `Hola ${u.full_name}, se registró un movimiento en Ay Compro.\n\nUsuario del movimiento: ${movement.user_name || 'Administrador'}\nTipo: ${movement.movement_type || 'SISTEMA'}\nAcción: ${movement.action || ''}\nDetalle: ${movement.detail || 'Sin detalle'}\nFecha: ${new Date().toLocaleString('es-MX')}`;
    created.push(await registerEmailNotification({ user_id: u.id, to_email: u.email, subject, message, movement_id: movement.id || null }));
  }
  return created;
}

export async function validateMasterKeyForUser({ user_id = null, email = null, master_key = null }) {
  const cleanKey = String(master_key || "").trim();
  const cleanEmail = String(email || "").trim().toLowerCase();
  const userId = Number(user_id || 0);

  if (!cleanKey) throw new Error("Escribe la clave maestra.");

  const rows = await query(`
    SELECT u.id, u.full_name, u.username, u.email
    FROM app_users u
    INNER JOIN user_permissions p ON p.user_id = u.id AND p.permission_key = 'master_key' AND p.can_access = 1
    WHERE u.is_active = 1
      AND u.master_key = :master_key
      AND (u.id = :user_id OR LOWER(u.email) = :email)
    LIMIT 1
  `, { master_key: cleanKey, user_id: userId || -1, email: cleanEmail || '__sin_correo__' });

  if (!rows.length) {
    throw new Error("Clave maestra inválida o no asociada al correo/sesión actual.");
  }

  return { valid: true, user: rows[0] };
}
