import { fail } from '../utils/respond.js';
import { validateToken } from '../services/authService.js';
export async function requireAuth(req,res,next){
  try{ const token=String(req.headers.authorization||'').replace(/^Bearer\s+/i,''); if(!token) return fail(res,'Token requerido.',401); const data=await validateToken(token); req.auth=data; req.user=data.user; req.permissions=data.permissions||[]; return next(); }
  catch(e){ return fail(res,e.message||'Sesión inválida.',401); }
}
