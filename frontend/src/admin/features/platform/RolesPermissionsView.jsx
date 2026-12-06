import { useState } from 'react';
import Form from 'react-bootstrap/Form';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useResource } from '../../hooks/useResource';
import { deleteRole, listRoles, saveRole } from '../../services/api/platform';
import {
  ACTION_LABELS,
  PERMISSION_MODULES,
  buildAllPermissions,
  countGrantedPermissions,
  formatDateTime,
  normalizePermissions,
} from './platformUtils';

function emptyDraft() {
  return {
    id: null,
    name: '',
    description: '',
    system: false,
    permissions: buildAllPermissions(false),
  };
}

export default function RolesPermissionsView() {
  const { data: roles, error, reload } = useResource(listRoles, null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [notice, setNotice] = useState(null);

  const openCreate = () => {
    setNotice(null);
    setConfirmDeleteId(null);
    setDraft(emptyDraft());
  };

  const openEdit = (role) => {
    setNotice(null);
    setConfirmDeleteId(null);
    setDraft({
      id: role.id,
      name: role.name,
      description: role.description || '',
      system: Boolean(role.system),
      permissions: normalizePermissions(role.permissions),
    });
  };

  const togglePermission = (moduleId, action) => {
    if (!draft || draft.system) return;
    setDraft((prev) => ({
      ...prev,
      permissions: {
        ...prev.permissions,
        [moduleId]: {
          ...prev.permissions[moduleId],
          [action]: !prev.permissions[moduleId]?.[action],
        },
      },
    }));
  };

  const toggleModuleAll = (mod) => {
    if (!draft || draft.system) return;
    const allChecked = mod.actions.every((action) => draft.permissions?.[mod.id]?.[action]);
    const nextModule = {};
    for (const action of mod.actions) {
      nextModule[action] = !allChecked;
    }
    setDraft((prev) => ({
      ...prev,
      permissions: {
        ...prev.permissions,
        [mod.id]: nextModule,
      },
    }));
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (!draft || saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const saved = await saveRole(draft);
      setNotice({
        tone: 'success',
        text: draft.id ? `Updated role "${saved.name}".` : `Created role "${saved.name}".`,
      });
      setDraft(null);
      reload();
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to save role.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (roleId) => {
    setSaving(true);
    setNotice(null);
    try {
      await deleteRole(roleId);
      setConfirmDeleteId(null);
      if (draft?.id === roleId) setDraft(null);
      setNotice({ tone: 'success', text: 'Role deleted.' });
      reload();
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to delete role.' });
    } finally {
      setSaving(false);
    }
  };

  if (error) return <LoadError message="Unable to load admin roles." onRetry={reload} />;
  if (!roles) return <LoadingBlock label="Loading admin roles" className="tw-h-56" />;

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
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

      <Card
        title="Admin Roles"
        headerRight={
          <Button type="button" variant="primary" onClick={openCreate}>
            <Icon name="plus" size={15} /> New role
          </Button>
        }
      >
        <div className="tw-overflow-x-auto">
          <table className="table tw-mb-0 tw-align-middle tw-text-sm">
            <thead>
              <tr>
                <th className="tw-font-medium">Role</th>
                <th className="tw-font-medium">Permissions</th>
                <th className="tw-font-medium">Assigned Users</th>
                <th className="tw-font-medium">Last Updated</th>
                <th className="tw-text-right tw-font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {roles.map((role) => {
                const { granted, total } = countGrantedPermissions(role.permissions);
                return (
                  <tr key={role.id}>
                    <td>
                      <div className="tw-font-medium tw-text-ink">{role.name}</div>
                      <div className="tw-text-xs tw-text-muted">{role.description || '—'}</div>
                    </td>
                    <td className="tw-whitespace-nowrap tw-tabular-nums tw-text-ink">
                      {granted} / {total} enabled
                    </td>
                    <td className="tw-whitespace-nowrap tw-tabular-nums tw-text-muted">
                      {role.userCount} {role.userCount === 1 ? 'user' : 'users'}
                    </td>
                    <td className="tw-whitespace-nowrap tw-tabular-nums tw-text-muted">
                      {formatDateTime(role.updatedAt)}
                    </td>
                    <td className="tw-whitespace-nowrap tw-text-right">
                      <div className="tw-inline-flex tw-items-center tw-gap-2">
                        <Button type="button" variant="brandOutline" onClick={() => openEdit(role)}>
                          {role.system ? 'View' : 'Edit'}
                        </Button>
                        {!role.system && (
                          confirmDeleteId === role.id ? (
                            <>
                              <Button
                                type="button"
                                variant="danger"
                                disabled={saving}
                                onClick={() => handleDelete(role.id)}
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
                              onClick={() => setConfirmDeleteId(role.id)}
                            >
                              Delete
                            </Button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {draft && (
        <Card title={draft.id ? `Role Permissions — ${draft.name}` : 'Create Admin Role'}>
          <Form onSubmit={handleSave} className="tw-flex tw-flex-col tw-gap-5">
            <div className="tw-grid tw-grid-cols-1 tw-gap-4 md:tw-grid-cols-2">
              <Form.Group controlId="role-name">
                <Form.Label className="tw-text-sm tw-font-medium">Role name</Form.Label>
                <Form.Control
                  required
                  disabled={draft.system}
                  value={draft.name}
                  onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="e.g. Support Agent"
                  className="tw-h-11 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
                />
              </Form.Group>

              <Form.Group controlId="role-description">
                <Form.Label className="tw-text-sm tw-font-medium">Description</Form.Label>
                <Form.Control
                  value={draft.description}
                  onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Briefly describe what this role manages"
                  className="tw-h-11 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
                />
              </Form.Group>
            </div>

            {draft.system && (
              <p className="tw-m-0 tw-text-sm tw-text-muted">
                Store Owner always retains full access across every module to prevent accidental lockout.
              </p>
            )}

            <div className="tw-overflow-x-auto">
              <table className="table tw-mb-0 tw-align-middle tw-text-sm">
                <thead>
                  <tr>
                    <th className="tw-font-medium">Module</th>
                    <th className="tw-font-medium">Permissions</th>
                    {!draft.system && <th className="tw-text-right tw-font-medium">Quick toggle</th>}
                  </tr>
                </thead>
                <tbody>
                  {PERMISSION_MODULES.map((mod) => {
                    const allEnabled = mod.actions.every((action) => draft.permissions?.[mod.id]?.[action]);
                    return (
                      <tr key={mod.id}>
                        <td className="tw-min-w-[220px]">
                          <div className="tw-font-medium tw-text-ink">{mod.label}</div>
                          <div className="tw-text-xs tw-text-muted">{mod.description}</div>
                        </td>
                        <td>
                          <div className="tw-flex tw-flex-wrap tw-gap-4">
                            {mod.actions.map((action) => (
                              <Form.Check
                                key={action}
                                type="checkbox"
                                id={`perm-${mod.id}-${action}`}
                                label={ACTION_LABELS[action]}
                                disabled={draft.system}
                                checked={Boolean(draft.permissions?.[mod.id]?.[action])}
                                onChange={() => togglePermission(mod.id, action)}
                                className="tw-text-sm"
                              />
                            ))}
                          </div>
                        </td>
                        {!draft.system && (
                          <td className="tw-whitespace-nowrap tw-text-right">
                            <button
                              type="button"
                              onClick={() => toggleModuleAll(mod)}
                              className="link-brand tw-border-0 tw-bg-transparent tw-p-0 tw-text-xs tw-font-medium"
                            >
                              {allEnabled ? 'Clear row' : 'Select all'}
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-end tw-gap-2">
              <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={saving}>
                {draft.id ? 'Save changes' : 'Create role'}
              </Button>
            </div>
          </Form>
        </Card>
      )}
    </div>
  );
}
