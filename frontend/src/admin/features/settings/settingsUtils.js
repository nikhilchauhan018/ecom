export const CURRENCY_OPTIONS = [
  { code: 'INR', symbol: '₹', locale: 'en-IN', label: 'Indian Rupee (INR ₹)' },
  { code: 'USD', symbol: '$', locale: 'en-US', label: 'US Dollar (USD $)' },
  { code: 'EUR', symbol: '€', locale: 'de-DE', label: 'Euro (EUR €)' },
  { code: 'GBP', symbol: '£', locale: 'en-GB', label: 'British Pound (GBP £)' },
  { code: 'AED', symbol: 'AED', locale: 'en-AE', label: 'UAE Dirham (AED)' },
];

export const TIMEZONE_OPTIONS = [
  { value: 'Asia/Kolkata', label: 'India Standard Time (Asia/Kolkata, UTC+5:30)' },
  { value: 'UTC', label: 'Coordinated Universal Time (UTC)' },
  { value: 'America/New_York', label: 'Eastern Time (America/New_York)' },
  { value: 'Europe/London', label: 'London (Europe/London)' },
  { value: 'Asia/Dubai', label: 'Dubai (Asia/Dubai, UTC+4:00)' },
];

export const STAFF_ROLES = [
  { value: 'Owner', label: 'Owner (Full access)' },
  { value: 'Store Manager', label: 'Store Manager (Orders, Products, Customers)' },
  { value: 'Order Fulfillment', label: 'Order Fulfillment (Orders, Shipments, Returns)' },
  { value: 'Catalog Editor', label: 'Catalog Editor (Products, Categories, Pages, Media)' },
];

export const SETTINGS_GROUPS = [
  {
    id: 'common',
    title: 'Common',
    items: [
      {
        id: 'general',
        title: 'General',
        description: 'Store title, timezone, default language, and SEO metadata.',
        icon: 'cog',
        keywords: 'site title timezone language seo meta description',
      },
      {
        id: 'email',
        title: 'Email',
        description: 'Sender email, SMTP configuration, and notification toggles.',
        icon: 'mail',
        keywords: 'smtp mail sender notification host port',
      },
      {
        id: 'email-templates',
        title: 'Email Templates',
        description: 'Customize subject, message format, and footer for store emails.',
        icon: 'page',
        keywords: 'email template format subject body order confirmation shipped welcome',
      },
      {
        id: 'media',
        title: 'Media',
        description: 'Upload size limits, allowed formats, and image compression.',
        icon: 'folder',
        keywords: 'upload image size webp compression watermark files',
      },
      {
        id: 'tracking',
        title: 'Website Tracking',
        description: 'Google Analytics (GA4), Meta Pixel, and Tag Manager.',
        icon: 'globe',
        keywords: 'analytics ga4 facebook meta pixel gtm tracking',
      },
    ],
  },
  {
    id: 'ecommerce',
    title: 'Ecommerce',
    items: [
      {
        id: 'store-info',
        title: 'Store Information',
        description: 'Legal business name, support contact, and warehouse address.',
        icon: 'home',
        keywords: 'business legal address phone email warehouse',
      },
      {
        id: 'currencies',
        title: 'Currencies',
        description: 'Default store currency, symbol position, and decimal format.',
        icon: 'dollar',
        keywords: 'currency inr usd rupee symbol price format',
      },
      {
        id: 'products',
        title: 'Products & Reviews',
        description: 'Stock tracking, low-stock threshold, out-of-stock, and reviews.',
        icon: 'box',
        keywords: 'inventory stock threshold sku reviews ratings approval',
      },
      {
        id: 'checkout',
        title: 'Shopping & Checkout',
        description: 'Guest checkout, minimum order amount, COD limit, and form rules.',
        icon: 'cart',
        keywords: 'guest checkout cod cash on delivery minimum order cart notes',
      },
      {
        id: 'returns',
        title: 'Returns',
        description: 'Return window days, exchange options, and return request rules.',
        icon: 'returnBox',
        keywords: 'return exchange refund window days policy',
      },
      {
        id: 'taxes',
        title: 'Taxes (GST / VAT)',
        description: 'Enable tax calculation, default rate, and tax-inclusive pricing.',
        icon: 'percent',
        keywords: 'tax gst vat rate inclusive exclusive shipping tax',
      },
      {
        id: 'invoices',
        title: 'Invoices',
        description: 'GSTIN / Tax ID, invoice prefix, numbering, and footer note.',
        icon: 'receipt',
        keywords: 'invoice gstin tax id billing prefix footer pdf',
      },
      {
        id: 'customers',
        title: 'Customers',
        description: 'Account registration, login method, and verification rules.',
        icon: 'users',
        keywords: 'customer login signup account verification otp phone email',
      },
      {
        id: 'standard-format',
        title: 'Standard & Format',
        description: 'Order ID prefix/suffix, weight units, and dimension units.',
        icon: 'sliders',
        keywords: 'order id prefix suffix weight kg gram cm inch unit',
      },
    ],
  },
  {
    id: 'security',
    title: 'Security & Access',
    items: [
      {
        id: 'social-login',
        title: 'Social Login',
        description: 'Google and Facebook sign-in toggles and app credentials.',
        icon: 'link',
        keywords: 'google facebook oauth social sign in login',
      },
      {
        id: 'security',
        title: 'Captcha & Security',
        description: 'Spam protection on forms, admin 2FA, and session timeout.',
        icon: 'shield',
        keywords: 'captcha recaptcha 2fa security timeout spam protection',
      },
      {
        id: 'staff',
        title: 'Staff & Roles',
        description: 'Manage team members and their store access permissions.',
        icon: 'users',
        keywords: 'staff team users roles permissions manager editor',
      },
    ],
  },
];

export const ALL_SETTING_ITEMS = SETTINGS_GROUPS.flatMap((g) =>
  g.items.map((item) => ({ ...item, groupId: g.id, groupTitle: g.title })),
);

export function findSettingMeta(sectionId) {
  return ALL_SETTING_ITEMS.find((item) => item.id === sectionId) || null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateSettingSection(sectionId, data = {}) {
  switch (sectionId) {
    case 'general':
      if (!String(data.storeName || '').trim()) return 'Store name is required.';
      return '';
    case 'email':
      if (data.senderEmail && !EMAIL_RE.test(String(data.senderEmail).trim())) {
        return 'Enter a valid sender email address.';
      }
      if (data.smtpPort && (!Number.isInteger(Number(data.smtpPort)) || Number(data.smtpPort) < 1 || Number(data.smtpPort) > 65535)) {
        return 'SMTP port must be a number between 1 and 65535.';
      }
      return '';
    case 'media': {
      const maxMb = Number(data.maxUploadMb);
      if (!Number.isFinite(maxMb) || maxMb < 1 || maxMb > 50) {
        return 'Maximum upload size must be between 1 MB and 50 MB.';
      }
      return '';
    }
    case 'store-info':
      if (!String(data.legalName || '').trim()) return 'Legal business name is required.';
      if (data.supportEmail && !EMAIL_RE.test(String(data.supportEmail).trim())) {
        return 'Enter a valid support email address.';
      }
      return '';
    case 'products': {
      const low = Number(data.lowStockThreshold);
      if (!Number.isFinite(low) || low < 0 || low > 1000) {
        return 'Low-stock alert threshold must be between 0 and 1000.';
      }
      return '';
    }
    case 'checkout': {
      const minOrder = Number(data.minOrderAmount);
      const codLimit = Number(data.codMaxAmount);
      if (!Number.isFinite(minOrder) || minOrder < 0) return 'Minimum order amount must be 0 or higher.';
      if (!Number.isFinite(codLimit) || codLimit < 0) return 'COD maximum limit must be 0 or higher.';
      return '';
    }
    case 'returns': {
      const days = Number(data.returnWindowDays);
      if (!Number.isFinite(days) || days < 0 || days > 90) {
        return 'Return window must be between 0 and 90 days.';
      }
      return '';
    }
    case 'taxes': {
      const rate = Number(data.defaultRate);
      if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
        return 'Default tax rate must be between 0% and 100%.';
      }
      return '';
    }
    case 'invoices': {
      const startNum = Number(data.startingNumber);
      if (!Number.isInteger(startNum) || startNum < 1) {
        return 'Invoice starting number must be 1 or higher.';
      }
      return '';
    }
    case 'security': {
      const mins = Number(data.sessionTimeoutMinutes);
      if (!Number.isFinite(mins) || mins < 5 || mins > 1440) {
        return 'Session timeout must be between 5 and 1440 minutes.';
      }
      return '';
    }
    default:
      return '';
  }
}

export function validateStaffMember({ name, email, role }) {
  if (!String(name || '').trim()) return 'Staff name is required.';
  if (!EMAIL_RE.test(String(email || '').trim())) return 'Enter a valid email address.';
  if (!STAFF_ROLES.some((r) => r.value === role)) return 'Select a valid role.';
  return '';
}

export const EMAIL_TEMPLATE_VARS = [
  { token: '{{store_name}}', label: 'Store name' },
  { token: '{{customer_name}}', label: 'Customer name' },
  { token: '{{customer_email}}', label: 'Customer email' },
  { token: '{{order_number}}', label: 'Order number' },
  { token: '{{order_total}}', label: 'Order total' },
  { token: '{{invoice_number}}', label: 'Invoice number' },
  { token: '{{tracking_number}}', label: 'Tracking ID' },
  { token: '{{carrier_name}}', label: 'Courier name' },
  { token: '{{return_status}}', label: 'Return status' },
  { token: '{{cancel_reason}}', label: 'Cancel reason' },
  { token: '{{product_name}}', label: 'Product name' },
  { token: '{{support_phone}}', label: 'Support phone' },
  { token: '{{verify_link}}', label: 'Verify link' },
  { token: '{{reset_link}}', label: 'Reset link' },
  { token: '{{cart_link}}', label: 'Cart link' },
  { token: '{{contact_message}}', label: 'Contact message' },
];

export const SAMPLE_EMAIL_VARS = {
  store_name: 'Atelier Cloth',
  customer_name: 'Aarav Mehta',
  customer_email: 'aarav.mehta@example.com',
  order_number: 'ORD-1048',
  order_total: '₹2,499',
  invoice_number: 'INV-1048',
  tracking_number: 'BD9823410IN',
  carrier_name: 'BlueDart Express',
  return_status: 'Approved — Pickup scheduled',
  cancel_reason: 'Selected size is currently out of stock',
  product_name: 'Linen Relaxed Shirt (L)',
  support_phone: '+91 98765 43210',
  verify_link: 'https://ateliercloth.example/verify',
  reset_link: 'https://ateliercloth.example/reset-password',
  cart_link: 'https://ateliercloth.example/checkout',
  contact_message: 'Hi, can you confirm delivery time to Pune?',
};

export function renderEmailTemplateText(text, vars = SAMPLE_EMAIL_VARS) {
  return String(text || '').replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (match, key) => {
    const normalized = String(key).toLowerCase();
    return Object.prototype.hasOwnProperty.call(vars, normalized)
      ? String(vars[normalized])
      : match;
  });
}
