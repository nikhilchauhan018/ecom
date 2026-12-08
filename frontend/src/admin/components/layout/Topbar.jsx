import { useState, useSyncExternalStore } from 'react';
import Form from 'react-bootstrap/Form';
import { useNavigate } from 'react-router-dom';
import Icon from '../ui/Icon';
import { site } from '../../config/site';
import { adminAuthStore, isSafeAvatarSrc, logoutAdmin } from '../../services/api/adminAuth';

function IconButton({ icon, label, count, hideOnPhone, onClick }) {
  return (
    <button type="button" aria-label={label} onClick={onClick}
      className={`tw-relative tw-grid tw-h-11 tw-w-11 tw-cursor-pointer tw-place-items-center tw-border-0 tw-bg-transparent tw-text-[#dbe3f0] ${hideOnPhone ? 'tw-hidden sm:tw-grid' : ''}`}>
      <Icon name={icon} size={icon === 'menu' ? 24 : 20} />
      {count != null && count > 0 && (
        <b className="tw-absolute tw-right-0 tw-top-0.5 tw-grid tw-h-5 tw-min-w-5 tw-place-items-center tw-rounded-full tw-bg-danger tw-px-1 tw-text-[11px] tw-font-bold tw-text-white">{count}</b>
      )}
    </button>
  );
}

export default function Topbar({ onToggleNav, theme, onToggleTheme, searchRef }) {
  const navigate = useNavigate();
  const auth = useSyncExternalStore(adminAuthStore.subscribe, adminAuthStore.getSnapshot);
  const [signingOut, setSigningOut] = useState(false);

  const activeName = auth.admin?.name || site.owner.name;
  const activeEmail = auth.admin?.email || site.owner.email;
  const activeRole = auth.admin?.role || 'owner';
  const avatarSrc = isSafeAvatarSrc(auth.admin?.avatarUrl) ? auth.admin.avatarUrl : '';
  const initial = activeName.replace(/[^A-Za-z]/g, '').charAt(0).toUpperCase() || 'A';

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await logoutAdmin();
    } finally {
      setSigningOut(false);
      navigate('/ecommerce/login', { replace: true });
    }
  };

  return (
    <header className="tw-sticky tw-top-0 tw-z-[5] tw-flex tw-h-16 tw-items-center tw-gap-3 tw-bg-topbar tw-px-5 tw-text-white">
      <IconButton icon="menu" label="Toggle menu" onClick={onToggleNav} />
      <span className="tw-mr-3 tw-hidden tw-whitespace-nowrap tw-text-xl tw-font-semibold md:tw-inline">{site.name}</span>

      <div className="tw-relative tw-min-w-0 tw-flex-1 md:tw-flex-[0_1_400px]">
        <label className="visually-hidden-input" htmlFor="global-search">Search</label>
        <Form.Control id="global-search" ref={searchRef} type="search" placeholder="Search" autoComplete="off" maxLength={100}
          className="tw-h-11 tw-rounded-lg tw-border-[#35574d] tw-bg-[#183029] tw-pl-[14px] tw-pr-[14px] tw-text-sm tw-text-white placeholder:tw-text-[#b4bfd3] lg:tw-pr-[120px]" />
        <kbd className="tw-absolute tw-right-[10px] tw-top-3 tw-hidden tw-rounded-md tw-border tw-border-solid tw-border-[#35574d] tw-bg-transparent tw-px-1.5 tw-py-0.5 tw-text-xs tw-text-[#c3cde0] lg:tw-block">ctrl/cmd + k</kbd>
      </div>

      <span className="tw-hidden tw-flex-1 md:tw-block" />

      <a href={site.storeUrl} target="_blank" rel="noopener noreferrer"
        className="tw-inline-flex tw-h-11 tw-items-center tw-gap-2 tw-whitespace-nowrap tw-rounded-lg tw-border tw-border-solid tw-border-[#35574d] tw-px-[14px] tw-text-white hover:tw-bg-[#183029] hover:tw-text-white">
        <Icon name="globe" /><span className="tw-hidden md:tw-inline">View website</span>
      </a>

      <IconButton icon={theme === 'dark' ? 'sun' : 'moon'} label={theme === 'dark' ? 'Light mode' : 'Dark mode'} onClick={onToggleTheme} />
      <IconButton icon="bell" label="Notifications" onClick={() => navigate('/ecommerce/notifications')} />
      <IconButton icon="mail" label="Contact inquiries" onClick={() => navigate('/ecommerce/contacts')} hideOnPhone />
      <IconButton icon="cart" label="Orders" onClick={() => navigate('/ecommerce/orders')} hideOnPhone />

      {activeRole === 'owner' && (
        <IconButton
          icon="shield"
          label="Manage staff invites"
          onClick={() => navigate('/ecommerce/platform/users')}
          hideOnPhone
        />
      )}

      <div className="tw-ml-1 tw-flex tw-items-center tw-gap-[10px]">
        <button
          type="button"
          onClick={() => navigate('/ecommerce/profile')}
          aria-label="Open your admin profile"
          className="tw-flex tw-cursor-pointer tw-items-center tw-gap-[10px] tw-rounded-lg tw-border-0 tw-bg-transparent tw-p-1 tw-text-left tw-text-white tw-transition-colors hover:tw-bg-[#183029]"
        >
          {avatarSrc ? (
            <img
              src={avatarSrc}
              alt={`${activeName} avatar`}
              referrerPolicy="no-referrer"
              className="tw-h-10 tw-w-10 tw-rounded-lg tw-object-cover"
            />
          ) : (
            <div aria-hidden="true" className="tw-grid tw-h-10 tw-w-10 tw-place-items-center tw-rounded-lg tw-bg-gold tw-font-semibold tw-text-gold-ink">{initial}</div>
          )}
          <div className="tw-hidden tw-leading-[1.3] lg:tw-block">
            <strong className="tw-text-sm">{activeName}</strong><br />
            <small className="tw-text-[#b4bfd3]">{activeEmail}</small>
          </div>
        </button>
        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className="tw-ml-1 tw-inline-flex tw-h-9 tw-cursor-pointer tw-items-center tw-rounded-lg tw-border tw-border-solid tw-border-[#35574d] tw-bg-transparent tw-px-3 tw-text-xs tw-font-medium tw-text-[#dbe3f0] hover:tw-bg-[#183029] hover:tw-text-white disabled:tw-opacity-60"
        >
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
    </header>
  );
}

