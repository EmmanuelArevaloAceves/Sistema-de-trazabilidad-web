export function skuToken(text = "", { upper = false } = {}) {
  const cleaned = String(text || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return upper ? cleaned.toUpperCase() : cleaned;
}

export function slugify(text = "") {
  // Compatibilidad: conserva la función, pero ya no fuerza mayúsculas.
  return skuToken(text);
}

export function initialsFromName(name = "") {
  return String(name || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(word => word[0].toUpperCase())
    .join("");
}

// Regla AY COMPRO corregida:
// SKU base = iniciales del nombre + color. Sin tag/categoría/tipo.
// Ejemplo: "PRUEBA SKU" + "Red" => PS-Red
export function buildBaseSku(name, colorCode, _sizeTag = "") {
  const base = initialsFromName(name);
  const color = skuToken(colorCode);
  return [base, color].filter(Boolean).join("-");
}

// Variación = SKU base + talla. Sin tag/categoría/tipo.
// Ejemplo: PS-Red-CH, PS-Red-M, PS-Red-G, PS-Red-XL, PS-Red-XXL
export function buildVariationSku(name, colorCode, _sizeTag, sizeName) {
  const base = buildBaseSku(name, colorCode);
  const size = skuToken(sizeName, { upper: true });
  return [base, size].filter(Boolean).join("-");
}

export function buildQrText(variationSku, qty) { return `${variationSku}-${qty}`; }
