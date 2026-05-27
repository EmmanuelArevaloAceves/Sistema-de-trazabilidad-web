import { pool } from "../db.js";
import { ensurePwaNotificationTables } from "./pwaNotificationService.js";
import { ensureOfflineBranchSyncTables } from "./offlineSyncService.js";

export async function ensureV13Tables() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS app_meta (
        id INT AUTO_INCREMENT PRIMARY KEY,
        meta_key VARCHAR(120) NOT NULL UNIQUE,
        meta_value TEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    await ensurePasswordResetTables();
    await ensurePwaNotificationTables();

    await pool.query(`
      CREATE TABLE IF NOT EXISTS user_sessions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NULL,
        token VARCHAR(255) NOT NULL,
        expires_at DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_user_sessions_token (token)
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS shopify_sync_jobs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        sync_type VARCHAR(50) NOT NULL DEFAULT 'inventory',
        schedule_type VARCHAR(50) NOT NULL DEFAULT 'manual',
        schedule_time VARCHAR(20) NULL,
        schedule_day VARCHAR(20) NULL,
        enabled TINYINT(1) NOT NULL DEFAULT 0,
        last_run_at DATETIME NULL,
        next_run_at DATETIME NULL,
        status VARCHAR(50) NOT NULL DEFAULT 'pending',
        notes TEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS shopify_sync_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        job_id INT NULL,
        status VARCHAR(50) NOT NULL DEFAULT 'pending',
        message TEXT NULL,
        payload LONGTEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await ensureCategoryLevel5Tables();
    await ensureProductVariationWholesalePriceColumn();
    await ensureOptionalPaymentAccountColumns();
    await ensureFinanceTables();
    await ensureAccountLogoLibraryTable();
    await ensureFinanceCardLibraryTable();
    await ensureBillingProfilesCifStorage();
    await ensureShippingCatalogTables();
    await ensureShopifyV159Tables();
    await ensureBranchTables();
    await ensureOrderPaymentProofsTable();
    await ensureOfflineBranchSyncTables();
    console.log("Tablas V13 preparadas correctamente");
  } catch (error) {
    console.error("No se pudieron preparar tablas V13:", error);
  }
}

async function ignoreDuplicateColumn(promise, label) {
  try {
    await promise;
  } catch (error) {
    const msg = String(error?.message || '').toLowerCase();
    if (!msg.includes('duplicate column') && !msg.includes('check that column/key exists')) {
      console.warn(label, error.message);
    }
  }
}

async function ensurePasswordResetTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS password_resets (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NULL,
      email VARCHAR(180) NOT NULL,
      token VARCHAR(255) NOT NULL,
      reset_url TEXT NULL,
      ip_address VARCHAR(80) NULL,
      user_agent TEXT NULL,
      email_sent TINYINT(1) NOT NULL DEFAULT 0,
      email_status VARCHAR(40) NOT NULL DEFAULT 'PENDIENTE',
      email_error TEXT NULL,
      expires_at DATETIME NOT NULL,
      used_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_password_resets_email (email),
      INDEX idx_password_resets_token (token),
      INDEX idx_password_resets_user (user_id),
      INDEX idx_password_resets_used (used_at)
    )
  `);

  const resetColumns = [
    ['reset_url', 'TEXT NULL AFTER token'],
    ['ip_address', 'VARCHAR(80) NULL AFTER reset_url'],
    ['user_agent', 'TEXT NULL AFTER ip_address'],
    ['email_sent', "TINYINT(1) NOT NULL DEFAULT 0 AFTER user_agent"],
    ['email_status', "VARCHAR(40) NOT NULL DEFAULT 'PENDIENTE' AFTER email_sent"],
    ['email_error', 'TEXT NULL AFTER email_status']
  ];
  for (const [column, definition] of resetColumns) {
    await ignoreDuplicateColumn(
      pool.query(`ALTER TABLE password_resets ADD COLUMN ${column} ${definition}`),
      `No se pudo asegurar columna ${column} en password_resets:`
    );
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      token VARCHAR(160) NOT NULL UNIQUE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      expires_at DATETIME NOT NULL,
      used_at DATETIME NULL,
      INDEX idx_password_reset_token (token)
    )
  `);

  await ignoreDuplicateColumn(
    pool.query(`ALTER TABLE app_users ADD COLUMN password_changed_at DATETIME NULL AFTER password_text`),
    'No se pudo asegurar columna password_changed_at en app_users:'
  );
  await ignoreDuplicateColumn(
    pool.query(`ALTER TABLE app_users ADD COLUMN last_password_reset_at DATETIME NULL AFTER password_changed_at`),
    'No se pudo asegurar columna last_password_reset_at en app_users:'
  );
  await ignoreDuplicateColumn(
    pool.query(`ALTER TABLE app_users ADD COLUMN image_url VARCHAR(255) NULL AFTER phone`),
    'No se pudo asegurar columna image_url en app_users:'
  );
}

async function ensureOrderPaymentProofsTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS order_payment_proofs (
      id INT AUTO_INCREMENT PRIMARY KEY,
      order_id INT NOT NULL,
      proof_url VARCHAR(255) NOT NULL,
      original_name VARCHAR(255) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_order_payment_proofs_order (order_id)
    )
  `);
}

async function ensureProductVariationWholesalePriceColumn() {
  try {
    await pool.query(`ALTER TABLE product_variations ADD COLUMN wholesale_price DECIMAL(10,2) NULL AFTER price`);
  } catch (error) {
    const msg = String(error?.message || '').toLowerCase();
    if (!msg.includes('duplicate column') && !msg.includes('check that column/key exists')) {
      console.warn('No se pudo asegurar columna wholesale_price en product_variations:', error.message);
    }
  }
}

async function ensureCategoryLevel5Tables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS subsubsubsubcategories (
      id INT AUTO_INCREMENT PRIMARY KEY,
      subsubsubcategory_id INT NULL,
      name VARCHAR(120) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_subsubsubsub_parent (subsubsubcategory_id),
      INDEX idx_subsubsubsub_name (name)
    )
  `);

  const productColumns = [
    ['subsubsubsubcategory_id', 'INT NULL AFTER subsubsubcategory_id']
  ];
  for (const [column, definition] of productColumns) {
    try {
      await pool.query(`ALTER TABLE products ADD COLUMN ${column} ${definition}`);
    } catch (error) {
      const msg = String(error?.message || '').toLowerCase();
      if (!msg.includes('duplicate column') && !msg.includes('check that column/key exists') && !msg.includes("doesn't exist")) {
        console.warn(`No se pudo asegurar columna ${column} en products:`, error.message);
      }
    }
  }
}

async function ensureBranchTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS branches (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(180) NOT NULL UNIQUE,
      description TEXT NULL,
      location_text TEXT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_branches_active (is_active),
      INDEX idx_branches_name (name)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS branch_inventory (
      id INT AUTO_INCREMENT PRIMARY KEY,
      branch_id INT NOT NULL,
      variation_id INT NOT NULL,
      qty INT NOT NULL DEFAULT 0,
      last_order_id INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_branch_variation (branch_id, variation_id),
      INDEX idx_branch_inventory_branch (branch_id),
      INDEX idx_branch_inventory_variation (variation_id)
    )
  `);

  const orderColumns = [
    ["branch_id", "INT NULL AFTER payment_account_id"],
    ["branch_inventory_synced", "TINYINT(1) NOT NULL DEFAULT 0 AFTER master_override"]
  ];
  for (const [column, definition] of orderColumns) {
    try {
      await pool.query(`ALTER TABLE orders ADD COLUMN ${column} ${definition}`);
    } catch (error) {
      const msg = String(error?.message || '').toLowerCase();
      if (!msg.includes('duplicate column') && !msg.includes('check that column/key exists') && !msg.includes("doesn't exist")) {
        console.warn(`No se pudo asegurar columna ${column} en orders:`, error.message);
      }
    }
  }

  try {
    await pool.query(`
      ALTER TABLE orders
      MODIFY order_type ENUM('EXTERNAL','INTERNAL','SUCURSAL') NOT NULL DEFAULT 'EXTERNAL'
    `);
  } catch (error) {
    console.warn('No se pudo asegurar ENUM order_type con SUCURSAL:', error.message);
  }

  try {
    await pool.query(`
      ALTER TABLE orders
      MODIFY status ENUM('PENDIENTE','CONFIRMADO','PROCESANDO','SHOPIFY','EN_CAMINO','ENTREGADO','DEVUELTO','CANCELADO','SUCURSAL','INCIDENCIA','PAGADO') NOT NULL DEFAULT 'PENDIENTE'
    `);
  } catch (error) {
    console.warn('No se pudo asegurar ENUM status con SUCURSAL/INCIDENCIA/PAGADO:', error.message);
  }

  const enviaColumns = [
    ["envia_tracking_number", "VARCHAR(120) NULL AFTER notes"],
    ["envia_label_url", "TEXT NULL AFTER envia_tracking_number"],
    ["envia_track_url", "TEXT NULL AFTER envia_label_url"],
    ["envia_status", "VARCHAR(80) NULL AFTER envia_track_url"],
    ["envia_shipment_id", "VARCHAR(120) NULL AFTER envia_status"],
    ["envia_folio", "VARCHAR(120) NULL AFTER envia_shipment_id"],
    ["envia_carrier", "VARCHAR(120) NULL AFTER envia_folio"],
    ["envia_service", "VARCHAR(120) NULL AFTER envia_carrier"],
    ["envia_cost", "DECIMAL(10,2) NULL AFTER envia_service"],
    ["envia_currency", "VARCHAR(20) NULL AFTER envia_cost"],
    ["envia_current_balance", "DECIMAL(10,2) NULL AFTER envia_currency"],
    ["envia_weight_kg", "DECIMAL(10,3) NULL AFTER envia_current_balance"],
    ["envia_raw_response", "LONGTEXT NULL AFTER envia_weight_kg"]
  ];
  for (const [column, definition] of enviaColumns) {
    try { await pool.query(`ALTER TABLE orders ADD COLUMN ${column} ${definition}`); }
    catch (error) {
      const msg = String(error?.message || '').toLowerCase();
      if (!msg.includes('duplicate column') && !msg.includes('check that column/key exists')) {
        console.warn(`No se pudo asegurar columna ${column} en orders:`, error.message);
      }
    }
  }

  const shopifyOrderColumns = [
    ["shopify_order_id", "VARCHAR(120) NULL AFTER account_reference"],
    ["shopify_order_number", "VARCHAR(120) NULL AFTER shopify_order_id"],
    ["shopify_order_name", "VARCHAR(120) NULL AFTER shopify_order_number"],
    ["shopify_financial_status", "VARCHAR(80) NULL AFTER shopify_order_name"],
    ["shopify_fulfillment_status", "VARCHAR(80) NULL AFTER shopify_financial_status"],
    ["shopify_order_url", "TEXT NULL AFTER shopify_fulfillment_status"],
    ["shopify_gateway", "VARCHAR(160) NULL AFTER shopify_order_url"],
    ["shopify_raw_order", "LONGTEXT NULL AFTER shopify_gateway"]
  ];
  for (const [column, definition] of shopifyOrderColumns) {
    try { await pool.query(`ALTER TABLE orders ADD COLUMN ${column} ${definition}`); }
    catch (error) {
      const msg = String(error?.message || '').toLowerCase();
      if (!msg.includes('duplicate column') && !msg.includes('check that column/key exists')) {
        console.warn(`No se pudo asegurar columna ${column} en orders:`, error.message);
      }
    }
  }
  try { await pool.query(`CREATE INDEX idx_orders_shopify_order_id ON orders (shopify_order_id)`); }
  catch (error) { const msg=String(error?.message||'').toLowerCase(); if(!msg.includes('duplicate')&&!msg.includes('exists')) console.warn('No se pudo crear índice Shopify en orders:', error.message); }
}


async function ensureAccountLogoLibraryTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS account_logo_library (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(180) NOT NULL,
      bank_name VARCHAR(180) NULL,
      image_url VARCHAR(255) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_account_logo_library_name (name),
      INDEX idx_account_logo_library_bank_name (bank_name)
    )
  `);
  const columns = [
    ['bank_name', 'VARCHAR(180) NULL AFTER name'],
    ['image_url', 'VARCHAR(255) NULL AFTER bank_name']
  ];
  for (const [column, definition] of columns) {
    try {
      await pool.query(`ALTER TABLE account_logo_library ADD COLUMN ${column} ${definition}`);
    } catch (error) {
      const msg = String(error?.message || '').toLowerCase();
      if (!msg.includes('duplicate column') && !msg.includes('check that column/key exists')) {
        console.warn(`No se pudo asegurar columna ${column} en account_logo_library:`, error.message);
      }
    }
  }
}


async function ensureFinanceCardLibraryTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS finance_card_library (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(180) NOT NULL,
      brand_name VARCHAR(180) NULL,
      image_url VARCHAR(255) NULL,
      notes TEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_finance_card_library_name (name),
      INDEX idx_finance_card_library_brand (brand_name)
    )
  `);
  const columns = [
    ['brand_name', 'VARCHAR(180) NULL AFTER name'],
    ['image_url', 'VARCHAR(255) NULL AFTER brand_name'],
    ['notes', 'TEXT NULL AFTER image_url']
  ];
  for (const [column, definition] of columns) {
    try {
      await pool.query(`ALTER TABLE finance_card_library ADD COLUMN ${column} ${definition}`);
    } catch (error) {
      const msg = String(error?.message || '').toLowerCase();
      if (!msg.includes('duplicate column') && !msg.includes('check that column/key exists')) {
        console.warn(`No se pudo asegurar columna ${column} en finance_card_library:`, error.message);
      }
    }
  }
}


async function ensureBillingProfilesCifStorage() {
  const columns = [
    ["cif_pdf_url", "TEXT NULL AFTER phone"],
    ["cif_pdf_name", "VARCHAR(255) NULL AFTER cif_pdf_url"]
  ];
  for (const [column, definition] of columns) {
    try {
      await pool.query(`ALTER TABLE billing_profiles ADD COLUMN ${column} ${definition}`);
    } catch (error) {
      const msg = String(error?.message || '').toLowerCase();
      if (!msg.includes('duplicate column') && !msg.includes('check that column/key exists') && !msg.includes("doesn't exist")) {
        console.warn(`No se pudo asegurar columna ${column} en billing_profiles:`, error.message);
      }
    }
  }
}

async function ensureShippingCatalogTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS shipping_logo_library (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(180) NOT NULL,
      carrier_name VARCHAR(180) NULL,
      image_url VARCHAR(255) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_shipping_logo_library_name (name),
      INDEX idx_shipping_logo_library_carrier (carrier_name)
    )
  `);
  const shippingColumns = [
    ['provider_type', 'VARCHAR(180) NULL AFTER name'],
    ['description', 'TEXT NULL AFTER provider_type'],
    ['logo_url', 'VARCHAR(255) NULL AFTER description']
  ];
  for (const [column, definition] of shippingColumns) {
    try {
      await pool.query(`ALTER TABLE shipping_methods ADD COLUMN ${column} ${definition}`);
    } catch (error) {
      const msg = String(error?.message || '').toLowerCase();
      if (!msg.includes('duplicate column') && !msg.includes('check that column/key exists') && !msg.includes("doesn't exist")) {
        console.warn(`No se pudo asegurar columna ${column} en shipping_methods:`, error.message);
      }
    }
  }
}

async function ensureShopifyV159Tables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS shopify_sync_schedules (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(160) NOT NULL DEFAULT 'Sincronización Shopify',
      frequency ENUM('DAILY','WEEKLY','MONTHLY') NOT NULL DEFAULT 'DAILY',
      weekday TINYINT NULL,
      month_day TINYINT NULL,
      scheduled_time TIME NOT NULL DEFAULT '02:00:00',
      sync_mode ENUM('REPLACE_INVENTORY','UPDATE_INVENTORY') NOT NULL DEFAULT 'REPLACE_INVENTORY',
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      last_run_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS shopify_sync_runs (
      id INT AUTO_INCREMENT PRIMARY KEY,
      schedule_id INT NULL,
      triggered_by VARCHAR(40) NOT NULL DEFAULT 'MANUAL',
      status VARCHAR(60) NOT NULL DEFAULT 'PENDIENTE',
      message TEXT NULL,
      payload_json LONGTEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS shopify_order_imports (
      id INT AUTO_INCREMENT PRIMARY KEY,
      shopify_order_id VARCHAR(120) NULL,
      shopify_order_name VARCHAR(120) NULL,
      local_order_id INT NULL,
      status VARCHAR(60) NOT NULL DEFAULT 'PENDIENTE_MAPEO',
      message TEXT NULL,
      payload_json LONGTEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_shopify_order_id (shopify_order_id),
      INDEX idx_shopify_order_imports_local (local_order_id)
    )
  `);
  const shopifyImportColumns = [
    ['shopify_order_name', 'VARCHAR(120) NULL AFTER shopify_order_id'],
    ['message', 'TEXT NULL AFTER status'],
    ['updated_at', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at']
  ];
  for (const [column, definition] of shopifyImportColumns) {
    try { await pool.query(`ALTER TABLE shopify_order_imports ADD COLUMN ${column} ${definition}`); }
    catch (error) { const msg=String(error?.message||'').toLowerCase(); if(!msg.includes('duplicate column')&&!msg.includes('check that column/key exists')) console.warn(`No se pudo asegurar columna ${column} en shopify_order_imports:`, error.message); }
  }
  try { await pool.query(`CREATE UNIQUE INDEX uniq_shopify_order_id ON shopify_order_imports (shopify_order_id)`); }
  catch (error) { const msg=String(error?.message||'').toLowerCase(); if(!msg.includes('duplicate')&&!msg.includes('exists')) console.warn('No se pudo crear índice uniq_shopify_order_id:', error.message); }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS shopify_variant_sync_state (
      variation_id INT NOT NULL PRIMARY KEY,
      product_id INT NULL,
      shopify_product_id BIGINT NULL,
      shopify_variant_id BIGINT NULL,
      shopify_inventory_item_id BIGINT NULL,
      sku VARCHAR(180) NULL,
      option1 VARCHAR(255) NULL,
      last_synced_at DATETIME NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_shopify_variant_id (shopify_variant_id),
      INDEX idx_shopify_variant_sku (sku),
      INDEX idx_shopify_variant_product (shopify_product_id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS shopify_product_sync_state (
      product_id INT NOT NULL PRIMARY KEY,
      shopify_product_id BIGINT NULL,
      shopify_handle VARCHAR(255) NULL,
      details_hash VARCHAR(80) NULL,
      price_hash VARCHAR(80) NULL,
      category_hash VARCHAR(80) NULL,
      stock_hash VARCHAR(80) NULL,
      image_hash VARCHAR(80) NULL,
      last_action VARCHAR(80) NULL,
      last_synced_at DATETIME NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_shopify_state_handle (shopify_handle),
      INDEX idx_shopify_state_shopify_id (shopify_product_id)
    )
  `);
  await ensureShopifyStateColumns();
}

async function ensureOptionalPaymentAccountColumns() {
  const definitions = [
    ["account_holder", "VARCHAR(180) NULL AFTER name"],
    ["is_active", "TINYINT(1) NOT NULL DEFAULT 1 AFTER account_holder"],
    ["logo_url", "VARCHAR(255) NULL AFTER bank_name"],
    ["render_image_url", "VARCHAR(255) NULL AFTER logo_url"],
    ["card_brand", "VARCHAR(40) NULL AFTER render_image_url"],
    ["card_last4", "VARCHAR(10) NULL AFTER card_brand"],
    ["account_reference", "VARCHAR(255) NULL AFTER clabe"],
    ["card_image_url", "VARCHAR(255) NULL AFTER render_image_url"],
    ["is_credit", "TINYINT(1) NOT NULL DEFAULT 0 AFTER account_reference"],
    ["credit_limit", "DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER is_credit"],
    ["current_period_start", "DATE NULL AFTER credit_limit"],
    ["current_period_end", "DATE NULL AFTER current_period_start"],
    ["payment_due_date", "DATE NULL AFTER current_period_end"],
    ["cutoff_day", "INT NULL AFTER payment_due_date"],
    ["payment_grace_days", "INT NULL AFTER cutoff_day"],
    ["minimum_payment_rate", "DECIMAL(8,4) NOT NULL DEFAULT 5.0000 AFTER payment_grace_days"],
    ["minimum_payment_fixed", "DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER minimum_payment_rate"],
    ["finance_notes", "TEXT NULL AFTER minimum_payment_fixed"],
    ["billing_profile_id", "INT NULL AFTER finance_notes"]
  ];
  for (const [column, definition] of definitions) {
    try {
      await pool.query(`ALTER TABLE payment_accounts ADD COLUMN ${column} ${definition}`);
    } catch (error) {
      const msg = String(error?.message || '').toLowerCase();
      if (!msg.includes('duplicate column') && !msg.includes('check that column/key exists') && !msg.includes("doesn't exist")) {
        console.warn(`No se pudo asegurar columna ${column} en payment_accounts:`, error.message);
      }
    }
  }
}



async function ensureFinanceTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS payment_account_expenses (
      id INT AUTO_INCREMENT PRIMARY KEY,
      payment_account_id INT NOT NULL,
      name VARCHAR(180) NOT NULL,
      description TEXT NULL,
      amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      is_invoiced TINYINT(1) NOT NULL DEFAULT 0,
      expense_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      posted_date DATE NULL,
      billing_cycle_id INT NULL,
      expense_type VARCHAR(40) NOT NULL DEFAULT 'purchase',
      transfer_to_payment_account_id INT NULL,
      transfer_payment_id INT NULL,
      is_internal_transfer TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_pae_account_date (payment_account_id, expense_date),
      INDEX idx_pae_billing_cycle (billing_cycle_id),
      INDEX idx_pae_internal_transfer (is_internal_transfer, transfer_to_payment_account_id),
      CONSTRAINT fk_pae_payment_account FOREIGN KEY (payment_account_id) REFERENCES payment_accounts(id) ON DELETE CASCADE
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS payment_account_fixed_expenses (
      id INT AUTO_INCREMENT PRIMARY KEY,
      payment_account_id INT NOT NULL,
      name VARCHAR(180) NOT NULL,
      description TEXT NULL,
      amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      is_invoiced TINYINT(1) NOT NULL DEFAULT 0,
      day_of_month INT NULL,
      active TINYINT(1) NOT NULL DEFAULT 1,
      starts_on DATE NULL,
      ends_on DATE NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_pafe_account_active (payment_account_id, active),
      CONSTRAINT fk_pafe_payment_account FOREIGN KEY (payment_account_id) REFERENCES payment_accounts(id) ON DELETE CASCADE
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS payment_account_payments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      payment_account_id INT NOT NULL,
      billing_cycle_id INT NULL,
      name VARCHAR(180) NOT NULL DEFAULT 'Pago a tarjeta',
      description TEXT NULL,
      amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      payment_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      payment_method VARCHAR(80) NULL,
      payment_kind VARCHAR(40) NOT NULL DEFAULT 'ordinary',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_pap_account_date (payment_account_id, payment_date),
      INDEX idx_pap_billing_cycle (billing_cycle_id),
      CONSTRAINT fk_pap_payment_account FOREIGN KEY (payment_account_id) REFERENCES payment_accounts(id) ON DELETE CASCADE
    )
  `);



  await pool.query(`
    CREATE TABLE IF NOT EXISTS payment_account_transfers (
      id INT AUTO_INCREMENT PRIMARY KEY,
      from_payment_account_id INT NOT NULL,
      to_payment_account_id INT NOT NULL,
      expense_id INT NULL,
      payment_id INT NULL,
      amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      transfer_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      description TEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_pat_from_date (from_payment_account_id, transfer_date),
      INDEX idx_pat_to_date (to_payment_account_id, transfer_date),
      INDEX idx_pat_expense (expense_id),
      INDEX idx_pat_payment (payment_id),
      CONSTRAINT fk_pat_from_payment_account FOREIGN KEY (from_payment_account_id) REFERENCES payment_accounts(id) ON DELETE CASCADE,
      CONSTRAINT fk_pat_to_payment_account FOREIGN KEY (to_payment_account_id) REFERENCES payment_accounts(id) ON DELETE CASCADE
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS payment_account_cycle_adjustments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      payment_account_id INT NOT NULL,
      cycle_cutoff_date DATE NOT NULL,
      adjustment_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      name VARCHAR(180) NOT NULL DEFAULT 'Ajuste de corte',
      description TEXT NULL,
      amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      affects_statement_balance TINYINT(1) NOT NULL DEFAULT 1,
      affects_current_balance TINYINT(1) NOT NULL DEFAULT 0,
      adjustment_type VARCHAR(40) NOT NULL DEFAULT 'statement_only',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_paca_account_cutoff (payment_account_id, cycle_cutoff_date),
      INDEX idx_paca_adjustment_date (payment_account_id, adjustment_date),
      CONSTRAINT fk_paca_payment_account FOREIGN KEY (payment_account_id) REFERENCES payment_accounts(id) ON DELETE CASCADE
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS payment_account_billing_cycles (
      id INT AUTO_INCREMENT PRIMARY KEY,
      payment_account_id INT NOT NULL,
      cycle_start DATE NOT NULL,
      cycle_end DATE NOT NULL,
      cutoff_date DATE NOT NULL,
      payment_due_date DATE NOT NULL,
      previous_balance DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      purchases_total DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      fixed_expenses_total DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      payments_total DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      statement_balance DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      minimum_payment DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      no_interest_payment DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      current_balance DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      available_credit DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      status VARCHAR(30) NOT NULL DEFAULT 'open',
      generated_at DATETIME NULL,
      closed_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_pabc_account_cycle (payment_account_id, cycle_start, cycle_end),
      INDEX idx_pabc_account_cutoff (payment_account_id, cutoff_date),
      CONSTRAINT fk_pabc_payment_account FOREIGN KEY (payment_account_id) REFERENCES payment_accounts(id) ON DELETE CASCADE
    )
  `);

  await ensureFinanceOptionalColumns();
}

async function ensureFinanceOptionalColumns() {
  const patches = [
    ['payment_account_expenses', 'posted_date', 'DATE NULL AFTER expense_date'],
    ['payment_account_expenses', 'billing_cycle_id', 'INT NULL AFTER posted_date'],
    ['payment_account_expenses', 'expense_type', "VARCHAR(40) NOT NULL DEFAULT 'purchase' AFTER billing_cycle_id"],
    ['payment_account_expenses', 'transfer_to_payment_account_id', 'INT NULL AFTER expense_type'],
    ['payment_account_expenses', 'transfer_payment_id', 'INT NULL AFTER transfer_to_payment_account_id'],
    ['payment_account_expenses', 'is_internal_transfer', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER transfer_payment_id'],
    ['payment_account_fixed_expenses', 'starts_on', 'DATE NULL AFTER active'],
    ['payment_account_fixed_expenses', 'ends_on', 'DATE NULL AFTER starts_on'],
    ['payment_account_payments', 'billing_cycle_id', 'INT NULL AFTER payment_account_id'],
    ['payment_account_payments', 'payment_kind', "VARCHAR(40) NOT NULL DEFAULT 'ordinary' AFTER payment_method"],
    ['payment_account_cycle_adjustments', 'adjustment_type', "VARCHAR(40) NOT NULL DEFAULT 'statement_only' AFTER affects_current_balance"],
    ['payment_account_cycle_adjustments', 'affects_statement_balance', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER amount'],
    ['payment_account_cycle_adjustments', 'affects_current_balance', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER affects_statement_balance']
  ];
  for (const [table, column, definition] of patches) {
    try {
      await pool.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    } catch (error) {
      const msg = String(error?.message || '').toLowerCase();
      if (!msg.includes('duplicate column') && !msg.includes('check that column/key exists') && !msg.includes("doesn't exist")) {
        console.warn(`No se pudo asegurar columna ${column} en ${table}:`, error.message);
      }
    }
  }
}

async function ensureShopifyStateColumns() {
  try {
    await pool.query(`ALTER TABLE shopify_product_sync_state ADD COLUMN shopify_status VARCHAR(20) NULL AFTER shopify_handle`);
  } catch (error) {
    const msg = String(error?.message || '').toLowerCase();
    if (!msg.includes('duplicate column') && !msg.includes('check that column/key exists') && !msg.includes("doesn't exist")) {
      console.warn('No se pudo asegurar columna shopify_status:', error.message);
    }
  }
}
