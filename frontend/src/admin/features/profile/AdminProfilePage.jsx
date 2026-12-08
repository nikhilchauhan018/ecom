import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Form from 'react-bootstrap/Form';
import { useOutletContext } from 'react-router-dom';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Icon from '../../components/ui/Icon';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import {
  changeAdminPassword,
  deleteAdminAvatar,
  fetchAdminProfile,
  isSafeAvatarSrc,
  revokeOtherAdminSessions,
  updateAdminPreferences,
  updateAdminProfile,
  uploadAdminAvatar,
  validatePasswordClient,
} from '../../services/api/adminAuth';

const TABS = [
  { id: 'profile', label: 'User profile', icon: 'user' },
  { id: 'avatar', label: 'Avatar', icon: 'camera' },
  { id: 'password', label: 'Change password', icon: 'lock' },
  { id: 'preferences', label: 'Preferences', icon: 'cog' },
];

const LANGUAGE_OPTIONS = [
  { value: 'en-IN', label: 'English (India)' },
  { value: 'en-US', label: 'English (United States)' },
  { value: 'hi-IN', label: 'Hindi (India)' },
];

const TIMEZONE_OPTIONS = [
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST, UTC+5:30)' },
  { value: 'UTC', label: 'UTC (Coordinated Universal Time)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST, UTC+4:00)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (SGT, UTC+8:00)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { value: 'America/New_York', label: 'America/New_York (EST/EDT)' },
];

const DATE_FORMAT_OPTIONS = [
  { value: 'DD/MM/YYYY', label: 'DD/MM/YYYY (e.g. 07/12/2026)' },
  { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD (e.g. 2026-12-07)' },
  { value: 'MMM DD, YYYY', label: 'MMM DD, YYYY (e.g. Dec 07, 2026)' },
];

const ROLE_LABELS = {
  owner: 'Store Owner',
  manager: 'Store Manager',
  fulfillment: 'Fulfillment Staff',
  catalog: 'Catalog Editor',
};

function NoticeBanner({ notice }) {
  if (!notice) return null;
  const isSuccess = notice.tone === 'success';
  return (
    <div
      role={isSuccess ? 'status' : 'alert'}
      className={`tw-mb-5 tw-rounded-lg tw-border tw-border-solid tw-px-4 tw-py-3 tw-text-sm ${
        isSuccess
          ? 'tw-border-[var(--c-success-ink)]/20 tw-bg-[var(--c-success-bg)] tw-text-[var(--c-success-ink)]'
          : 'tw-border-[var(--c-danger-ink)]/20 tw-bg-[var(--c-danger-bg)] tw-text-[var(--c-danger-ink)]'
      }`}
    >
      {notice.text}
    </div>
  );
}

export default function AdminProfilePage() {
  const layoutContext = useOutletContext() || {};
  const setTheme = layoutContext.setTheme;

  const [activeTab, setActiveTab] = useState('profile');
  const [admin, setAdmin] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState(null);

  // User Profile tab state
  const [profileForm, setProfileForm] = useState({
    firstName: '',
    lastName: '',
    username: '',
    email: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // Avatar tab state
  const fileInputRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [savingAvatar, setSavingAvatar] = useState(false);

  // Password tab state
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
    revokeOtherSessions: true,
  });
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  // Preferences tab state
  const [prefsForm, setPrefsForm] = useState({
    theme: 'light',
    language: 'en-IN',
    timezone: 'Asia/Kolkata',
    dateFormat: 'DD/MM/YYYY',
    notifyOrders: true,
    notifyLowStock: true,
    notifySecurity: true,
    notifyReviews: true,
  });
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);

  const hydrateFromAdmin = useCallback((record) => {
    if (!record) return;
    setAdmin(record);
    setProfileForm({
      firstName: record.firstName || '',
      lastName: record.lastName || '',
      username: record.username || '',
      email: record.email || '',
    });
    if (record.preferences) {
      setPrefsForm({
        theme: record.preferences.theme || 'light',
        language: record.preferences.language || 'en-IN',
        timezone: record.preferences.timezone || 'Asia/Kolkata',
        dateFormat: record.preferences.dateFormat || 'DD/MM/YYYY',
        notifyOrders: Boolean(record.preferences.notifyOrders),
        notifyLowStock: Boolean(record.preferences.notifyLowStock),
        notifySecurity: Boolean(record.preferences.notifySecurity),
        notifyReviews: Boolean(record.preferences.notifyReviews),
      });
    }
  }, []);

  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchAdminProfile()
      .then((data) => {
        if (cancelled) return;
        hydrateFromAdmin(data);
        setLoadError('');
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err?.message || 'Unable to load your profile.');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hydrateFromAdmin, reloadTick]);

  const loadProfile = useCallback(() => {
    setLoading(true);
    setLoadError('');
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const pwdChecks = useMemo(
    () => validatePasswordClient(passwordForm.newPassword),
    [passwordForm.newPassword],
  );
  const pwdReady =
    pwdChecks.minLength &&
    pwdChecks.hasUpper &&
    pwdChecks.hasLower &&
    pwdChecks.hasNumber &&
    passwordForm.currentPassword.length > 0 &&
    passwordForm.newPassword === passwordForm.confirmPassword;

  const displayName = admin?.name || 'Admin';
  const initials = displayName.replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase() || 'A';
  const safeStoredAvatar = isSafeAvatarSrc(admin?.avatarUrl) ? admin.avatarUrl : '';
  const shownAvatarSrc = previewUrl || safeStoredAvatar;
  const maxAvatarLimitLabel = admin?.mediaStorage === 'cloudinary' ? '2 MB' : '512 KB';

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    setNotice(null);
  };

  const handleSaveProfile = async (event) => {
    event.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    setNotice(null);
    try {
      const updated = await updateAdminProfile(profileForm);
      hydrateFromAdmin(updated);
      setNotice({ tone: 'success', text: 'Profile details updated successfully.' });
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to update profile.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleFilePick = (file) => {
    setNotice(null);
    if (!file) return;
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setNotice({ tone: 'error', text: 'Please select a PNG, JPEG, or WebP image.' });
      return;
    }
    const maxBytes = admin?.mediaStorage === 'cloudinary' ? 2 * 1024 * 1024 : 512 * 1024;
    if (file.size > maxBytes) {
      setNotice({
        tone: 'error',
        text: `Image must be ${maxAvatarLimitLabel} or smaller.`,
      });
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleUploadAvatar = async () => {
    if (!selectedFile || savingAvatar) return;
    setSavingAvatar(true);
    setNotice(null);
    try {
      const updated = await uploadAdminAvatar(selectedFile);
      hydrateFromAdmin(updated);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl('');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setNotice({ tone: 'success', text: 'Profile avatar updated.' });
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to upload avatar.' });
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (savingAvatar) return;
    setSavingAvatar(true);
    setNotice(null);
    try {
      const updated = await deleteAdminAvatar();
      hydrateFromAdmin(updated);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl('');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setNotice({ tone: 'success', text: 'Profile avatar removed.' });
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to remove avatar.' });
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleSavePassword = async (event) => {
    event.preventDefault();
    if (savingPassword) return;
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setNotice({ tone: 'error', text: 'New password and confirmation do not match.' });
      return;
    }
    setSavingPassword(true);
    setNotice(null);
    try {
      const result = await changeAdminPassword(passwordForm);
      if (result.admin) hydrateFromAdmin(result.admin);
      setPasswordForm({
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
        revokeOtherSessions: true,
      });
      const revokedText =
        result.revokedOtherSessions > 0
          ? ` Signed out ${result.revokedOtherSessions} other active session(s).`
          : '';
      setNotice({
        tone: 'success',
        text: `Password updated successfully.${revokedText}`,
      });
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to update password.' });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSavePreferences = async (event) => {
    event.preventDefault();
    if (savingPrefs) return;
    setSavingPrefs(true);
    setNotice(null);
    try {
      const updated = await updateAdminPreferences(prefsForm);
      hydrateFromAdmin(updated);
      if (typeof setTheme === 'function' && updated?.preferences?.theme) {
        setTheme(updated.preferences.theme);
      }
      setNotice({ tone: 'success', text: 'Preferences saved.' });
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to save preferences.' });
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleRevokeOtherSessions = async () => {
    if (revokingSessions) return;
    setRevokingSessions(true);
    setNotice(null);
    try {
      const result = await revokeOtherAdminSessions();
      if (result.admin) hydrateFromAdmin(result.admin);
      setNotice({
        tone: 'success',
        text:
          result.revokedOtherSessions > 0
            ? `Signed out ${result.revokedOtherSessions} other active device(s).`
            : 'No other active sessions were found.',
      });
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to revoke sessions.' });
    } finally {
      setRevokingSessions(false);
    }
  };

  if (loading) {
    return <LoadingBlock label="Loading user profile" className="tw-h-64" />;
  }

  if (loadError) {
    return <LoadError message={loadError} onRetry={loadProfile} />;
  }

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-3">
        <Breadcrumb
          items={[
            { label: 'Dashboard', to: '/ecommerce' },
            { label: 'System', to: '/ecommerce/platform' },
            { label: 'Users', to: '/ecommerce/platform/users' },
            { label: displayName },
          ]}
        />
        <span className="tw-text-xs tw-text-muted">
          {ROLE_LABELS[admin?.role] || admin?.role}
          <span aria-hidden="true" className="tw-mx-1.5">·</span>
          Active account
        </span>
      </header>

      <section className="tw-rounded-card tw-border tw-border-solid tw-border-line tw-bg-card">
        {/* Top Tab Navigation matching clean system-user profile layout */}
        <div
          role="tablist"
          aria-label="Account sections"
          className="tw-flex tw-items-center tw-gap-1 tw-overflow-x-auto tw-border-b tw-border-solid tw-border-line tw-bg-page/40 tw-px-5 tw-pt-3"
        >
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleTabChange(tab.id)}
                className={`tw-inline-flex tw-min-h-11 tw-shrink-0 tw-cursor-pointer tw-items-center tw-gap-2 tw-whitespace-nowrap tw-rounded-t-lg tw-border tw-border-b-0 tw-border-solid tw-px-4 tw-py-2.5 tw-text-sm tw-font-medium tw-transition-colors ${
                  isActive
                    ? '-tw-mb-px tw-border-line tw-bg-card tw-text-ink'
                    : 'tw-border-transparent tw-bg-transparent tw-text-muted hover:tw-text-ink'
                }`}
              >
                <Icon name={tab.icon} size={17} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="tw-p-6">
          <NoticeBanner notice={notice} />

          {/* Tab 1: User Profile */}
          {activeTab === 'profile' && (
            <Form onSubmit={handleSaveProfile} className="tw-flex tw-flex-col tw-gap-6">
              <div className="tw-grid tw-grid-cols-1 tw-gap-5 md:tw-grid-cols-2">
                <Form.Group controlId="profile-first-name">
                  <Form.Label className="tw-mb-2 tw-text-sm tw-font-medium tw-text-ink">
                    First Name <span className="tw-text-danger">*</span>
                  </Form.Label>
                  <Form.Control
                    required
                    maxLength={40}
                    value={profileForm.firstName}
                    onChange={(e) =>
                      setProfileForm((prev) => ({ ...prev, firstName: e.target.value }))
                    }
                    placeholder="First name"
                    className="tw-h-11 tw-rounded-lg tw-border-field tw-bg-page tw-text-sm tw-text-ink"
                  />
                </Form.Group>

                <Form.Group controlId="profile-last-name">
                  <Form.Label className="tw-mb-2 tw-text-sm tw-font-medium tw-text-ink">
                    Last Name
                  </Form.Label>
                  <Form.Control
                    maxLength={40}
                    value={profileForm.lastName}
                    onChange={(e) =>
                      setProfileForm((prev) => ({ ...prev, lastName: e.target.value }))
                    }
                    placeholder="Last name"
                    className="tw-h-11 tw-rounded-lg tw-border-field tw-bg-page tw-text-sm tw-text-ink"
                  />
                </Form.Group>

                <Form.Group controlId="profile-username">
                  <Form.Label className="tw-mb-2 tw-text-sm tw-font-medium tw-text-ink">
                    Username <span className="tw-text-danger">*</span>
                  </Form.Label>
                  <Form.Control
                    required
                    minLength={3}
                    maxLength={40}
                    value={profileForm.username}
                    onChange={(e) =>
                      setProfileForm((prev) => ({ ...prev, username: e.target.value }))
                    }
                    placeholder="Username"
                    className="tw-h-11 tw-rounded-lg tw-border-field tw-bg-page tw-text-sm tw-text-ink"
                  />
                </Form.Group>

                <Form.Group controlId="profile-email">
                  <Form.Label className="tw-mb-2 tw-text-sm tw-font-medium tw-text-ink">
                    Email <span className="tw-text-danger">*</span>
                  </Form.Label>
                  <Form.Control
                    required
                    type="email"
                    maxLength={140}
                    value={profileForm.email}
                    onChange={(e) =>
                      setProfileForm((prev) => ({ ...prev, email: e.target.value }))
                    }
                    placeholder="admin@store.com"
                    className="tw-h-11 tw-rounded-lg tw-border-field tw-bg-page tw-text-sm tw-text-ink"
                  />
                </Form.Group>
              </div>

              <div className="tw-flex tw-items-center tw-justify-end tw-border-t tw-border-solid tw-border-line tw-pt-5">
                <Button type="submit" variant="primary" loading={savingProfile}>
                  <Icon name="checkCircle" size={17} />
                  <span>Update</span>
                </Button>
              </div>
            </Form>
          )}

          {/* Tab 2: Avatar */}
          {activeTab === 'avatar' && (
            <div className="tw-flex tw-flex-col tw-gap-6">
              <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-5">
                {shownAvatarSrc ? (
                  <img
                    src={shownAvatarSrc}
                    alt={`${displayName} avatar`}
                    referrerPolicy="no-referrer"
                    className="tw-h-24 tw-w-24 tw-rounded-xl tw-border tw-border-solid tw-border-line tw-object-cover"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="tw-grid tw-h-24 tw-w-24 tw-place-items-center tw-rounded-xl tw-bg-gold tw-text-2xl tw-font-semibold tw-text-gold-ink"
                  >
                    {initials}
                  </div>
                )}

                <div className="tw-min-w-0 tw-flex-1">
                  <h2 className="tw-text-base tw-font-semibold tw-text-ink">{displayName}</h2>
                  <p className="tw-mt-1 tw-text-sm tw-text-muted">
                    Upload a PNG, JPEG, or WebP photo up to {maxAvatarLimitLabel}. Square images
                    crop cleanest in the top bar.
                  </p>
                  <div className="tw-mt-3 tw-flex tw-flex-wrap tw-items-center tw-gap-2.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="tw-hidden"
                      onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
                    />
                    <Button
                      type="button"
                      variant="brandOutline"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Icon name="upload" size={16} />
                      <span>Choose image</span>
                    </Button>
                    {safeStoredAvatar && (
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={savingAvatar}
                        onClick={handleRemoveAvatar}
                      >
                        <Icon name="trash" size={16} />
                        <span>Remove avatar</span>
                      </Button>
                    )}
                  </div>
                  {selectedFile && (
                    <p className="tw-mt-2 tw-text-xs tw-text-muted">
                      Selected: <strong className="tw-text-ink">{selectedFile.name}</strong> (
                      {Math.max(1, Math.round(selectedFile.size / 1024))} KB)
                    </p>
                  )}
                </div>
              </div>

              <div className="tw-flex tw-items-center tw-justify-end tw-border-t tw-border-solid tw-border-line tw-pt-5">
                <Button
                  type="button"
                  variant="primary"
                  disabled={!selectedFile}
                  loading={savingAvatar}
                  onClick={handleUploadAvatar}
                >
                  <Icon name="checkCircle" size={17} />
                  <span>Save Avatar</span>
                </Button>
              </div>
            </div>
          )}

          {/* Tab 3: Change Password */}
          {activeTab === 'password' && (
            <Form onSubmit={handleSavePassword} className="tw-flex tw-flex-col tw-gap-6">
              <div className="tw-grid tw-grid-cols-1 tw-gap-5 md:tw-grid-cols-2">
                <Form.Group controlId="current-password" className="md:tw-col-span-2 md:tw-max-w-md">
                  <Form.Label className="tw-mb-2 tw-text-sm tw-font-medium tw-text-ink">
                    Current Password <span className="tw-text-danger">*</span>
                  </Form.Label>
                  <Form.Control
                    required
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={passwordForm.currentPassword}
                    onChange={(e) =>
                      setPasswordForm((prev) => ({ ...prev, currentPassword: e.target.value }))
                    }
                    placeholder="Enter current password"
                    className="tw-h-11 tw-rounded-lg tw-border-field tw-bg-page tw-text-sm tw-text-ink"
                  />
                </Form.Group>

                <Form.Group controlId="new-password">
                  <Form.Label className="tw-mb-2 tw-text-sm tw-font-medium tw-text-ink">
                    New Password <span className="tw-text-danger">*</span>
                  </Form.Label>
                  <Form.Control
                    required
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={passwordForm.newPassword}
                    onChange={(e) =>
                      setPasswordForm((prev) => ({ ...prev, newPassword: e.target.value }))
                    }
                    placeholder="Minimum 10 characters"
                    className="tw-h-11 tw-rounded-lg tw-border-field tw-bg-page tw-text-sm tw-text-ink"
                  />
                </Form.Group>

                <Form.Group controlId="confirm-password">
                  <Form.Label className="tw-mb-2 tw-text-sm tw-font-medium tw-text-ink">
                    Confirm New Password <span className="tw-text-danger">*</span>
                  </Form.Label>
                  <Form.Control
                    required
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={passwordForm.confirmPassword}
                    onChange={(e) =>
                      setPasswordForm((prev) => ({ ...prev, confirmPassword: e.target.value }))
                    }
                    placeholder="Re-enter new password"
                    className="tw-h-11 tw-rounded-lg tw-border-field tw-bg-page tw-text-sm tw-text-ink"
                  />
                </Form.Group>
              </div>

              <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-x-5 tw-gap-y-2 tw-text-xs">
                {[
                  { ok: pwdChecks.minLength, label: '10+ characters' },
                  { ok: pwdChecks.hasUpper, label: 'Uppercase letter' },
                  { ok: pwdChecks.hasLower, label: 'Lowercase letter' },
                  { ok: pwdChecks.hasNumber, label: 'Number' },
                ].map((rule) => (
                  <span
                    key={rule.label}
                    className={
                      rule.ok ? 'tw-font-medium tw-text-[var(--c-success-ink)]' : 'tw-text-muted'
                    }
                  >
                    {rule.ok ? '✓' : '○'} {rule.label}
                  </span>
                ))}
              </div>

              <div className="tw-flex tw-flex-col tw-gap-2.5">
                <Form.Check
                  type="checkbox"
                  id="show-passwords"
                  label="Show passwords"
                  checked={showPasswords}
                  onChange={(e) => setShowPasswords(e.target.checked)}
                  className="tw-text-sm tw-text-muted"
                />
                <Form.Check
                  type="switch"
                  id="revoke-other-sessions"
                  label="Sign out all other active devices after changing password"
                  checked={passwordForm.revokeOtherSessions}
                  onChange={(e) =>
                    setPasswordForm((prev) => ({
                      ...prev,
                      revokeOtherSessions: e.target.checked,
                    }))
                  }
                  className="tw-text-sm tw-text-ink"
                />
              </div>

              <div className="tw-flex tw-items-center tw-justify-end tw-border-t tw-border-solid tw-border-line tw-pt-5">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={!pwdReady}
                  loading={savingPassword}
                >
                  <Icon name="checkCircle" size={17} />
                  <span>Update Password</span>
                </Button>
              </div>
            </Form>
          )}

          {/* Tab 4: Preferences */}
          {activeTab === 'preferences' && (
            <Form onSubmit={handleSavePreferences} className="tw-flex tw-flex-col tw-gap-6">
              <div className="tw-grid tw-grid-cols-1 tw-gap-5 md:tw-grid-cols-2">
                <Form.Group controlId="pref-theme">
                  <Form.Label className="tw-mb-2 tw-text-sm tw-font-medium tw-text-ink">
                    Interface Theme
                  </Form.Label>
                  <Form.Select
                    value={prefsForm.theme}
                    onChange={(e) =>
                      setPrefsForm((prev) => ({ ...prev, theme: e.target.value }))
                    }
                    className="tw-h-11 tw-rounded-lg tw-border-field tw-bg-page tw-text-sm tw-text-ink"
                  >
                    <option value="light">Light mode</option>
                    <option value="dark">Dark mode</option>
                  </Form.Select>
                </Form.Group>

                <Form.Group controlId="pref-language">
                  <Form.Label className="tw-mb-2 tw-text-sm tw-font-medium tw-text-ink">
                    Language
                  </Form.Label>
                  <Form.Select
                    value={prefsForm.language}
                    onChange={(e) =>
                      setPrefsForm((prev) => ({ ...prev, language: e.target.value }))
                    }
                    className="tw-h-11 tw-rounded-lg tw-border-field tw-bg-page tw-text-sm tw-text-ink"
                  >
                    {LANGUAGE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Form.Select>
                </Form.Group>

                <Form.Group controlId="pref-timezone">
                  <Form.Label className="tw-mb-2 tw-text-sm tw-font-medium tw-text-ink">
                    Timezone
                  </Form.Label>
                  <Form.Select
                    value={prefsForm.timezone}
                    onChange={(e) =>
                      setPrefsForm((prev) => ({ ...prev, timezone: e.target.value }))
                    }
                    className="tw-h-11 tw-rounded-lg tw-border-field tw-bg-page tw-text-sm tw-text-ink"
                  >
                    {TIMEZONE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Form.Select>
                </Form.Group>

                <Form.Group controlId="pref-date-format">
                  <Form.Label className="tw-mb-2 tw-text-sm tw-font-medium tw-text-ink">
                    Date Format
                  </Form.Label>
                  <Form.Select
                    value={prefsForm.dateFormat}
                    onChange={(e) =>
                      setPrefsForm((prev) => ({ ...prev, dateFormat: e.target.value }))
                    }
                    className="tw-h-11 tw-rounded-lg tw-border-field tw-bg-page tw-text-sm tw-text-ink"
                  >
                    {DATE_FORMAT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Form.Select>
                </Form.Group>
              </div>

              <div className="tw-border-t tw-border-solid tw-border-line tw-pt-5">
                <h2 className="tw-mb-3 tw-text-sm tw-font-semibold tw-text-ink">
                  Notification Preferences
                </h2>
                <div className="tw-grid tw-grid-cols-1 tw-gap-3 md:tw-grid-cols-2">
                  {[
                    { key: 'notifyOrders', label: 'New orders and COD confirmation alerts' },
                    { key: 'notifyLowStock', label: 'Low-stock inventory alerts' },
                    { key: 'notifySecurity', label: 'Admin sign-in and password security alerts' },
                    { key: 'notifyReviews', label: 'Customer reviews awaiting approval' },
                  ].map((item) => (
                    <Form.Check
                      key={item.key}
                      type="switch"
                      id={`pref-${item.key}`}
                      label={item.label}
                      checked={prefsForm[item.key]}
                      onChange={(e) =>
                        setPrefsForm((prev) => ({ ...prev, [item.key]: e.target.checked }))
                      }
                      className="tw-text-sm tw-text-ink"
                    />
                  ))}
                </div>
              </div>

              <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-3 tw-border-t tw-border-solid tw-border-line tw-pt-5">
                <div>
                  <div className="tw-text-sm tw-font-medium tw-text-ink">
                    Active sessions:{' '}
                    <span className="tw-tabular-nums">{admin?.activeSessionsCount ?? 1}</span>
                  </div>
                  <p className="tw-mb-0 tw-text-xs tw-text-muted">
                    Keep your current browser signed in while revoking access on other devices.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={(admin?.activeSessionsCount ?? 1) <= 1}
                  loading={revokingSessions}
                  onClick={handleRevokeOtherSessions}
                >
                  Sign out other devices
                </Button>
              </div>

              <div className="tw-flex tw-items-center tw-justify-end tw-border-t tw-border-solid tw-border-line tw-pt-5">
                <Button type="submit" variant="primary" loading={savingPrefs}>
                  <Icon name="checkCircle" size={17} />
                  <span>Update</span>
                </Button>
              </div>
            </Form>
          )}
        </div>
      </section>
    </div>
  );
}
