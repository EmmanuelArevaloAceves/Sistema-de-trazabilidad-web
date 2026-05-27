import { query } from '../db.js';
import { notifyUsersForMovement } from './userService.js';

export async function logMovement({ movement_type='SISTEMA', action, entity_table=null, entity_id=null, user_name='Administrador', detail=null }) {
  const result = await query(`INSERT INTO movements (movement_type, action, entity_table, entity_id, user_name, detail) VALUES (:movement_type,:action,:entity_table,:entity_id,:user_name,:detail)`, { movement_type, action, entity_table, entity_id, user_name, detail });
  try {
    await notifyUsersForMovement({ id: result.insertId, movement_type, action, entity_table, entity_id, user_name, detail });
  } catch (_error) {
    // La notificación por correo no debe bloquear el movimiento principal.
  }
}

export async function listMovements(filters={}) {
  const where=[]; const p={};
  if(filters.type){ where.push('movement_type = :type'); p.type=filters.type; }
  if(filters.search){ where.push('(action LIKE :s OR user_name LIKE :s OR detail LIKE :s OR entity_table LIKE :s)'); p.s=`%${filters.search}%`; }
  if(filters.date_from){ where.push('DATE(created_at) >= :date_from'); p.date_from=filters.date_from; }
  if(filters.date_to){ where.push('DATE(created_at) <= :date_to'); p.date_to=filters.date_to; }
  return query(`SELECT * FROM movements ${where.length?'WHERE '+where.join(' AND '):''} ORDER BY id DESC LIMIT 300`, p);
}
