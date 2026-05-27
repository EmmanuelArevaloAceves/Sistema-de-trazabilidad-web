import mysql from "mysql2/promise";
import { config } from "./config.js";

console.log("Railway DB config usada:", {
  host: config.db.host,
  port: config.db.port,
  database: config.db.database,
  user: config.db.user,
});

export const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,

  // IMPORTANTE:
  // Permite usar consultas con :id, :sku, :orderId, etc.
  namedPlaceholders: true
});

export async function query(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

export async function execute(sql, params = []) {
  const [result] = await pool.execute(sql, params);
  return result;
}