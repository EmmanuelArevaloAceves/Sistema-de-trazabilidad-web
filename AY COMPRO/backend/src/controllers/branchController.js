import { ok, fail } from "../utils/respond.js";
import { clearBranchInventory, createBranch, deleteBranch, getBranchMetrics, listBranchInventory, listBranchInventoryMatch, listBranches, updateBranch } from "../services/branchService.js";

export async function getBranches(req, res) {
  try {
    const data = await listBranches({ includeInactive: String(req.query.include_inactive || "") === "1" });
    return ok(res, "Sucursales cargadas exitosamente.", data);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function getBranchInventory(req, res) {
  try {
    const data = await listBranchInventory(Number(req.params.id));
    return ok(res, "Inventario de sucursal cargado exitosamente.", data);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function getBranchInventoryMatch(req, res) {
  try {
    const data = await listBranchInventoryMatch(Number(req.params.id), req.query);
    return ok(res, "Match de inventario cargado exitosamente.", data);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function deleteBranchInventory(req, res) {
  try {
    const data = await clearBranchInventory(Number(req.params.id));
    return ok(res, "Inventario de sucursal limpiado exitosamente.", data);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function getBranchesMetrics(req, res) {
  try {
    const data = await getBranchMetrics({ days: req.query.days });
    return ok(res, "Métricas de sucursales cargadas exitosamente.", data);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function postBranch(req, res) {
  try {
    const data = await createBranch(req.body);
    return ok(res, "Sucursal creada exitosamente.", data, 201);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function patchBranch(req, res) {
  try {
    const data = await updateBranch(Number(req.params.id), req.body);
    return ok(res, "Sucursal actualizada exitosamente.", data);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}

export async function removeBranch(req, res) {
  try {
    const data = await deleteBranch(Number(req.params.id));
    return ok(res, "Sucursal desactivada exitosamente.", data);
  } catch (error) {
    return fail(res, error.message, 500);
  }
}
