import { fail } from '../utils/respond.js';

function norm(v) { return String(v || '').trim().toLowerCase(); }
function isLegacyAdmin(req) {
  const role = norm(req?.user?.role);
  const perms = Array.isArray(req?.permissions) ? req.permissions : [];
  return !perms.length && (role.includes('admin') || role.includes('dueño') || role.includes('owner') || role.includes('super'));
}

export function requireAnyPermission(keys = []) {
  const wanted = keys.map(norm).filter(Boolean);
  return (req, res, next) => {
    const perms = new Set((req.permissions || []).map(norm));
    if (isLegacyAdmin(req) || wanted.some(k => perms.has(k))) return next();
    return fail(res, 'No tienes permiso para acceder a este apartado.', 403);
  };
}
