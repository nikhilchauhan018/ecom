export function calculateDiscountPercent(price, salePrice) {
  const base = Number(price);
  const sale = salePrice === '' || salePrice === null || salePrice === undefined ? null : Number(salePrice);
  if (!Number.isFinite(base) || base <= 0 || sale === null || !Number.isFinite(sale) || sale >= base || sale < 0) {
    return 0;
  }
  return Math.round(((base - sale) / base) * 100);
}

export function calculateMargin(price, cost, salePrice = null) {
  const effective =
    salePrice !== '' && salePrice !== null && salePrice !== undefined && Number.isFinite(Number(salePrice))
      ? Number(salePrice)
      : Number(price);
  const unitCost = Number(cost) || 0;
  if (!Number.isFinite(effective) || effective <= 0) {
    return { effectivePrice: 0, profit: 0, marginPercent: 0 };
  }
  const profit = Number((effective - unitCost).toFixed(2));
  const marginPercent = Math.round(((effective - unitCost) / effective) * 100);
  return { effectivePrice: effective, profit, marginPercent };
}

export function validateVariantPrice({ price, salePrice, cost }) {
  const parsedPrice = Number(price);
  if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
    return 'Base price must be greater than 0.';
  }

  const hasSale = salePrice !== '' && salePrice !== null && salePrice !== undefined;
  if (hasSale) {
    const parsedSale = Number(salePrice);
    if (!Number.isFinite(parsedSale) || parsedSale < 0) {
      return 'Sale price must be 0 or higher.';
    }
    if (parsedSale >= parsedPrice) {
      return 'Sale price must be lower than base price.';
    }
  }

  if (cost !== '' && cost !== null && cost !== undefined) {
    const parsedCost = Number(cost);
    if (!Number.isFinite(parsedCost) || parsedCost < 0) {
      return 'Cost cannot be negative.';
    }
  }

  return '';
}

export function applyBulkPriceAdjustment(variant, { mode, percent }) {
  const base = Math.max(1, Number(variant.price) || 1);
  const pct = Number(percent);

  if (mode === 'clear_sale') {
    return { price: base, salePrice: null };
  }

  if (!Number.isFinite(pct) || pct <= 0 || pct >= 95) {
    throw new Error('Percentage must be between 1 and 94.');
  }

  if (mode === 'increase_price') {
    const nextPrice = Math.max(1, Math.round(base * (1 + pct / 100)));
    const nextSale =
      variant.salePrice !== null && variant.salePrice !== undefined && Number(variant.salePrice) < nextPrice
        ? Number(variant.salePrice)
        : null;
    return { price: nextPrice, salePrice: nextSale };
  }

  if (mode === 'decrease_price') {
    const nextPrice = Math.max(1, Math.round(base * (1 - pct / 100)));
    const nextSale =
      variant.salePrice !== null && variant.salePrice !== undefined && Number(variant.salePrice) < nextPrice
        ? Number(variant.salePrice)
        : null;
    return { price: nextPrice, salePrice: nextSale };
  }

  if (mode === 'set_sale_percent') {
    const computedSale = Math.max(1, Math.round(base * (1 - pct / 100)));
    return {
      price: base,
      salePrice: computedSale < base ? computedSale : null,
    };
  }

  throw new Error('Unsupported bulk pricing action.');
}

export function summarizePrices(rows = []) {
  const totalVariants = rows.length;
  if (!totalVariants) {
    return { totalVariants: 0, onSaleCount: 0, averagePrice: 0, avgMarginPercent: 0 };
  }

  let onSaleCount = 0;
  let priceSum = 0;
  let marginSum = 0;

  for (const row of rows) {
    if (calculateDiscountPercent(row.price, row.salePrice) > 0) onSaleCount += 1;
    const { effectivePrice, marginPercent } = calculateMargin(row.price, row.cost, row.salePrice);
    priceSum += effectivePrice;
    marginSum += marginPercent;
  }

  return {
    totalVariants,
    onSaleCount,
    averagePrice: Math.round(priceSum / totalVariants),
    avgMarginPercent: Math.round(marginSum / totalVariants),
  };
}

function escapeCsvCell(value) {
  const text = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function exportPricesCsv(rows = []) {
  const headers = ['Product', 'Variant', 'SKU', 'Category', 'Cost', 'Base Price', 'Sale Price', 'Discount %', 'Margin %'];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    const discount = calculateDiscountPercent(row.price, row.salePrice);
    const { marginPercent } = calculateMargin(row.price, row.cost, row.salePrice);
    lines.push(
      [
        row.productName,
        row.variantLabel,
        row.sku,
        row.category,
        row.cost ?? 0,
        row.price,
        row.salePrice ?? '',
        discount,
        marginPercent,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return `\uFEFF${lines.join('\n')}`;
}
