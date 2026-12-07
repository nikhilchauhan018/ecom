import { discountsMock } from '../../data/discounts.mock';

const delay = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 120));

export async function listDiscounts({ search = '', status = '', type = '' } = {}) {
  const query = String(search).trim().toLowerCase();
  const data = discountsMock.filter((discount) => {
    const searchable = `${discount.code} ${discount.name}`.toLowerCase();
    return (!query || searchable.includes(query))
      && (!status || discount.status === status)
      && (!type || discount.type === type);
  });
  return delay({ data, meta: { total: data.length } });
}

export async function getDiscount(id) {
  return delay(discountsMock.find((discount) => discount.id === String(id)) ?? null);
}

export function calculateCouponDiscount(coupon, subtotal) {
  const base = Math.max(0, Number(subtotal) || 0);
  if (!coupon || base <= 0) return 0;
  if (coupon.type === 'fixed') {
    return Math.min(base, Math.max(0, Number(coupon.value) || 0));
  }
  const pct = Math.max(0, Math.min(100, Number(coupon.value ?? coupon.percent) || 0));
  return Math.min(base, Math.round((base * pct) / 100));
}

export async function validateDiscountCode(code, subtotal = 0) {
  const normalized = String(code || '').trim().toUpperCase();
  if (!normalized) {
    return delay({ valid: false, error: 'Please enter a coupon code.' });
  }

  const found = discountsMock.find((item) => String(item.code || '').toUpperCase() === normalized);
  if (!found) {
    return delay({ valid: false, error: `Coupon "${normalized}" was not found.` });
  }
  if (found.status !== 'active') {
    return delay({ valid: false, error: `Coupon "${normalized}" is currently ${found.status}.` });
  }
  if (Number(found.usageLimit) > 0 && Number(found.usageCount) >= Number(found.usageLimit)) {
    return delay({ valid: false, error: `Coupon "${normalized}" has reached its redemption limit.` });
  }

  const coupon = {
    id: found.id,
    code: found.code,
    name: found.name,
    type: found.type,
    value: Number(found.value) || 0,
  };
  const discountAmount = calculateCouponDiscount(coupon, subtotal);
  return delay({
    valid: true,
    coupon,
    discountAmount,
    message:
      coupon.type === 'fixed'
        ? `Coupon ${coupon.code} applied (${coupon.name}).`
        : `Coupon ${coupon.code} applied (${coupon.value}% off).`,
  });
}

export async function recordDiscountUsage(code) {
  const normalized = String(code || '').trim().toUpperCase();
  if (!normalized) return null;
  const found = discountsMock.find((item) => String(item.code || '').toUpperCase() === normalized);
  if (!found) return null;
  found.usageCount = (Number(found.usageCount) || 0) + 1;
  return { ...found };
}

