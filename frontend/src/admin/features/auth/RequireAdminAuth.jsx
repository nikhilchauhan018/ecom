import { useEffect, useState, useSyncExternalStore } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import {
  adminAuthStore,
  fetchAdminAuthStatus,
  verifyAdminSession,
} from '../../services/api/adminAuth';

export default function RequireAdminAuth() {
  const location = useLocation();
  const auth = useSyncExternalStore(
    adminAuthStore.subscribe,
    adminAuthStore.getSnapshot,
    adminAuthStore.getSnapshot,
  );
  const [checkState, setCheckState] = useState({ done: false, ownerExists: true });

  useEffect(() => {
    let active = true;
    const run = async () => {
      if (adminAuthStore.getToken()) {
        const verified = await verifyAdminSession();
        if (active && verified) {
          setCheckState({ done: true, ownerExists: true });
          return;
        }
      }
      try {
        const status = await fetchAdminAuthStatus();
        if (active) {
          setCheckState({ done: true, ownerExists: Boolean(status.ownerExists) });
        }
      } catch {
        if (active) {
          setCheckState({ done: true, ownerExists: true });
        }
      }
    };
    run();
    return () => {
      active = false;
    };
  }, [auth.status]);

  if (auth.status === 'authenticated' && auth.admin) {
    return <Outlet />;
  }

  if (!checkState.done) {
    return (
      <div className="tw-min-h-screen tw-bg-page tw-flex tw-items-center tw-justify-center tw-p-6">
        <p role="status" className="tw-text-sm tw-text-muted">
          Verifying admin access…
        </p>
      </div>
    );
  }

  const target = checkState.ownerExists ? '/ecommerce/login' : '/ecommerce/register';
  return <Navigate to={target} replace state={{ from: location }} />;
}
