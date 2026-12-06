export const navItems = [
  { label: 'Dashboard', icon: 'home', to: '/ecommerce' },
  {
    label: 'Ecommerce', icon: 'bag',
    children: [
      { label: 'Report', to: '/ecommerce/report' },
      { label: 'Orders', to: '/ecommerce/orders', badge: { source: 'pendingOrdersCount' } },
      { label: 'Incomplete Orders', to: '/ecommerce/incomplete-orders' },
      { label: 'Order Returns', to: '/ecommerce/order-returns' },
      { label: 'Shipments', to: '/ecommerce/shipments' },
      { label: 'Invoices', to: '/ecommerce/invoices' },
      { label: 'Products', to: '/ecommerce/products' },
      { label: 'Product Prices', to: '/ecommerce/product-prices' },
      { label: 'Product Inventory', to: '/ecommerce/product-inventory' },
      { label: 'Categories', to: '/ecommerce/categories' },
      { label: 'Customers', to: '/ecommerce/customers' },
      { label: 'Discounts', to: '/ecommerce/discounts' },
      { label: 'Reviews', to: '/ecommerce/reviews' },
      { label: 'Shipping', to: '/ecommerce/shipping' },
      { label: 'Notifications', to: '/ecommerce/notifications' },
    ],
  },
  { label: 'Pages', icon: 'page', to: '/ecommerce/pages' },
  {
    label: 'Blog', icon: 'list',
    children: [
      { label: 'Posts', to: '/ecommerce/blog/posts' },
      { label: 'Categories', to: '/ecommerce/blog/categories' },
      { label: 'Tags', to: '/ecommerce/blog/tags' },
    ],
  },
  {
    label: 'Payments', icon: 'card',
    children: [
      { label: 'Transactions', to: '/ecommerce/payments/transactions' },
      { label: 'Payment Methods', to: '/ecommerce/payments/methods' },
    ],
  },
  {
    label: 'Ads', icon: 'megaphone',
    children: [
      { label: 'All Ads', to: '/ecommerce/ads' },
      { label: 'Create Ad', to: '/ecommerce/ads/create' },
    ],
  },
  {
    label: 'Contact', icon: 'mail',
    children: [
      { label: 'Messages', to: '/ecommerce/contacts', badge: { source: 'unreadContactsCount' } },
      { label: 'Contact Settings', to: '/ecommerce/contacts/settings' },
    ],
  },
  { label: 'Sliders', icon: 'image', to: '/ecommerce/sliders' },
  {
    label: 'FAQs', icon: 'help',
    children: [
      { label: 'All FAQs', to: '/ecommerce/faqs' },
      { label: 'Categories', to: '/ecommerce/faqs/categories' },
    ],
  },
  { label: 'Newsletters', icon: 'mail', to: '/ecommerce/newsletters' },
  {
    label: 'Locations', icon: 'globe',
    children: [
      { label: 'Countries', to: '/ecommerce/locations/countries' },
      { label: 'States', to: '/ecommerce/locations/states' },
      { label: 'Cities & Delivery', to: '/ecommerce/locations/cities' },
      { label: 'Rules & Waitlist', to: '/ecommerce/locations/rules' },
    ],
  },
  { label: 'Media', icon: 'folder', to: '/ecommerce/media' },
  {
    label: 'Appearance', icon: 'brush',
    children: [
      { label: 'Theme & Branding', to: '/ecommerce/appearance/theme' },
      { label: 'Menus & Footer', to: '/ecommerce/appearance/menus' },
      { label: 'Homepage Layout', to: '/ecommerce/appearance/layout' },
      { label: 'Custom Code', to: '/ecommerce/appearance/custom-code' },
    ],
  },
  {
    label: 'Tools', icon: 'wrench',
    children: [
      { label: 'Import & Export', to: '/ecommerce/tools/import-export' },
      { label: 'Maintenance & Backup', to: '/ecommerce/tools/maintenance' },
      { label: 'Activity Log', to: '/ecommerce/tools/activity-log' },
    ],
  },
  { label: 'Settings', icon: 'cog', to: '/ecommerce/settings' },
  { label: 'Platform Administration', icon: 'shield', to: '/ecommerce/platform' },
];
