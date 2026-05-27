import { ok, fail } from '../utils/respond.js';
import { listMovements } from '../services/movementService.js';

export async function getMovements(req,res){
  try { return ok(res,'Movimientos cargados exitosamente.', await listMovements(req.query)); }
  catch(error){ return fail(res,error.message,500); }
}
