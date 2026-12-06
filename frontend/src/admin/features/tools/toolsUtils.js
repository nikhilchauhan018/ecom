export const MAX_CSV_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 500;
export const MAX_BACKUP_BYTES = 2 * 1024 * 1024;

export const BACKUP_STORAGE_ALLOWLIST = [
  'ecom_appearance_config_v1',
  'ecom_cms_pages_v1',
  'ecom_tools_maintenance_v1',
  'ecom_tools_activity_v1',
  'ecom_media_library_v1',
  'ecom_locations_v1',
  'ecom_store_settings_v1',
  'ecom_platform_admin_v1',
];

export const SAMPLE_PRODUCTS_CSV = [
  'name,sku,category,price,salePrice,stock,status,size,color',
  'Cotton Everyday Kurta,KURTA-COT-M,Kurtis,1499,1199,24,published,M,Ivory',
  'Linen Relaxed Shirt,SHIRT-LIN-L,Shirts,1899,,18,published,L,Olive',
  'Pleated Midi Dress,DRESS-MID-S,Dresses,2499,1999,12,draft,S,Navy',
].join('\n');

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

export function escapeCsvCell(value) {
  let str = value == null ? '' : String(value);
  if (FORMULA_PREFIX_RE.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsv(headers, rows) {
  const headerLine = headers.map((h) => escapeCsvCell(h.label)).join(',');
  const dataLines = rows.map((row) =>
    headers.map((h) => escapeCsvCell(typeof h.get === 'function' ? h.get(row) : row[h.key])).join(','),
  );
  return `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
}

export function parseCsvText(rawText, maxRows = MAX_IMPORT_ROWS) {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
      cell = '';
      if (rows.length > maxRows + 1) break;
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((v) => v !== '')) rows.push(row);
  }

  return rows;
}

const HEADER_ALIASES = {
  name: 'name',
  title: 'name',
  productname: 'name',
  sku: 'sku',
  category: 'category',
  price: 'price',
  saleprice: 'salePrice',
  stock: 'stock',
  quantity: 'stock',
  status: 'status',
  size: 'size',
  color: 'color',
  colour: 'color',
  slug: 'slug',
  cost: 'cost',
  barcode: 'barcode',
};

export function parseProductsCsv(rawText) {
  const matrix = parseCsvText(rawText, MAX_IMPORT_ROWS);
  if (matrix.length < 2) {
    return {
      validRows: [],
      errors: ['CSV must include a header row and at least one product row.'],
      truncated: false,
    };
  }

  const rawHeaders = matrix[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const mappedHeaders = rawHeaders.map((h) => HEADER_ALIASES[h] || null);
  const dataRows = matrix.slice(1);
  const truncated = dataRows.length > MAX_IMPORT_ROWS;
  const boundedRows = dataRows.slice(0, MAX_IMPORT_ROWS);

  if (!mappedHeaders.includes('name') || !mappedHeaders.includes('sku') || !mappedHeaders.includes('price')) {
    return {
      validRows: [],
      errors: ['Required columns missing. Please include at least: name, sku, price.'],
      truncated: false,
    };
  }

  const validRows = [];
  const errors = [];

  boundedRows.forEach((cols, index) => {
    const lineNum = index + 2;
    const record = {};
    mappedHeaders.forEach((field, colIdx) => {
      if (field) record[field] = cols[colIdx] ?? '';
    });

    const name = String(record.name || '').trim();
    const sku = String(record.sku || '').trim();
    const price = Number(record.price);
    const salePriceRaw = String(record.salePrice ?? '').trim();
    const salePrice = salePriceRaw === '' ? '' : Number(salePriceRaw);
    const stockRaw = String(record.stock ?? '').trim();
    const stock = stockRaw === '' ? 0 : Number(stockRaw);
    const statusRaw = String(record.status || 'published').trim().toLowerCase();
    const status = statusRaw === 'draft' ? 'draft' : 'published';

    if (!name) {
      errors.push(`Row ${lineNum}: Product name is required.`);
      return;
    }
    if (!sku) {
      errors.push(`Row ${lineNum}: SKU is required.`);
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      errors.push(`Row ${lineNum}: Price must be a valid number.`);
      return;
    }
    if (salePrice !== '' && (!Number.isFinite(salePrice) || salePrice < 0)) {
      errors.push(`Row ${lineNum}: Sale price must be a valid number.`);
      return;
    }
    if (!Number.isFinite(stock) || stock < 0) {
      errors.push(`Row ${lineNum}: Stock must be 0 or higher.`);
      return;
    }

    validRows.push({
      name: name.slice(0, 120),
      slug: String(record.slug || '').trim(),
      sku: sku.slice(0, 60),
      category: String(record.category || 'General').trim().slice(0, 60),
      price,
      salePrice,
      stock: Math.floor(stock),
      cost: Number.isFinite(Number(record.cost)) ? Number(record.cost) : 0,
      barcode: String(record.barcode || '').trim().slice(0, 60),
      size: String(record.size || 'One size').trim().slice(0, 32),
      color: String(record.color || 'Default').trim().slice(0, 32),
      status,
    });
  });

  return { validRows, errors, truncated };
}

const BLOCKED_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function stripUnsafeKeys(value, depth = 0) {
  if (depth > 12 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => stripUnsafeKeys(item, depth + 1));
  const clean = {};
  for (const key of Object.keys(value)) {
    if (BLOCKED_OBJECT_KEYS.has(key)) continue;
    clean[key] = stripUnsafeKeys(value[key], depth + 1);
  }
  return clean;
}

function sanitizeBackupEntry(key, val) {
  const clean = stripUnsafeKeys(val);
  if (key === 'ecom_appearance_config_v1' && clean && typeof clean === 'object') {
    if (clean.customCode && typeof clean.customCode === 'object') {
      clean.customCode.enableJs = false;
      clean.customCode.footerJs = '';
    }
  }
  if (key === 'ecom_store_settings_v1' && clean && typeof clean === 'object') {
    if (clean.email && typeof clean.email === 'object') {
      delete clean.email.smtpPassword;
      delete clean.email.password;
    }
  }
  if (key === 'ecom_media_library_v1' && clean && typeof clean === 'object' && Array.isArray(clean.items)) {
    clean.items = clean.items.map((item) => {
      if (!item || typeof item !== 'object') return item;
      const rawUrl = String(item.url || '').trim();
      const safeUrl =
        /^https?:\/\//i.test(rawUrl) ||
        (rawUrl.startsWith('/') && !rawUrl.startsWith('//')) ||
        /^data:image\/(png|jpe?g|webp|gif|avif|svg\+xml);/i.test(rawUrl)
          ? rawUrl
          : '';
      return { ...item, url: safeUrl };
    });
  }
  return clean;
}

export function validateBackupPayload(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    return { ok: false, error: 'Backup file is empty.' };
  }
  if (rawText.length > MAX_BACKUP_BYTES) {
    return { ok: false, error: 'Backup file is too large (maximum 2 MB).' };
  }
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Invalid JSON file. Please upload a valid store backup.' };
  }

  if (!parsed || typeof parsed !== 'object' || parsed.app !== 'ecom-store-backup' || parsed.version !== 1) {
    return { ok: false, error: 'This file is not a valid store backup.' };
  }

  if (!parsed.storage || typeof parsed.storage !== 'object' || Array.isArray(parsed.storage)) {
    return { ok: false, error: 'Backup file is missing store data.' };
  }

  const sanitizedStorage = {};
  let restoredKeys = 0;

  BACKUP_STORAGE_ALLOWLIST.forEach((key) => {
    if (Object.prototype.hasOwnProperty.call(parsed.storage, key)) {
      const val = parsed.storage[key];
      if (val && typeof val === 'object') {
        sanitizedStorage[key] = sanitizeBackupEntry(key, val);
        restoredKeys += 1;
      }
    }
  });

  if (restoredKeys === 0) {
    return { ok: false, error: 'Backup file does not contain any restorable store settings.' };
  }

  return {
    ok: true,
    data: {
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : '',
      storage: sanitizedStorage,
    },
    restoredKeys,
  };
}

export function downloadTextFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
  if (typeof window === 'undefined' || typeof Blob === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function todayStamp() {
  return new Date().toISOString().slice(0, 10);
}
