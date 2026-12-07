import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import Form from 'react-bootstrap/Form';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import {
  adminAuthStore,
  createAdminInvite,
  listAdminInvites,
  revokeAdminInvite,
} from '../../services/api/adminAuth';
import { formatDateTime } from '../platform/platformUtils';

const ROLE_LABELS = {
  owner: 'Store Owner',
  manager: 'Store Manager',
  fulfillment: 'Fulfillment Staff',
  catalog: 'Catalog Editor',
};

const STATUS_STYLES = {
  active: 'tw-text-[var(--c-success-ink)]',
  used: 'tw-text-muted',
  revoked: 'tw-text-[var(--c-danger-ink)]',
  expired: 'tw-text-muted',
};

export default function AdminInvitesCard() {
  const auth = useSyncExternalStore(adminAuthStore.subscribe, adminAuthStore.getSnapshot);
  const isOwner = auth.admin?.role === 'owner';

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [admins, setAdmins] = useState([]);
  const [invites, setInvites] = useState([]);

  const [email, setEmail] = useState('');
  const [role, setRole] = useState('manager');
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState('');
  const [issuedCode, setIssuedCode] = useState(null);
  const [copiedMode, setCopiedMode] = useState('');
  const [notice, setNotice] = useState(null);

  const loadData = useCallback(async () => {
    if (!isOwner) return;
    setLoading(true);
    setError('');
    try {
      const data = await listAdminInvites();
      setAdmins(Array.isArray(data.admins) ? data.admins : []);
      setInvites(Array.isArray(data.invites) ? data.invites : []);
    } catch (err) {
      setError(err?.message || 'Unable to load admin invites.');
    } finally {
      setLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleGenerateInvite = async (event) => {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setNotice(null);
    setIssuedCode(null);
    setCopiedMode('');

    try {
      const result = await createAdminInvite({ email: email.trim(), role });
      setIssuedCode({
        code: result.inviteCode,
        email: result.invite?.email || email.trim().toLowerCase(),
        role: result.invite?.role || role,
        expiresAt: result.invite?.expiresAt,
      });
      setEmail('');
      setNotice({
        tone: 'success',
        text: 'Single-use invite code generated. Share it securely with your staff member.',
      });
      await loadData();
    } catch (err) {
      setNotice({
        tone: 'error',
        text: err?.message || 'Unable to generate invite code.',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async (mode) => {
    if (!issuedCode?.code) return;
    const text =
      mode === 'link'
        ? `${window.location.origin}/ecommerce/register?invite=${encodeURIComponent(issuedCode.code)}&email=${encodeURIComponent(issuedCode.email)}`
        : issuedCode.code;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      setTimeout(() => setCopiedMode(''), 2500);
    } catch {
      setNotice({
        tone: 'error',
        text: 'Clipboard copy is blocked in this browser. Select and copy the code manually.',
      });
    }
  };

  const handleRevoke = async (inviteId) => {
    if (revokingId) return;
    setRevokingId(inviteId);
    setNotice(null);
    try {
      await revokeAdminInvite(inviteId);
      setNotice({ tone: 'success', text: 'Invite code revoked. It can no longer be used.' });
      await loadData();
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to revoke invite code.' });
    } finally {
      setRevokingId('');
    }
  };

  if (!isOwner) {
    return (
      <Card title="Protected Admin Access">
        <div className="tw-flex tw-items-start tw-gap-3 tw-text-sm tw-text-muted">
          <span className="tw-mt-0.5 tw-text-brand">
            <Icon name="shield" size={18} />
          </span>
          <p className="tw-m-0">
            Public admin registration is locked. Only the Store Owner can generate or revoke
            single-use staff invite codes.
          </p>
        </div>
      </Card>
    );
  }

  return (
    <Card
      title="Protected Staff Invites & Verified Admin Accounts"
      headerRight={
        <Button type="button" variant="ghost" onClick={loadData} disabled={loading}>
          <Icon name="refresh" size={15} /> Refresh
        </Button>
      }
    >
      <div className="tw-flex tw-flex-col tw-gap-5">
        <p className="tw-m-0 tw-text-sm tw-text-muted">
          Public registration on <code>/ecommerce/register</code> is permanently locked. To add a
          trusted team member, issue a single-use invite code bound strictly to their email address.
          Each code expires in 24 hours and can only be used once.
        </p>

        {notice && (
          <div
            role={notice.tone === 'success' ? 'status' : 'alert'}
            className={`tw-rounded-lg tw-p-3 tw-text-sm ${
              notice.tone === 'success'
                ? 'tw-bg-[var(--c-success-bg)] tw-text-[var(--c-success-ink)]'
                : 'tw-bg-[var(--c-danger-bg)] tw-text-[var(--c-danger-ink)]'
            }`}
          >
            {notice.text}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="tw-rounded-lg tw-bg-[var(--c-danger-bg)] tw-p-3 tw-text-sm tw-text-[var(--c-danger-ink)]"
          >
            {error}
          </div>
        )}

        <Form onSubmit={handleGenerateInvite} className="tw-grid tw-grid-cols-1 tw-gap-3 md:tw-grid-cols-12 md:tw-items-end">
          <Form.Group controlId="invite-staff-email" className="md:tw-col-span-6">
            <Form.Label className="tw-text-sm tw-font-medium">Staff email address</Form.Label>
            <Form.Control
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="manager@yourstore.in"
              maxLength={140}
              className="tw-h-11 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
            />
          </Form.Group>

          <Form.Group controlId="invite-staff-role" className="md:tw-col-span-3">
            <Form.Label className="tw-text-sm tw-font-medium">Staff role</Form.Label>
            <Form.Select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="tw-h-11 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
            >
              <option value="manager">Store Manager</option>
              <option value="fulfillment">Fulfillment Staff</option>
              <option value="catalog">Catalog Editor</option>
            </Form.Select>
          </Form.Group>

          <div className="md:tw-col-span-3">
            <Button type="submit" variant="primary" loading={creating} className="tw-h-11 tw-w-full">
              <Icon name="shield" size={15} /> Issue invite code
            </Button>
          </div>
        </Form>

        {issuedCode && (
          <div className="tw-rounded-xl tw-border tw-border-solid tw-border-line tw-bg-page tw-p-4">
            <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-3">
              <div>
                <div className="tw-text-xs tw-font-semibold tw-uppercase tw-tracking-wide tw-text-muted">
                  One-time invite code for {issuedCode.email} ({ROLE_LABELS[issuedCode.role] || issuedCode.role})
                </div>
                <div className="tw-mt-1 tw-font-mono tw-text-lg tw-font-semibold tw-tracking-wider tw-text-ink">
                  {issuedCode.code}
                </div>
                <div className="tw-mt-1 tw-text-xs tw-text-muted">
                  Copy this code now — for security, the server stores only its cryptographic hash
                  and will not display it again. Send them to <code>/ecommerce/register</code>.
                </div>
              </div>
              <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
                <Button type="button" variant="brandOutline" onClick={() => handleCopy('code')}>
                  <Icon name={copiedMode === 'code' ? 'check' : 'copy'} size={15} />
                  {copiedMode === 'code' ? 'Code copied' : 'Copy code'}
                </Button>
                <Button type="button" variant="primary" onClick={() => handleCopy('link')}>
                  <Icon name={copiedMode === 'link' ? 'check' : 'link'} size={15} />
                  {copiedMode === 'link' ? 'Link copied' : 'Copy invite link'}
                </Button>
              </div>
            </div>
          </div>
        )}

        <div className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-2">
          <div>
            <h3 className="tw-mb-2 tw-text-sm tw-font-semibold tw-text-ink">
              Verified Admin Login Accounts ({admins.length})
            </h3>
            {admins.length === 0 ? (
              <p className="tw-text-xs tw-text-muted">No verified admin accounts loaded.</p>
            ) : (
              <div className="tw-overflow-x-auto tw-rounded-lg tw-border tw-border-solid tw-border-line">
                <table className="table tw-mb-0 tw-align-middle tw-text-xs">
                  <thead>
                    <tr>
                      <th>Admin</th>
                      <th>Role</th>
                      <th>Last Login</th>
                    </tr>
                  </thead>
                  <tbody>
                    {admins.map((entry) => (
                      <tr key={entry.id}>
                        <td>
                          <div className="tw-font-medium tw-text-ink">{entry.name}</div>
                          <div className="tw-text-muted">{entry.email}</div>
                        </td>
                        <td className="tw-whitespace-nowrap">
                          {ROLE_LABELS[entry.role] || entry.role}
                        </td>
                        <td className="tw-whitespace-nowrap tw-tabular-nums tw-text-muted">
                          {entry.lastLoginAt ? formatDateTime(entry.lastLoginAt) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div>
            <h3 className="tw-mb-2 tw-text-sm tw-font-semibold tw-text-ink">
              Staff Invite Codes ({invites.length})
            </h3>
            {invites.length === 0 ? (
              <p className="tw-text-xs tw-text-muted">
                No invite codes issued yet. Generate one above when you want to onboard a teammate.
              </p>
            ) : (
              <div className="tw-overflow-x-auto tw-rounded-lg tw-border tw-border-solid tw-border-line">
                <table className="table tw-mb-0 tw-align-middle tw-text-xs">
                  <thead>
                    <tr>
                      <th>Invited Email</th>
                      <th>Status</th>
                      <th className="tw-text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invites.map((inv) => (
                      <tr key={inv.id}>
                        <td>
                          <div className="tw-font-medium tw-text-ink">{inv.email}</div>
                          <div className="tw-text-muted">
                            {ROLE_LABELS[inv.role] || inv.role} · Expires {formatDateTime(inv.expiresAt)}
                          </div>
                        </td>
                        <td className="tw-whitespace-nowrap">
                          <span className={`tw-font-medium tw-capitalize ${STATUS_STYLES[inv.status] || 'tw-text-muted'}`}>
                            {inv.status}
                          </span>
                        </td>
                        <td className="tw-whitespace-nowrap tw-text-right">
                          {inv.status === 'active' ? (
                            <Button
                              type="button"
                              variant="ghost"
                              disabled={revokingId === inv.id}
                              onClick={() => handleRevoke(inv.id)}
                            >
                              {revokingId === inv.id ? 'Revoking…' : 'Revoke'}
                            </Button>
                          ) : (
                            <span className="tw-text-muted">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
