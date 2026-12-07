const RECEIPTS_KEY = 'storefront_recent_orders_v1';
const MAX_RECEIPTS = 10;

function readStorage() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(RECEIPTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStorage(list) {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(RECEIPTS_KEY, JSON.stringify(list.slice(0, MAX_RECEIPTS)));
  } catch {
    // Ignore sessionStorage quota or private mode restrictions
  }
}

export function buildClientOrder({
  lines = [],
  shippingAddress,
  paymentMethod = 'Cash on delivery',
  subtotal = 0,
  shipping = 0,
  discount = 0,
  total = 0,
  deliveryEstimate = '3-5 business days',
  isGuest = true,
}) {
  const now = Date.now();
  const id = `ORD-${String(now).slice(-6)}`;
  const placedAt = new Date(now).toISOString();
  const eta = new Date(now + 4 * 24 * 60 * 60 * 1000).toISOString();

  return {
    id,
    placedAt,
    status: 'placed',
    isGuest,
    items: lines.map((line, index) => ({
      id: `i_${index + 1}_${String(line.id).slice(-6)}`,
      productId: String(line.id),
      name: String(line.name || 'Item'),
      variant: String(line.variant || ''),
      qty: Math.max(1, Number(line.quantity) || 1),
      price: Number(line.unitPrice) || 0,
      color: line.image?.color || '#d5dce2',
    })),
    subtotal: Number(subtotal) || 0,
    shipping: Number(shipping) || 0,
    discount: Number(discount) || 0,
    total: Number(total) || 0,
    paymentMethod: String(paymentMethod || 'Cash on delivery'),
    shippingAddress: shippingAddress ? { ...shippingAddress } : null,
    carrier: 'FastShip Express',
    trackingId: `FS${String(now).slice(-10)}`,
    eta,
    deliveryEstimate,
    timeline: [{ status: 'placed', at: placedAt }],
  };
}

export function saveCheckoutReceipt(order) {
  if (!order?.id) return;
  const existing = readStorage().filter((entry) => String(entry.id) !== String(order.id));
  writeStorage([order, ...existing]);
}

export function getCheckoutReceipt(orderId) {
  if (!orderId) return null;
  return readStorage().find((entry) => String(entry.id) === String(orderId)) || null;
}

export function listCheckoutReceipts() {
  return readStorage();
}
