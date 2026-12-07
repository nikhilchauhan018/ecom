import { useMemo, useState } from 'react';
import Form from 'react-bootstrap/Form';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useResource } from '../../hooks/useResource';
import {
  deleteAdminUser,
  listAdminUsers,
  saveAdminUser,
  toggleAdminUserStatus,
} from '../../services/api/platform';
import { formatDateTime } from './platformUtils';
import AdminInvitesCard from '../auth/AdminInvitesCard';

export default function AdminUsersView() {
  const { data, error, reload } = useResource(listAdminUsers, null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [notice, setNotice] = useState(null);

  const roles = useMemo(() => data?.roles || [], [data]);
  const users = useMemo(() => data?.users || [], [data]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter && u.roleId !== roleFilter) return false;
      if (statusFilter && u.status !== statusFilter) return false;
      if (q && !`${u.name} ${u.email} ${u.roleName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [users, search, roleFilter, statusFilter]);

  const openCreate = () => {
    setNotice(null);
    setConfirmDeleteId(null);
    const defaultRole = roles.find((r) => !r.system)?.id || roles[0]?.id || 'role-owner';
    setDraft({
      id: null,
      name: '',
      email: '',
      roleId: defaultRole,
      status: 'active',
      twoFactorEnabled: false,
      isPrimaryOwner: false,
    });
  };

  const openEdit = (user) => {
    setNotice(null);
    setConfirmDeleteId(null);
    setDraft({
      id: user.id,
      name: user.name,
      email: user.email,
      roleId: user.roleId,
      status: user.status,
      twoFactorEnabled: Boolean(user.twoFactorEnabled),
      isPrimaryOwner: Boolean(user.isPrimaryOwner),
    });
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (!draft || saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const saved = await saveAdminUser(draft);
      setNotice({
        tone: 'success',
        text: draft.id ? `Updated "${saved.name}".` : `Added "${saved.name}" to admin users.`,
      });
      setDraft(null);
      reload();
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to save admin user.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (user) => {
    setSaving(true);
    setNotice(null);
    try {
      const result = await toggleAdminUserStatus(user.id);
      setNotice({
        tone: 'success',
        text:
          result.status === 'suspended'
            ? `${user.name} has been suspended.`
            : `${user.name} is active again.`,
      });
      reload();
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to update user status.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (userId) => {
    setSaving(true);
    setNotice(null);
    try {
      await deleteAdminUser(userId);
      setConfirmDeleteId(null);
      if (draft?.id === userId) setDraft(null);
      setNotice({ tone: 'success', text: 'Admin user removed.' });
      reload();
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to remove admin user.' });
    } finally {
      setSaving(false);
    }
  };

  if (error) return <LoadError message="Unable to load admin users." onRetry={reload} />;
  if (!data) return <LoadingBlock label="Loading admin users" className="tw-h-56" />;

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <AdminInvitesCard />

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

      {draft && (
        <Card title={draft.id ? `Edit Admin User — ${draft.name}` : 'Add Admin User'}>
          <Form onSubmit={handleSave} className="tw-flex tw-flex-col tw-gap-4">
            <div className="tw-grid tw-grid-cols-1 tw-gap-4 md:tw-grid-cols-3">
              <Form.Group controlId="admin-user-name">
                <Form.Label className="tw-text-sm tw-font-medium">Full name</Form.Label>
                <Form.Control
                  required
                  value={draft.name}
                  onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="e.g. Aarav Sharma"
                  className="tw-h-11 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
                />
              </Form.Group>

              <Form.Group controlId="admin-user-email">
                <Form.Label className="tw-text-sm tw-font-medium">Email address</Form.Label>
                <Form.Control
                  required
                  type="email"
                  value={draft.email}
                  onChange={(e) => setDraft((prev) => ({ ...prev, email: e.target.value }))}
                  placeholder="team@yourstore.in"
                  className="tw-h-11 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
                />
              </Form.Group>

              <Form.Group controlId="admin-user-role">
                <Form.Label className="tw-text-sm tw-font-medium">Assigned role</Form.Label>
                <Form.Select
                  disabled={draft.isPrimaryOwner}
                  value={draft.roleId}
                  onChange={(e) => setDraft((prev) => ({ ...prev, roleId: e.target.value }))}
                  className="tw-h-11 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
                >
                  {roles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name}
                    </option>
                  ))}
                </Form.Select>
              </Form.Group>
            </div>

            <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-3">
              <Form.Check
                type="switch"
                id="admin-user-2fa"
                label="Require two-factor authentication (2FA) on backend login"
                checked={draft.twoFactorEnabled}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, twoFactorEnabled: e.target.checked }))
                }
                className="tw-text-sm"
              />

              <div className="tw-flex tw-items-center tw-gap-2">
                <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" loading={saving}>
                  {draft.id ? 'Save user' : 'Add user'}
                </Button>
              </div>
            </div>
          </Form>
        </Card>
      )}

      <Card
        title="Team Accounts"
        headerRight={
          <Button type="button" variant="primary" onClick={openCreate}>
            <Icon name="plus" size={15} /> Add admin user
          </Button>
        }
      >
        <div className="tw-mb-4 tw-flex tw-flex-wrap tw-items-center tw-gap-3">
          <Form.Control
            type="search"
            aria-label="Search admin users"
            placeholder="Search by name, email, or role..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="tw-h-11 tw-min-w-[220px] tw-flex-1 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
          />

          <Form.Select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="tw-h-11 tw-w-48 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
          >
            <option value="">All roles</option>
            {roles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name}
              </option>
            ))}
          </Form.Select>

          <Form.Select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="tw-h-11 tw-w-40 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </Form.Select>
        </div>

        {filteredUsers.length === 0 ? (
          <p className="tw-py-8 tw-text-center tw-text-sm tw-text-muted">
            No team accounts match your current filter.
          </p>
        ) : (
          <div className="tw-overflow-x-auto">
            <table className="table tw-mb-0 tw-align-middle tw-text-sm">
              <thead>
                <tr>
                  <th className="tw-font-medium">Name &amp; Email</th>
                  <th className="tw-font-medium">Role</th>
                  <th className="tw-font-medium">Status &amp; 2FA</th>
                  <th className="tw-font-medium">Last Active</th>
                  <th className="tw-text-right tw-font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <div className="tw-font-medium tw-text-ink">
                        {user.name}
                        {user.isPrimaryOwner && (
                          <span className="tw-ml-2 tw-text-xs tw-font-normal tw-text-muted">
                            · Primary Owner
                          </span>
                        )}
                      </div>
                      <div className="tw-text-xs tw-text-muted">{user.email}</div>
                    </td>
                    <td className="tw-whitespace-nowrap tw-text-ink">{user.roleName}</td>
                    <td className="tw-whitespace-nowrap">
                      <span
                        className={
                          user.status === 'active'
                            ? 'tw-font-medium tw-text-[var(--c-success-ink)]'
                            : 'tw-font-medium tw-text-[var(--c-danger-ink)]'
                        }
                      >
                        {user.status === 'active' ? 'Active' : 'Suspended'}
                      </span>
                      <span className="tw-mx-1.5 tw-text-muted">·</span>
                      <span className="tw-text-xs tw-text-muted">
                        {user.twoFactorEnabled ? '2FA On' : '2FA Off'}
                      </span>
                    </td>
                    <td className="tw-whitespace-nowrap tw-tabular-nums tw-text-muted">
                      {formatDateTime(user.lastActiveAt)}
                    </td>
                    <td className="tw-whitespace-nowrap tw-text-right">
                      <div className="tw-inline-flex tw-items-center tw-gap-2">
                        <Button type="button" variant="brandOutline" onClick={() => openEdit(user)}>
                          Edit
                        </Button>
                        {!user.isPrimaryOwner && (
                          <>
                            <Button
                              type="button"
                              variant="ghost"
                              disabled={saving}
                              onClick={() => handleToggleStatus(user)}
                            >
                              {user.status === 'active' ? 'Suspend' : 'Activate'}
                            </Button>
                            {confirmDeleteId === user.id ? (
                              <>
                                <Button
                                  type="button"
                                  variant="danger"
                                  disabled={saving}
                                  onClick={() => handleDelete(user.id)}
                                >
                                  Confirm
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  onClick={() => setConfirmDeleteId(null)}
                                >
                                  Cancel
                                </Button>
                              </>
                            ) : (
                              <Button
                                type="button"
                                variant="ghost"
                                disabled={saving}
                                onClick={() => setConfirmDeleteId(user.id)}
                              >
                                Remove
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
