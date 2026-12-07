import { categories, productsMock } from '../../data/products.mock';
import { getStockState } from '../../features/products/productUtils';
import {
  applyBulkPriceAdjustment,
  calculateDiscountPercent,
  calculateMargin,
  summarizePrices,
  validateVariantPrice,
} from '../../features/product-prices/priceUtils';

const delay = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 120));

export async function getProductCategories() {
  return delay(categories);
}

export async function listProducts({ page = 1, pageSize = 20, search = '', category = '', status = '', stockState = '', priceMin = '', priceMax = '', sort = 'updatedAt', order = 'desc' } = {}) {
  const query = search.trim().toLowerCase();
  const filtered = productsMock.filter((product) => {
    const variants = product.variants;
    return (!query || `${product.name} ${product.slug} ${variants.map((variant) => variant.sku).join(' ')}`.toLowerCase().includes(query))
      && (!category || product.category === category)
      && (!status || product.status === status)
      && (!stockState || getStockState(product) === stockState)
      && (!priceMin || variants.some((variant) => variant.price >= Number(priceMin)))
      && (!priceMax || variants.some((variant) => variant.price <= Number(priceMax)));
  }).sort((left, right) => (left[sort] > right[sort] ? 1 : left[sort] < right[sort] ? -1 : 0) * (order === 'asc' ? 1 : -1));
  const normalizedPage = Math.max(1, Number(page) || 1);
  const normalizedPageSize = Math.min(100, Math.max(1, Number(pageSize) || 20));
  const start = (normalizedPage - 1) * normalizedPageSize;
  return delay({ data: filtered.slice(start, start + normalizedPageSize), meta: { page: normalizedPage, pageSize: normalizedPageSize, total: filtered.length, totalPages: Math.ceil(filtered.length / normalizedPageSize) } });
}

export async function getProduct(id) {
  return delay(productsMock.find((product) => product.id === String(id)) ?? null);
}

export async function createProduct(payload) {
  const product = { ...payload, id: `product-${Date.now()}` };
  productsMock.unshift(product);
  return delay(product);
}

export async function updateProduct(id, payload) {
  const product = productsMock.find((item) => item.id === String(id));
  if (!product) return delay(null);
  Object.assign(product, payload);
  return delay(product);
}

export async function duplicateProduct(id) {
  const source = productsMock.find((product) => product.id === String(id));
  if (!source) return delay(null);
  const copy = structuredClone(source);
  copy.id = `product-${Date.now()}`;
  copy.name = `Copy of ${source.name}`;
  copy.slug = `${source.slug}-copy-${Date.now()}`;
  copy.status = 'draft';
  copy.variants = copy.variants.map((variant, index) => ({ ...variant, id: `${copy.id}-variant-${index + 1}`, sku: `${variant.sku}-COPY-${Date.now()}` }));
  productsMock.unshift(copy);
  return delay(copy);
}

export async function deleteProduct(id) {
  const index = productsMock.findIndex((product) => product.id === String(id));
  if (index < 0) return delay({ deleted: false });
  productsMock.splice(index, 1);
  return delay({ deleted: true });
}

export async function importProducts(rows) {
  const imported = rows.map((row, index) => {
    const price = Number(row.price);
    const salePrice = row.salePrice === '' ? null : Number(row.salePrice);
    return {
      id: `product-import-${Date.now()}-${index}`,
      name: row.name,
      slug: row.slug || row.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      description: '',
      category: row.category,
      status: row.status,
      updatedAt: new Date().toISOString(),
      images: [],
      variants: [{
        id: `variant-import-${Date.now()}-${index}`,
        sku: row.sku,
        barcode: row.barcode || '',
        options: { size: row.size || 'One size', color: row.color || 'Default' },
        price,
        salePrice,
        cost: Number(row.cost) || 0,
        stock: Number(row.stock) || 0,
        image: '',
      }],
    };
  });
  productsMock.unshift(...imported);
  return delay({ imported: imported.length, data: imported });
}

function buildPriceRow(product, variant) {
  const optionParts = Object.values(variant.options || {}).filter(Boolean);
  return {
    id: variant.id,
    productId: product.id,
    productName: product.name,
    slug: product.slug,
    category: product.category,
    status: product.status,
    sku: variant.sku,
    variantLabel: optionParts.length ? optionParts.join(' / ') : 'Default',
    price: Number(variant.price) || 0,
    salePrice:
      variant.salePrice === null || variant.salePrice === undefined || variant.salePrice === ''
        ? null
        : Number(variant.salePrice),
    cost: Number(variant.cost) || 0,
    updatedAt: product.updatedAt,
  };
}

export async function listProductPrices({ search = '', category = '', discountFilter = '' } = {}) {
  const query = String(search).trim().toLowerCase();
  const allRows = productsMock.flatMap((product) =>
    (product.variants || []).map((variant) => buildPriceRow(product, variant)),
  );

  const filtered = allRows.filter((row) => {
    const searchable = `${row.productName} ${row.variantLabel} ${row.sku} ${row.category}`.toLowerCase();
    const onSale = calculateDiscountPercent(row.price, row.salePrice) > 0;
    const { marginPercent } = calculateMargin(row.price, row.cost, row.salePrice);

    if (query && !searchable.includes(query)) return false;
    if (category && row.category !== category) return false;
    if (discountFilter === 'on_sale' && !onSale) return false;
    if (discountFilter === 'regular' && onSale) return false;
    if (discountFilter === 'low_margin' && marginPercent >= 25) return false;
    return true;
  });

  return delay({
    data: filtered,
    summary: summarizePrices(allRows),
  });
}

export async function updateVariantPrice(productId, variantId, { price, salePrice, cost }) {
  const error = validateVariantPrice({ price, salePrice, cost });
  if (error) throw new Error(error);

  const product = productsMock.find((item) => item.id === String(productId));
  if (!product) throw new Error('Product not found.');
  const variant = (product.variants || []).find((item) => item.id === String(variantId));
  if (!variant) throw new Error('Variant not found.');

  variant.price = Number(price);
  variant.salePrice =
    salePrice === '' || salePrice === null || salePrice === undefined ? null : Number(salePrice);
  if (cost !== '' && cost !== null && cost !== undefined) {
    variant.cost = Number(cost);
  }
  product.updatedAt = new Date().toISOString();

  return delay(buildPriceRow(product, variant));
}

export async function bulkAdjustVariantPrices(variantIds, { mode, percent }) {
  const idSet = new Set((variantIds || []).map(String));
  if (!idSet.size) return delay({ updated: 0 });

  const now = new Date().toISOString();
  let updated = 0;

  for (const product of productsMock) {
    let touched = false;
    for (const variant of product.variants || []) {
      if (!idSet.has(String(variant.id))) continue;
      const next = applyBulkPriceAdjustment(variant, { mode, percent });
      variant.price = next.price;
      variant.salePrice = next.salePrice;
      updated += 1;
      touched = true;
    }
    if (touched) product.updatedAt = now;
  }

  return delay({ updated });
}

