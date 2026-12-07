import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import AdminAuthLayout from './AdminAuthLayout';
import {
  adminAuthStore,
  fetchAdminAuthStatus,
  registerInvitedAdmin,
  setupStoreOwner,
  validatePasswordClient,
} from '../../services/api/adminAuth';

const INPUT_CLASS =
  'tw-block tw-h-11 tw-w-full tw-rounded-xl tw-border tw-border-solid tw-border-[#c5d4e8] tw-bg-white tw-px-3.5 tw-text-sm tw-text-[#0b1e3d] placeholder:tw-text-[#7c8ea8] tw-shadow-sm tw-transition-colors tw-duration-150 focus:tw-border-[#1a407a] focus:tw-outline-none focus:tw-ring-2 focus:tw-ring-[#1a407a]/20';

export default function AdminRegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const auth = useSyncExternalStore(
    adminAuthStore.subscribe,
    adminAuthStore.getSnapshot,
    adminAuthStore.getSnapshot,
  );

  const initialInvite = (searchParams.get('invite') || '').trim().toUpperCase();
  const initialEmail = (searchParams.get('email') || '').trim();

  const [status, setStatus] = useState({
    loaded: false,
    ownerExists: false,
    setupCodeRequired: false,
    error: '',
  });
  const [statusRetryKey, setStatusRetryKey] = useState(0);
  const [name, setName] = useState('');
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [inviteCode, setInviteCode] = useState(initialInvite);
  const [showInviteForm, setShowInviteForm] = useState(Boolean(initialInvite));
  const [setupCode, setSetupCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetchAdminAuthStatus()
      .then((data) => {
        if (!active) return;
        setStatus({
          loaded: true,
          ownerExists: Boolean(data.ownerExists),
          setupCodeRequired: Boolean(data.setupCodeRequired),
          error: '',
        });
      })
      .catch(() => {
        if (active) {
          setStatus({
            loaded: true,
            ownerExists: true,
            setupCodeRequired: false,
            error: 'Unable to verify access right now. Please try again shortly.',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [statusRetryKey]);

  if (auth.status === 'authenticated' && auth.admin) {
    return <Navigate to="/ecommerce" replace />;
  }

  const checks = validatePasswordClient(password);
  const passedCount = [
    checks.minLength,
    checks.hasUpper,
    checks.hasLower,
    checks.hasNumber,
  ].filter(Boolean).length;
  const passwordValid = passedCount === 4;
  const passwordsMatch = Boolean(password) && password === confirmPassword;
  const isInitialSetup = status.loaded && !status.error && !status.ownerExists;

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setError('');

    if (!passwordValid) {
      setError('Please meet all password strength requirements.');
      return;
    }
    if (!passwordsMatch) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      if (isInitialSetup) {
        await setupStoreOwner({ name, email, password, setupCode });
      } else {
        await registerInvitedAdmin({ name, email, password, inviteCode });
      }
      const nextPath = location.state?.from?.pathname?.startsWith('/ecommerce')
        ? location.state.from.pathname
        : '/ecommerce';
      navigate(nextPath, { replace: true });
    } catch (err) {
      setError(err?.message || 'Unable to complete registration.');
      setSubmitting(false);
    }
  };

  if (!status.loaded) {
    return (
      <AdminAuthLayout eyebrow="Admin Access" title="Verifying console status">
        <div className="tw-space-y-3">
          <div className="tw-h-11 tw-animate-pulse tw-rounded-xl tw-bg-[#edf2f9]" />
          <div className="tw-h-11 tw-animate-pulse tw-rounded-xl tw-bg-[#edf2f9]" />
          <div className="tw-h-11 tw-animate-pulse tw-rounded-xl tw-bg-[#edf2f9]" />
        </div>
      </AdminAuthLayout>
    );
  }

  if (status.error) {
    return (
      <AdminAuthLayout
        eyebrow="Access Temporarily Unavailable"
        title="Unable to verify access"
        subtitle="We could not verify console status right now. Registration remains locked until verification succeeds."
      >
        <div
          role="alert"
          className="tw-mb-5 tw-rounded-xl tw-border tw-border-solid tw-border-[#f5c2c0] tw-bg-[#fef2f2] tw-px-3.5 tw-py-3 tw-text-xs tw-font-medium tw-leading-relaxed tw-text-[#991b1b]"
        >
          {status.error}
        </div>
        <button
          type="button"
          onClick={() => {
            setStatus({ loaded: false, ownerExists: true, setupCodeRequired: false, error: '' });
            setStatusRetryKey((k) => k + 1);
          }}
          className="tw-inline-flex tw-h-11 tw-w-full tw-cursor-pointer tw-items-center tw-justify-center tw-rounded-xl tw-border-0 tw-bg-[#0e274d] tw-px-5 tw-text-sm tw-font-semibold tw-text-white tw-shadow-md tw-transition-colors tw-duration-150 hover:tw-bg-[#16386b]"
        >
          Try Again
        </button>
      </AdminAuthLayout>
    );
  }

  if (!isInitialSetup && !showInviteForm) {
    return (
      <AdminAuthLayout
        eyebrow="Registration Locked"
        title="Public sign-up is disabled"
        subtitle="The Store Owner account is already active. Unauthorized registrations are blocked automatically on the server."
        footer={(
          <span>
            Already an authorized administrator?{' '}
            <Link
              to="/ecommerce/login"
              className="tw-font-semibold tw-text-[#0e274d] tw-no-underline hover:tw-text-[#16386b] hover:tw-underline"
            >
              Sign in here
            </Link>
          </span>
        )}
      >
        <p className="tw-m-0 tw-mb-5 tw-border-0 tw-border-t tw-border-solid tw-border-[#e5ecf5] tw-pt-4 tw-text-[13px] tw-leading-relaxed tw-text-[#4b5e7a]">
          To onboard a teammate, the Store Owner issues a single-use, 24-hour invite code locked
          strictly to that person&apos;s email address from inside the dashboard.
        </p>

        <div className="tw-flex tw-flex-col tw-gap-3">
          <Link
            to="/ecommerce/login"
            className="tw-inline-flex tw-h-11 tw-w-full tw-items-center tw-justify-center tw-rounded-xl tw-bg-[#0e274d] tw-px-5 tw-text-sm tw-font-semibold tw-text-white tw-no-underline tw-shadow-md tw-transition-colors tw-duration-150 hover:tw-bg-[#16386b] hover:tw-text-white"
          >
            Go to Admin Sign In
          </Link>
          <button
            type="button"
            onClick={() => setShowInviteForm(true)}
            className="tw-inline-flex tw-h-11 tw-w-full tw-cursor-pointer tw-items-center tw-justify-center tw-rounded-xl tw-border tw-border-solid tw-border-[#c5d4e8] tw-bg-white tw-px-5 tw-text-sm tw-font-semibold tw-text-[#0e274d] tw-transition-colors tw-duration-150 hover:tw-bg-[#f4f7fc]"
          >
            I have a Store Owner Invite Code
          </button>
        </div>
      </AdminAuthLayout>
    );
  }

  return (
    <AdminAuthLayout
      eyebrow={isInitialSetup ? 'One-Time Owner Setup' : 'Invite-Only Onboarding'}
      title={isInitialSetup ? 'Claim Store Owner access' : 'Activate staff account'}
      subtitle={
        isInitialSetup
          ? 'Create your primary Store Owner account. Public admin registration locks permanently as soon as you finish.'
          : 'Enter the single-use invite code issued by the Store Owner along with your invited email address.'
      }
      footer={(
        <span>
          Already have an admin account?{' '}
          <Link
            to="/ecommerce/login"
            className="tw-font-semibold tw-text-[#0e274d] tw-no-underline hover:tw-text-[#16386b] hover:tw-underline"
          >
            Sign in
          </Link>
        </span>
      )}
    >
      <form onSubmit={handleSubmit} className="tw-flex tw-flex-col tw-gap-3.5" noValidate>
        {isInitialSetup && status.setupCodeRequired && (
          <div>
            <label
              htmlFor="admin-setup-secret"
              className="tw-mb-1.5 tw-block tw-text-xs tw-font-semibold tw-text-[#0f2544]"
            >
              Admin Setup Secret
            </label>
            <input
              id="admin-setup-secret"
              type="password"
              required
              value={setupCode}
              onChange={(event) => {
                setSetupCode(event.target.value);
                if (error) setError('');
              }}
              placeholder="Enter server setup secret"
              className={INPUT_CLASS}
            />
          </div>
        )}

        {!isInitialSetup && (
          <div>
            <label
              htmlFor="admin-invite-code"
              className="tw-mb-1.5 tw-block tw-text-xs tw-font-semibold tw-text-[#0f2544]"
            >
              Owner Invite Code
            </label>
            <input
              id="admin-invite-code"
              type="text"
              required
              autoComplete="off"
              value={inviteCode}
              onChange={(event) => {
                setInviteCode(event.target.value.toUpperCase());
                if (error) setError('');
              }}
              placeholder="INV-XXXX-XXXX-XXXX-XXXX"
              className={`${INPUT_CLASS} tw-font-['JetBrains_Mono',monospace] tw-uppercase tw-tracking-wider`}
            />
          </div>
        )}

        <div>
          <label
            htmlFor="admin-reg-name"
            className="tw-mb-1.5 tw-block tw-text-xs tw-font-semibold tw-text-[#0f2544]"
          >
            Full name
          </label>
          <input
            id="admin-reg-name"
            type="text"
            autoComplete="name"
            required
            maxLength={80}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError('');
            }}
            placeholder={isInitialSetup ? 'e.g. Nikhil Chauhan' : 'Your full name'}
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label
            htmlFor="admin-reg-email"
            className="tw-mb-1.5 tw-block tw-text-xs tw-font-semibold tw-text-[#0f2544]"
          >
            {isInitialSetup ? 'Owner email' : 'Invited email address'}
          </label>
          <input
            id="admin-reg-email"
            type="email"
            autoComplete="email"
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
            htmlFor="admin-reg-password"
            className="tw-mb-1.5 tw-block tw-text-xs tw-font-semibold tw-text-[#0f2544]"
          >
            Password
          </label>
          <div className="tw-relative">
            <input
              id="admin-reg-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              maxLength={128}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (error) setError('');
              }}
              placeholder="Minimum 10 characters"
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

          {/* Segmented live password strength meter */}
          <div className="tw-mt-2 tw-grid tw-grid-cols-4 tw-gap-1.5" aria-hidden="true">
            {[1, 2, 3, 4].map((step) => (
              <span
                key={step}
                className={`tw-h-1 tw-rounded-full tw-transition-colors tw-duration-150 ${
                  passedCount >= step
                    ? passedCount === 4
                      ? 'tw-bg-[#15803d]'
                      : 'tw-bg-[#255290]'
                    : 'tw-bg-[#dce5f2]'
                }`}
              />
            ))}
          </div>

          <ul className="tw-mt-2 tw-mb-0 tw-p-0 tw-list-none tw-grid tw-grid-cols-1 min-[360px]:tw-grid-cols-2 tw-gap-x-3 tw-gap-y-1 tw-text-[11px]">
            {[
              [checks.minLength, '10+ characters'],
              [checks.hasUpper, '1 uppercase letter'],
              [checks.hasLower, '1 lowercase letter'],
              [checks.hasNumber, '1 number'],
            ].map(([ok, label]) => (
              <li
                key={label}
                className={ok ? 'tw-font-semibold tw-text-[#15803d]' : 'tw-text-[#5a6d89]'}
              >
                {ok ? '✓' : '·'} {label}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <label
            htmlFor="admin-reg-confirm"
            className="tw-mb-1.5 tw-block tw-text-xs tw-font-semibold tw-text-[#0f2544]"
          >
            Confirm password
          </label>
          <input
            id="admin-reg-confirm"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            required
            maxLength={128}
            value={confirmPassword}
            onChange={(event) => {
              setConfirmPassword(event.target.value);
              if (error) setError('');
            }}
            placeholder="Re-enter password"
            className={INPUT_CLASS}
          />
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
          disabled={submitting}
          className="tw-mt-1 tw-inline-flex tw-h-11 tw-w-full tw-cursor-pointer tw-items-center tw-justify-center tw-rounded-xl tw-border-0 tw-bg-[#0e274d] tw-px-5 tw-text-sm tw-font-semibold tw-text-white tw-shadow-md tw-transition-colors tw-duration-150 hover:tw-bg-[#16386b] disabled:tw-cursor-not-allowed disabled:tw-opacity-55"
        >
          {submitting
            ? 'Creating secure account…'
            : isInitialSetup
              ? 'Claim Store Owner & Lock Registration'
              : 'Activate Staff Account'}
        </button>
      </form>
    </AdminAuthLayout>
  );
}
