import { ok, fail } from '../utils/respond.js';
import { login, validateToken, requestPasswordReset, resetPassword } from '../services/authService.js';
export async function postLogin(req,res){ try{return ok(res,'Acceso autorizado.', await login(req.body));}catch(e){return fail(res,e.message,401);} }
export async function postValidate(req,res){ try{const token=req.body.token || String(req.headers.authorization||'').replace(/^Bearer\s+/i,''); return ok(res,'Sesión válida.', await validateToken(token));}catch(e){return fail(res,e.message,401);} }
export async function postRequestReset(req,res){ try{return ok(res,'Si el usuario existe y tiene correo, recibirá un enlace de recuperación.', await requestPasswordReset({...req.body, origin:req.get('origin'), ip:req.ip || req.headers['x-forwarded-for'], userAgent:req.get('user-agent')}));}catch(e){return fail(res,e.message,400);} }
export async function postResetPassword(req,res){ try{return ok(res,'Contraseña actualizada.', await resetPassword(req.body));}catch(e){return fail(res,e.message,400);} }
