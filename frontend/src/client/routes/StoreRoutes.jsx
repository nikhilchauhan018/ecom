import React, { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import StoreLayout from '../layouts/StoreLayout';
import HomePage from '../features/home/HomePage';
import RequireAuth from '../features/auth/RequireAuth';
import ShopPage from '../features/shop/ShopPage';
import ProductPage from '../features/product/ProductPage';
import CartPage from '../features/cart/CartPage';
import CheckoutPage from '../features/checkout/CheckoutPage';

const StoreSubPage = lazy(() => import('../features/placeholder/StoreSubPage'));
const CategoriesPage = lazy(() => import('../features/collections/CategoriesPage'));
const SeasonsPage = lazy(() => import('../features/collections/SeasonsPage'));
const WishlistPage = lazy(() => import('../features/wishlist/WishlistPage'));
const BlogListPage = lazy(() => import('../features/blog/BlogListPage'));
const BlogPostPage = lazy(() => import('../features/blog/BlogPostPage'));
const FaqsPage = lazy(() => import('../features/faqs/FaqsPage'));
const CheckoutSuccessPage = lazy(() => import('../features/checkout/CheckoutSuccessPage'));
const LoginPage = lazy(() => import('../features/auth/LoginPage'));
const AccountPage = lazy(() => import('../features/account/AccountPage'));
const ProfilePage = lazy(() => import('../features/account/ProfilePage'));
const AddressesPage = lazy(() => import('../features/account/AddressesPage'));
const AddressFormPage = lazy(() => import('../features/account/AddressFormPage'));
const NotificationsPage = lazy(() => import('../features/account/NotificationsPage'));
const SecurityPage = lazy(() => import('../features/account/SecurityPage'));
const DeleteAccountPage = lazy(() => import('../features/account/DeleteAccountPage'));
const OrdersPage = lazy(() => import('../features/orders/OrdersPage'));
const OrderDetailPage = lazy(() => import('../features/orders/OrderDetailPage'));
const ReturnsPage = lazy(() => import('../features/returns/ReturnsPage'));
const ReturnRequestPage = lazy(() => import('../features/returns/ReturnRequestPage'));
const ContentPage = lazy(() => import('../features/content/ContentPage'));
const CmsPageView = lazy(() => import('../features/content/CmsPageView'));

export function StoreRoutes() {
  return (
    <Suspense fallback={<div className="tw-p-8 tw-text-center tw-text-muted">Loading...</div>}>
      <Routes>
        <Route element={<StoreLayout />}>
          <Route index element={<HomePage />} />
          <Route path="shop" element={<ShopPage />} />
          <Route path="categories" element={<CategoriesPage />} />
          <Route path="categories/:slug" element={<CategoriesPage />} />
          <Route path="seasons" element={<SeasonsPage />} />
          <Route path="seasons/:slug" element={<SeasonsPage />} />
          <Route path="product/:slug" element={<ProductPage />} />
          <Route path="wishlist" element={<WishlistPage />} />
          <Route path="cart" element={<CartPage />} />
          <Route path="checkout" element={<CheckoutPage />} />
          <Route path="checkout/success/:orderId" element={<CheckoutSuccessPage />} />
          <Route path="search" element={<ShopPage />} />

          {/* Public editorial & help */}
          <Route path="blog" element={<BlogListPage />} />
          <Route path="blog/:slug" element={<BlogPostPage />} />
          <Route path="faqs" element={<FaqsPage />} />
          <Route path="login" element={<LoginPage />} />
          <Route path="about" element={<ContentPage pageId="about" />} />
          <Route path="contact" element={<ContentPage pageId="contact" />} />
          <Route path="policies/shipping" element={<ContentPage pageId="shipping" />} />
          <Route path="policies/returns" element={<ContentPage pageId="returns" />} />
          <Route path="policies/privacy" element={<ContentPage pageId="privacy" />} />
          <Route path="policies/terms" element={<ContentPage pageId="terms" />} />
          <Route path="page/:slug" element={<CmsPageView />} />

          {/* Signed-in only: private components never mount for anonymous visitors */}
          <Route element={<RequireAuth />}>
            <Route path="account" element={<AccountPage />} />
            <Route path="account/profile" element={<ProfilePage />} />
            <Route path="account/addresses" element={<AddressesPage />} />
            <Route path="account/addresses/new" element={<AddressFormPage />} />
            <Route path="account/addresses/:id" element={<AddressFormPage />} />
            <Route path="account/notifications" element={<NotificationsPage />} />
            <Route path="account/security" element={<SecurityPage />} />
            <Route path="account/delete" element={<DeleteAccountPage />} />
            <Route path="orders" element={<OrdersPage />} />
            <Route path="orders/:id" element={<OrderDetailPage />} />
            <Route path="orders/:id/track" element={<OrderDetailPage />} />
            <Route path="returns" element={<ReturnsPage />} />
            <Route path="returns/new" element={<ReturnRequestPage />} />
          </Route>

          <Route path=":slug" element={<CmsPageView />} />
          <Route path="*" element={<StoreSubPage title="Page Not Found" />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export default StoreRoutes;
