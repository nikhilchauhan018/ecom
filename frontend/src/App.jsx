import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';

import StoreRoutes from './client/routes/StoreRoutes';
import ErrorBoundary from './admin/components/common/ErrorBoundary';

// Admin code is loaded only when an /ecommerce route is visited directly.
const AppRoutes = lazy(() => import('./admin/routes/AppRoutes'));

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          {/* Direct-access Admin Back-Office Routes (no storefront links or /admin redirect) */}
          <Route
            path="/ecommerce/*"
            element={(
              <Suspense fallback={<div className="tw-p-6 tw-text-muted">Loading…</div>}>
                <AppRoutes />
              </Suspense>
            )}
          />

          {/* Customer-Facing Storefront Routes */}
          <Route path="/*" element={<StoreRoutes />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
