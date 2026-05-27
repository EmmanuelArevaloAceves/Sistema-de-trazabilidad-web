import { query } from "../db.js";


async function columnExists(tableName, columnName) {
  const rows = await query(`
    SELECT COLUMN_NAME
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :tableName AND COLUMN_NAME = :columnName
    LIMIT 1
  `, { tableName, columnName });
  return Boolean(rows && rows.length);
}

async function indexExists(tableName, indexName) {
  const rows = await query(`
    SELECT INDEX_NAME
    FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :tableName AND INDEX_NAME = :indexName
    LIMIT 1
  `, { tableName, indexName });
  return Boolean(rows && rows.length);
}

let categorySizeHierarchyReady = false;
async function ensureCategorySizeRuleHierarchySchema() {
  if (categorySizeHierarchyReady) return;
  const cols = [
    ['subcategory_id', 'INT NULL AFTER category_id'],
    ['subsubcategory_id', 'INT NULL AFTER subcategory_id'],
    ['subsubsubcategory_id', 'INT NULL AFTER subsubcategory_id'],
    ['subsubsubsubcategory_id', 'INT NULL AFTER subsubsubcategory_id']
  ];
  for (const [name, definition] of cols) {
    try {
      if (!(await columnExists('category_size_rules', name))) {
        await query(`ALTER TABLE category_size_rules ADD COLUMN ${name} ${definition}`);
      }
    } catch (_) {}
  }
  try {
    if (await indexExists('category_size_rules', 'uq_category_size_rule')) {
      await query('ALTER TABLE category_size_rules DROP INDEX uq_category_size_rule');
    }
  } catch (_) {}
  try {
    if (!(await indexExists('category_size_rules', 'idx_category_size_rule_branch'))) {
      await query(`CREATE INDEX idx_category_size_rule_branch ON category_size_rules (category_id, subcategory_id, subsubcategory_id, subsubsubcategory_id, subsubsubsubcategory_id)`);
    }
  } catch (_) {}
  try {
    if (!(await indexExists('category_size_rules', 'idx_category_size_rule_size'))) {
      await query(`CREATE INDEX idx_category_size_rule_size ON category_size_rules (size_id, sub_size_id)`);
    }
  } catch (_) {}
  categorySizeHierarchyReady = true;
}


let categoryAutoRuleReady = false;
async function ensureCategoryAutoRuleSchema() {
  if (categoryAutoRuleReady) return;
  await query(`CREATE TABLE IF NOT EXISTS category_auto_rules (
    id INT AUTO_INCREMENT PRIMARY KEY,
    category_id INT NOT NULL,
    subcategory_id INT NULL,
    subsubcategory_id INT NULL,
    subsubsubcategory_id INT NULL,
    subsubsubsubcategory_id INT NULL,
    identifier VARCHAR(120) NOT NULL,
    base_price DECIMAL(10,2) NULL,
    discount_price DECIMAL(10,2) NULL,
    wholesale_price DECIMAL(10,2) NULL,
    description TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_category_auto_branch (category_id, subcategory_id, subsubcategory_id, subsubsubcategory_id, subsubsubsubcategory_id),
    INDEX idx_category_auto_identifier (identifier)
  )`);
  categoryAutoRuleReady = true;
}

function intOrNull(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function branchParams(input = {}) {
  return {
    category_id: intOrNull(input.category_id),
    subcategory_id: intOrNull(input.subcategory_id),
    subsubcategory_id: intOrNull(input.subsubcategory_id),
    subsubsubcategory_id: intOrNull(input.subsubsubcategory_id),
    subsubsubsubcategory_id: intOrNull(input.subsubsubsubcategory_id)
  };
}

function branchWhere(alias = 'csr') {
  return `
    ${alias}.category_id <=> :category_id AND
    ${alias}.subcategory_id <=> :subcategory_id AND
    ${alias}.subsubcategory_id <=> :subsubcategory_id AND
    ${alias}.subsubsubcategory_id <=> :subsubsubcategory_id AND
    ${alias}.subsubsubsubcategory_id <=> :subsubsubsubcategory_id
  `;
}

function branchLabelSql() {
  return `TRIM(BOTH ' · ' FROM CONCAT_WS(' · ', c.name, sc.name, ssc.name, sssc.name, ssssc.name))`;
}

export async function getCatalogs() {
  await ensureCategorySizeRuleHierarchySchema();
  await ensureCategoryAutoRuleSchema();
  const [categories, subcategories, subsubcategories, subsubsubcategories, subsubsubsubcategories, colors, sizeTags, sizes, subSizes, categorySizeRules, categoryAutoRules, shippingMethods, paymentAccounts, accountLogoLibrary, financeCardLibrary, shippingLogoLibrary, customers, drivers, billingProfiles, brands] = await Promise.all([
    query("SELECT * FROM categories ORDER BY name"),
    query("SELECT * FROM subcategories ORDER BY name"),
    query("SELECT * FROM subsubcategories ORDER BY name"),
    query("SELECT * FROM subsubsubcategories ORDER BY name"),
    query("SELECT * FROM subsubsubsubcategories ORDER BY name"),
    query("SELECT * FROM colors ORDER BY name"),
    query("SELECT * FROM size_tags ORDER BY name"),
    query("SELECT * FROM sizes ORDER BY name"),
    query("SELECT * FROM sub_sizes ORDER BY name"),
    query(`SELECT csr.*, c.name AS category_name, sc.name AS subcategory_name, ssc.name AS subsubcategory_name,
                  sssc.name AS subsubsubcategory_name, ssssc.name AS subsubsubsubcategory_name,
                  ${branchLabelSql()} AS branch_name,
                  s.name AS size_name, ss.name AS sub_size_name
           FROM category_size_rules csr
           JOIN categories c ON c.id = csr.category_id
           LEFT JOIN subcategories sc ON sc.id = csr.subcategory_id
           LEFT JOIN subsubcategories ssc ON ssc.id = csr.subsubcategory_id
           LEFT JOIN subsubsubcategories sssc ON sssc.id = csr.subsubsubcategory_id
           LEFT JOIN subsubsubsubcategories ssssc ON ssssc.id = csr.subsubsubsubcategory_id
           JOIN sizes s ON s.id = csr.size_id
           LEFT JOIN sub_sizes ss ON ss.id = csr.sub_size_id
           ORDER BY c.name, sc.name, ssc.name, sssc.name, ssssc.name, s.name, ss.name`),
    query(`SELECT car.*, c.name AS category_name, sc.name AS subcategory_name, ssc.name AS subsubcategory_name,
                  sssc.name AS subsubsubcategory_name, ssssc.name AS subsubsubsubcategory_name,
                  TRIM(BOTH ' · ' FROM CONCAT_WS(' · ', c.name, sc.name, ssc.name, sssc.name, ssssc.name)) AS branch_name
           FROM category_auto_rules car
           JOIN categories c ON c.id = car.category_id
           LEFT JOIN subcategories sc ON sc.id = car.subcategory_id
           LEFT JOIN subsubcategories ssc ON ssc.id = car.subsubcategory_id
           LEFT JOIN subsubsubcategories sssc ON sssc.id = car.subsubsubcategory_id
           LEFT JOIN subsubsubsubcategories ssssc ON ssssc.id = car.subsubsubsubcategory_id
           ORDER BY c.name, sc.name, ssc.name, sssc.name, ssssc.name, car.updated_at DESC, car.id DESC, car.identifier`),
    query("SELECT * FROM shipping_methods ORDER BY name"),
    query("SELECT * FROM payment_accounts ORDER BY name"),
    query("SELECT * FROM account_logo_library ORDER BY name"),
    query("SELECT * FROM finance_card_library ORDER BY brand_name, name"),
    query("SELECT * FROM shipping_logo_library ORDER BY carrier_name, name"),
    query("SELECT * FROM customers ORDER BY name"),
    query("SELECT * FROM drivers ORDER BY driver_name"),
    query("SELECT * FROM billing_profiles ORDER BY business_name"),
    query("SELECT * FROM brands ORDER BY name")
  ]);
  return { categories, subcategories, subsubcategories, subsubsubcategories, subsubsubsubcategories, colors, sizeTags, sizes, subSizes, categorySizeRules, categoryAutoRules, shippingMethods, paymentAccounts, accountLogoLibrary, financeCardLibrary, shippingLogoLibrary, customers, drivers, billingProfiles, brands };
}

export async function getCategorySizeRules(filters = {}) {
  await ensureCategorySizeRuleHierarchySchema();
  const b = typeof filters === 'object' ? branchParams(filters) : { category_id: intOrNull(filters), subcategory_id: null, subsubcategory_id: null, subsubsubcategory_id: null, subsubsubsubcategory_id: null };
  const params = { ...b };
  const where = b.category_id ? `WHERE csr.category_id = :category_id` : '';
  return query(`SELECT csr.*, c.name AS category_name, sc.name AS subcategory_name, ssc.name AS subsubcategory_name,
                       sssc.name AS subsubsubcategory_name, ssssc.name AS subsubsubsubcategory_name,
                       ${branchLabelSql()} AS branch_name,
                       s.name AS size_name, ss.name AS sub_size_name
                FROM category_size_rules csr
                JOIN categories c ON c.id = csr.category_id
                LEFT JOIN subcategories sc ON sc.id = csr.subcategory_id
                LEFT JOIN subsubcategories ssc ON ssc.id = csr.subsubcategory_id
                LEFT JOIN subsubsubcategories sssc ON sssc.id = csr.subsubsubcategory_id
                LEFT JOIN subsubsubsubcategories ssssc ON ssssc.id = csr.subsubsubsubcategory_id
                JOIN sizes s ON s.id = csr.size_id
                LEFT JOIN sub_sizes ss ON ss.id = csr.sub_size_id
                ${where}
                ORDER BY c.name, sc.name, ssc.name, sssc.name, ssssc.name, s.name, ss.name`, params);
}

export async function saveCategorySizeRule(payload = {}) {
  await ensureCategorySizeRuleHierarchySchema();
  const b = branchParams(payload);
  const size_id = intOrNull(payload.size_id);
  const sub_size_id = intOrNull(payload.sub_size_id);
  if (!b.category_id || !size_id) throw new Error('Categoría y talla son obligatorias.');
  const existing = await query(`SELECT id FROM category_size_rules csr WHERE ${branchWhere('csr')} AND csr.size_id <=> :size_id AND csr.sub_size_id <=> :sub_size_id LIMIT 1`, { ...b, size_id, sub_size_id });
  if (!existing.length) {
    await query(`INSERT INTO category_size_rules (category_id, subcategory_id, subsubcategory_id, subsubsubcategory_id, subsubsubsubcategory_id, size_id, sub_size_id)
                 VALUES (:category_id, :subcategory_id, :subsubcategory_id, :subsubsubcategory_id, :subsubsubsubcategory_id, :size_id, :sub_size_id)`, { ...b, size_id, sub_size_id });
  }
  return getCategorySizeRules(b);
}

export async function deleteCategorySizeRule(id) {
  await ensureCategorySizeRuleHierarchySchema();
  if (!id) throw new Error('ID requerido.');
  await query('DELETE FROM category_size_rules WHERE id = :id', { id });
}


export async function getCategoryAutoRules(filters = {}) {
  await ensureCategoryAutoRuleSchema();
  const b = typeof filters === 'object' ? branchParams(filters) : { category_id: intOrNull(filters), subcategory_id: null, subsubcategory_id: null, subsubsubcategory_id: null, subsubsubsubcategory_id: null };
  const where = b.category_id ? `WHERE car.category_id = :category_id` : '';
  return query(`SELECT car.*, c.name AS category_name, sc.name AS subcategory_name, ssc.name AS subsubcategory_name,
                       sssc.name AS subsubsubcategory_name, ssssc.name AS subsubsubsubcategory_name,
                       TRIM(BOTH ' · ' FROM CONCAT_WS(' · ', c.name, sc.name, ssc.name, sssc.name, ssssc.name)) AS branch_name
                FROM category_auto_rules car
                JOIN categories c ON c.id = car.category_id
                LEFT JOIN subcategories sc ON sc.id = car.subcategory_id
                LEFT JOIN subsubcategories ssc ON ssc.id = car.subsubcategory_id
                LEFT JOIN subsubsubcategories sssc ON sssc.id = car.subsubsubcategory_id
                LEFT JOIN subsubsubsubcategories ssssc ON ssssc.id = car.subsubsubsubcategory_id
                ${where}
                ORDER BY c.name, sc.name, ssc.name, sssc.name, ssssc.name, car.updated_at DESC, car.id DESC, car.identifier`, b);
}

export async function saveCategoryAutoRule(payload = {}) {
  await ensureCategoryAutoRuleSchema();
  const b = branchParams(payload);
  const identifier = String(payload.identifier || payload.name || '').trim();
  if (!b.category_id || !identifier) throw new Error('Categoría e identificador son obligatorios.');
  const data = {
    ...b,
    identifier,
    base_price: payload.base_price === '' || payload.base_price === undefined || payload.base_price === null ? null : Number(payload.base_price || 0),
    discount_price: payload.discount_price === '' || payload.discount_price === undefined || payload.discount_price === null ? null : Number(payload.discount_price || 0),
    wholesale_price: payload.wholesale_price === '' || payload.wholesale_price === undefined || payload.wholesale_price === null ? null : Number(payload.wholesale_price || 0),
    description: payload.description === undefined || payload.description === null ? null : String(payload.description)
  };
  const existing = await query(`SELECT id FROM category_auto_rules car WHERE ${branchWhere('car')} AND car.identifier = :identifier LIMIT 1`, data);
  if (existing.length) {
    await query(`UPDATE category_auto_rules SET base_price = :base_price, discount_price = :discount_price,
                 wholesale_price = :wholesale_price, description = :description, updated_at = CURRENT_TIMESTAMP
                 WHERE id = :id`, { ...data, id: existing[0].id });
  } else {
    await query(`INSERT INTO category_auto_rules
      (category_id, subcategory_id, subsubcategory_id, subsubsubcategory_id, subsubsubsubcategory_id, identifier, base_price, discount_price, wholesale_price, description)
      VALUES (:category_id, :subcategory_id, :subsubcategory_id, :subsubsubcategory_id, :subsubsubsubcategory_id, :identifier, :base_price, :discount_price, :wholesale_price, :description)`, data);
  }
  return getCategoryAutoRules(b);
}

export async function deleteCategoryAutoRule(id) {
  await ensureCategoryAutoRuleSchema();
  if (!id) throw new Error('ID requerido.');
  await query('DELETE FROM category_auto_rules WHERE id = :id', { id });
}
