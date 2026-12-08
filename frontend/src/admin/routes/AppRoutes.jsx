import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Navigate } from 'react-router-dom';
import AdminLayout from '../layouts/AdminLayout';
import DashboardPage from '../features/dashboard/DashboardPage';
import RequireAdminAuth from '../features/auth/RequireAdminAuth';
const AdminLoginPage = lazy(() => import('../features/auth/AdminLoginPage'));
const AdminRegisterPage = lazy(() => import('../features/auth/AdminRegisterPage'));
const ComingSoonPage = lazy(() => import('../features/placeholder/ComingSoonPage'));
const OrdersPage = lazy(() => import('../features/orders/OrdersPage'));
const OrderDetailPage = lazy(() => import('../features/orders/OrderDetailPage'));
const OrderFormPage = lazy(() => import('../features/orders/OrderFormPage'));
const ProductsPage = lazy(() => import('../features/products/ProductsPage'));
const ProductFormPage = lazy(() => import('../features/products/ProductFormPage'));
const CategoriesPage = lazy(() => import('../features/categories/CategoriesPage'));
const CategoryFormPage = lazy(() => import('../features/categories/CategoryFormPage'));
const ProductInventoryPage = lazy(() => import('../features/product-inventory/ProductInventoryPage'));
const ProductPricesPage = lazy(() => import('../features/product-prices/ProductPricesPage'));
const ShipmentsPage = lazy(() => import('../features/shipments/ShipmentsPage'));
const CustomersPage = lazy(() => import('../features/customers/CustomersPage'));
const InvoicesPage = lazy(() => import('../features/invoices/InvoicesPage'));
const InvoiceDetailPage = lazy(() => import('../features/invoices/InvoiceDetailPage'));
const ReturnsPage = lazy(() => import('../features/returns/ReturnsPage'));
const DiscountsPage = lazy(() => import('../features/discounts/DiscountsPage'));
const ReviewsPage = lazy(() => import('../features/reviews/ReviewsPage'));
const ShippingPage = lazy(() => import('../features/shipping/ShippingPage'));
const IncompleteOrdersPage = lazy(() => import('../features/incomplete-orders/IncompleteOrdersPage'));
const IncompleteOrderDetailPage = lazy(() => import('../features/incomplete-orders/IncompleteOrderDetailPage'));
const ReportPage = lazy(() => import('../features/reports/ReportPage'));
const NotificationsPage = lazy(() => import('../features/notifications/NotificationsPage'));
const PagesPage = lazy(() =>
  import('../pages/components/PagesModule').then(({ PagesModule }) => ({ default: PagesModule })),
);
const BlogPage = lazy(() =>
  import('../../client/blog').then(({ BlogModule }) => ({ default: BlogModule })),
);
const TransactionsPage = lazy(() => import('../features/payments/TransactionsPage'));
const TransactionDetailPage = lazy(() => import('../features/payments/TransactionDetailPage'));
const PaymentMethodsPage = lazy(() => import('../features/payments/PaymentMethodsPage'));
const AdsPage = lazy(() => import('../features/ads/AdsPage'));
const AdFormPage = lazy(() => import('../features/ads/AdFormPage'));
const ContactsPage = lazy(() => import('../features/contacts/ContactsPage'));
const ContactDetailPage = lazy(() => import('../features/contacts/ContactDetailPage'));
const ContactSettingsPage = lazy(() => import('../features/contacts/ContactSettingsPage'));
const SlidersPage = lazy(() => import('../features/sliders/SlidersPage'));
const SliderEditorPage = lazy(() => import('../features/sliders/SliderEditorPage'));
const FaqsPage = lazy(() => import('../features/faqs/FaqsPage'));
const FaqFormPage = lazy(() => import('../features/faqs/FaqFormPage'));
const FaqCategoriesPage = lazy(() => import('../features/faqs/FaqCategoriesPage'));
const NewslettersPage = lazy(() => import('../features/newsletters/NewslettersPage'));
const CampaignFormPage = lazy(() => import('../features/newsletters/CampaignFormPage'));
const CountriesPage = lazy(() => import('../features/locations/CountriesPage'));
const StatesPage = lazy(() => import('../features/locations/StatesPage'));
const CitiesPage = lazy(() => import('../features/locations/CitiesPage'));
const LocationRulesPage = lazy(() => import('../features/locations/LocationRulesPage'));
const MediaPage = lazy(() => import('../features/media/MediaPage'));
const ThemeBrandingPage = lazy(() => import('../features/appearance/ThemeBrandingPage'));
const MenusFooterPage = lazy(() => import('../features/appearance/MenusFooterPage'));
const HomepageLayoutPage = lazy(() => import('../features/appearance/HomepageLayoutPage'));
const CustomCodePage = lazy(() => import('../features/appearance/CustomCodePage'));
const ImportExportPage = lazy(() => import('../features/tools/ImportExportPage'));
const MaintenanceBackupPage = lazy(() => import('../features/tools/MaintenanceBackupPage'));
const ActivityLogPage = lazy(() => import('../features/tools/ActivityLogPage'));
const SettingsHubPage = lazy(() => import('../features/settings/SettingsHubPage'));
const SettingDetailPage = lazy(() => import('../features/settings/SettingDetailPage'));
const PlatformHubPage = lazy(() => import('../features/platform/PlatformHubPage'));
const PlatformDetailPage = lazy(() => import('../features/platform/PlatformDetailPage'));
const AdminProfilePage = lazy(() => import('../features/profile/AdminProfilePage'));

export default function AppRoutes() {
  return (
    <Suspense fallback={<div className="tw-p-6 tw-text-muted">Loading…</div>}>
      <Routes>
        <Route path="login" element={<AdminLoginPage />} />
        <Route path="register" element={<AdminRegisterPage />} />
        <Route element={<RequireAdminAuth />}>
          <Route element={<AdminLayout />}>
            <Route index element={<DashboardPage />} />
          <Route path="orders" element={<OrdersPage />} />
          <Route path="orders/create" element={<OrderFormPage />} />
          <Route path="orders/:id" element={<OrderDetailPage />} />
          <Route path="orders/:id/edit" element={<OrderFormPage />} />
          <Route path="report" element={<ReportPage />} />
          <Route path="incomplete-orders" element={<IncompleteOrdersPage />} />
          <Route path="incomplete-orders/:id" element={<IncompleteOrderDetailPage />} />
          <Route path="order-returns" element={<ReturnsPage />} />
          <Route path="shipments" element={<ShipmentsPage />} />
          <Route path="invoices" element={<InvoicesPage />} />
          <Route path="invoices/:id/edit" element={<InvoiceDetailPage />} />
          <Route path="products" element={<ProductsPage />} />
          <Route path="products/create" element={<ProductFormPage />} />
          <Route path="products/:id/edit" element={<ProductFormPage />} />
          <Route path="products/:id" element={<Navigate to="edit" replace />} />
          <Route path="product-prices" element={<ProductPricesPage />} />
          <Route path="product-inventory" element={<ProductInventoryPage />} />
          <Route path="categories" element={<CategoriesPage />} />
          <Route path="categories/create" element={<CategoryFormPage />} />
          <Route path="categories/:id/edit" element={<CategoryFormPage />} />
          <Route path="customers" element={<CustomersPage />} />
          <Route path="discounts" element={<DiscountsPage />} />
          <Route path="reviews" element={<ReviewsPage />} />
          <Route path="shipping" element={<ShippingPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="pages" element={<PagesPage />} />
          <Route path="blog" element={<BlogPage section="posts" />} />
          <Route path="blog/posts" element={<BlogPage section="posts" />} />
          <Route path="blog/categories" element={<BlogPage section="categories" />} />
          <Route path="blog/tags" element={<BlogPage section="tags" />} />
          <Route path="payments" element={<Navigate to="/ecommerce/payments/transactions" replace />} />
          <Route path="payments/transactions" element={<TransactionsPage />} />
          <Route path="payments/transactions/:id" element={<TransactionDetailPage />} />
          <Route path="payments/methods" element={<PaymentMethodsPage />} />
          <Route path="ads" element={<AdsPage />} />
          <Route path="ads/create" element={<AdFormPage />} />
          <Route path="ads/:id/edit" element={<AdFormPage />} />
          <Route path="contacts" element={<ContactsPage />} />
          <Route path="contacts/settings" element={<ContactSettingsPage />} />
          <Route path="contacts/:id" element={<ContactDetailPage />} />
          <Route path="sliders" element={<SlidersPage />} />
          <Route path="sliders/create" element={<SliderEditorPage />} />
          <Route path="sliders/:id/edit" element={<SliderEditorPage />} />
          <Route path="faqs" element={<FaqsPage />} />
          <Route path="faqs/create" element={<FaqFormPage />} />
          <Route path="faqs/:id/edit" element={<FaqFormPage />} />
          <Route path="faqs/categories" element={<FaqCategoriesPage />} />
          <Route path="newsletters" element={<NewslettersPage />} />
          <Route path="newsletters/campaigns/create" element={<CampaignFormPage />} />
          <Route path="newsletters/campaigns/:id/edit" element={<CampaignFormPage />} />
          <Route path="locations" element={<Navigate to="/ecommerce/locations/countries" replace />} />
          <Route path="locations/countries" element={<CountriesPage />} />
          <Route path="locations/states" element={<StatesPage />} />
          <Route path="locations/cities" element={<CitiesPage />} />
          <Route path="locations/rules" element={<LocationRulesPage />} />
          <Route path="media" element={<MediaPage />} />
          <Route path="appearance" element={<Navigate to="/ecommerce/appearance/theme" replace />} />
          <Route path="appearance/theme" element={<ThemeBrandingPage />} />
          <Route path="appearance/menus" element={<MenusFooterPage />} />
          <Route path="appearance/layout" element={<HomepageLayoutPage />} />
          <Route path="appearance/custom-code" element={<CustomCodePage />} />
          <Route path="tools" element={<Navigate to="/ecommerce/tools/import-export" replace />} />
          <Route path="tools/import-export" element={<ImportExportPage />} />
          <Route path="tools/maintenance" element={<MaintenanceBackupPage />} />
          <Route path="tools/activity-log" element={<ActivityLogPage />} />
          <Route path="settings" element={<SettingsHubPage />} />
          <Route path="settings/:section" element={<SettingDetailPage />} />
          <Route path="platform" element={<PlatformHubPage />} />
          <Route path="platform/users/profile" element={<AdminProfilePage />} />
          <Route path="platform/:module" element={<PlatformDetailPage />} />
          <Route path="profile" element={<AdminProfilePage />} />
          <Route path="*" element={<ComingSoonPage />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
}
