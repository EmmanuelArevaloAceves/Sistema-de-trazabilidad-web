import { ok, fail } from "../utils/respond.js";
import { listUsers, createUser, updateUser, savePermissions, sendEmailToUser, validateMasterKeyForUser, updateUserProfileImage } from "../services/userService.js";

export async function getUsers(_req, res) {
  try { return ok(res, "Usuarios cargados exitosamente.", await listUsers()); }
  catch (error) { return fail(res, error.message, 500); }
}

export async function postUser(req, res) {
  try { return ok(res, "Usuario registrado exitosamente.", await createUser(req.body), 201); }
  catch (error) { return fail(res, error.message, 500); }
}

export async function patchUser(req, res) {
  try { return ok(res, "Usuario actualizado exitosamente.", await updateUser(req.params.id, req.body)); }
  catch (error) { return fail(res, error.message, 500); }
}

export async function patchUserProfileImage(req, res) {
  try { return ok(res, "Foto de perfil actualizada.", await updateUserProfileImage(req.params.id, req.body)); }
  catch (error) { return fail(res, error.message, 500); }
}

export async function putPermissions(req, res) {
  try { return ok(res, "Permisos actualizados exitosamente.", await savePermissions(req.params.id, req.body.permissions || [])); }
  catch (error) { return fail(res, error.message, 500); }
}

export async function sendUserEmail(req, res) {
  try { return ok(res, "Correo registrado exitosamente.", await sendEmailToUser(req.params.id, req.body)); }
  catch (error) { return fail(res, error.message, 500); }
}

export async function validateMasterKey(req, res) {
  try {
    return ok(res, "Clave maestra validada.", await validateMasterKeyForUser({
      user_id: req.user?.id,
      email: req.user?.email,
      master_key: req.body?.master_key
    }));
  } catch (error) {
    return fail(res, error.message, 403);
  }
}
