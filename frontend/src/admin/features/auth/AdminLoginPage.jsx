import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import AdminAuthLayout from './AdminAuthLayout';
import {
  adminAuthStore,
  fetchAdminAuthStatus,
  loginAdmin,
} from '../../services/api/adminAuth';

function safeReturnPath(locationState) {
  const candidate = locationState?.from?.pathname;
  if (
    typeof candidate === 'string' &&
    candidate.startsWith('/ecommerce') &&
    !candidate.startsWith('/ecommerce/login') &&
    !candidate.startsWith('/ecommerce/register')
  ) {
    return `${candidate}${locationState?.from?.search || ''}`;
  }
  return '/ecommerce';
}

const INPUT_CLASS =
  'tw-block tw-h-11 tw-w-full tw-rounded-xl tw-border tw-border-solid tw-border-[#c5d4e8] tw-bg-white tw-px-3.5 tw-text-sm tw-text-[#0b1e3d] placeholder:tw-text-[#7c8ea8] tw-shadow-sm tw-transition-colors tw-duration-150 focus:tw-border-[#1a407a] focus:tw-outline-none focus:tw-ring-2 focus:tw-ring-[#1a407a]/20';

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const auth = useSyncExternalStore(
    adminAuthStore.subscribe,
    adminAuthStore.getSnapshot,
    adminAuthStore.getSnapshot,
  );

  const [statusInfo, setStatusInfo] = useState({ loaded: false, ownerExists: true });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetchAdminAuthStatus()
      .then((data) => {
        if (active) setStatusInfo({ loaded: true, ownerExists: Boolean(data.ownerExists) });
      })
      .catch(() => {
        if (active) setStatusInfo({ loaded: true, ownerExists: true });
      });
    return () => {
      active = false;
    };
  }, []);

  if (auth.status === 'authenticated' && auth.admin) {
    return <Navigate to={safeReturnPath(location.state)} replace />;
  }

  if (statusInfo.loaded && !statusInfo.ownerExists) {
    return <Navigate to="/ecommerce/register" replace state={location.state} />;
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      await loginAdmin({ email, password });
      navigate(safeReturnPath(location.state), { replace: true });
    } catch (err) {
      setError(err?.message || 'Unable to sign in. Please verify your credentials.');
      setSubmitting(false);
    }
  };

  return (
    <AdminAuthLayout
      eyebrow="Administrator Sign In"
      title="Welcome back"
      subtitle="Sign in with your verified Store Owner or invited staff credentials to access operations."
      footer={(
        <span>
          Have a single-use Owner Invite Code?{' '}
          <Link
            to="/ecommerce/register"
            className="tw-font-semibold tw-text-[#0e274d] tw-no-underline hover:tw-text-[#16386b] hover:tw-underline"
          >
            Activate staff account
          </Link>
        </span>
      )}
    >
      <form onSubmit={handleSubmit} className="tw-flex tw-flex-col tw-gap-4" noValidate>
        <div>
          <label
            htmlFor="admin-login-email"
            className="tw-mb-1.5 tw-block tw-text-xs tw-font-semibold tw-text-[#0f2544]"
          >
            Email address
          </label>
          <input
            id="admin-login-email"
            type="email"
            autoComplete="username"
            required
            maxLength={140}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (error) setError('');
            }}
            placeholder="owner@clothceiling.com"
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label
            htmlFor="admin-login-password"
            className="tw-mb-1.5 tw-block tw-text-xs tw-font-semibold tw-text-[#0f2544]"
          >
            Password
          </label>
          <div className="tw-relative">
            <input
              id="admin-login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              maxLength={128}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (error) setError('');
              }}
              placeholder="Enter your password"
              className={`${INPUT_CLASS} tw-pr-16`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="tw-absolute tw-right-2.5 tw-top-1/2 -tw-translate-y-1/2 tw-cursor-pointer tw-border-0 tw-bg-transparent tw-px-2 tw-py-1 tw-text-xs tw-font-semibold tw-text-[#255290] hover:tw-text-[#0b1e3d]"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="tw-rounded-xl tw-border tw-border-solid tw-border-[#f5c2c0] tw-bg-[#fef2f2] tw-px-3.5 tw-py-2.5 tw-text-xs tw-font-medium tw-text-[#991b1b]"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || !email.trim() || !password}
          className="tw-mt-1 tw-inline-flex tw-h-11 tw-w-full tw-cursor-pointer tw-items-center tw-justify-center tw-rounded-xl tw-border-0 tw-bg-[#0e274d] tw-px-5 tw-text-sm tw-font-semibold tw-text-white tw-shadow-md tw-transition-colors tw-duration-150 hover:tw-bg-[#16386b] disabled:tw-cursor-not-allowed disabled:tw-opacity-55"
        >
          {submitting ? 'Signing in…' : 'Sign in to Dashboard'}
        </button>
      </form>
    </AdminAuthLayout>
  );
}
