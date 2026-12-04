import { useState } from 'react';
import { Link } from 'react-router-dom';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import Pill from '../../components/ui/Pill';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useQueryState } from '../../hooks/useQueryState';
import { useResource } from '../../hooks/useResource';
import { useSearchInput } from '../../hooks/useSearchInput';
import { getStoreSettings } from '../../config/settings';
import {
  deleteState,
  listStates,
  saveState,
  toggleStateStatus,
} from '../../services/api/locations';
import {
  formatLocationDate,
  LOCATION_STATUS_LABELS,
  locationStatusLabel,
  locationStatusTone,
} from './locationUtils';
import ConfirmLocationModal from './components/ConfirmLocationModal';
import StateFormModal from './components/StateFormModal';

const settings = getStoreSettings();
const QUERY = { search: '', countryId: '', status: '' };
const NO_ROWS = [];

export default function StatesPage() {
  const [query, setQuery] = useQueryState(QUERY);
  const [searchInput, setSearchInput] = useSearchInput(
    query.search,
    (search) => setQuery({ search }, { replace: true }),
  );
  const { data: result, error, loading, reload } = useResource(listStates, query);

  const states = result?.data ?? NO_ROWS;
  const countries = result?.countries ?? NO_ROWS;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [modalError, setModalError] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState(null);

  const handleSave = async (payload) => {
    setSaving(true);
    setModalError('');
    setNotice(null);
    try {
      const saved = await saveState(payload, editing?.id || '');
      setModalOpen(false);
      setEditing(null);
      setNotice({
        tone: 'success',
        text: editing ? `Updated ${saved.name}.` : `Added state ${saved.name}.`,
      });
      reload();
    } catch (saveError) {
      setModalError(saveError.message || 'Unable to save state.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (stateItem) => {
    setBusyId(stateItem.id);
    setNotice(null);
    try {
      const updated = await toggleStateStatus(stateItem.id);
      setNotice({
        tone: 'success',
        text: `${updated.name} is now ${locationStatusLabel(updated.status)}.`,
      });
      reload();
    } catch (toggleError) {
      setNotice({ tone: 'error', text: toggleError.message || 'Unable to update state.' });
    } finally {
      setBusyId('');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setNotice(null);
    try {
      await deleteState(deleteTarget.id);
      setNotice({ tone: 'success', text: `Deleted ${deleteTarget.name}.` });
      setDeleteTarget(null);
      reload();
    } catch (delError) {
      setNotice({ tone: 'error', text: delError.message || 'Unable to delete state.' });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb
            items={[
              { label: 'Dashboard', to: '/ecommerce' },
              { label: 'Locations', to: '/ecommerce/locations/countries' },
              { label: 'States' },
            ]}
          />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">States &amp; Regions</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Enable or pause delivery at the state level before configuring city PIN zones.
          </p>
        </div>
        <Button
          variant="primary"
          onClick={() => {
            setEditing(null);
            setModalError('');
            setModalOpen(true);
          }}
        >
          <Icon name="plus" size={16} /> Add State
        </Button>
      </header>

      <Card>
        <div className="tw-flex tw-flex-wrap tw-gap-3">
          <label className="tw-min-w-[220px] tw-flex-1">
            <span className="visually-hidden">Search states</span>
            <input
              className="form-control tw-h-11"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search state name, code, or country..."
            />
          </label>
          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[210px]"
            aria-label="Filter by country"
            value={query.countryId}
            onChange={(event) => setQuery({ countryId: event.target.value })}
          >
            <option value="">All countries</option>
            {countries.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.code})
              </option>
            ))}
          </select>
          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[175px]"
            aria-label="Filter by status"
            value={query.status}
            onChange={(event) => setQuery({ status: event.target.value })}
          >
            <option value="">All statuses</option>
            {Object.entries(LOCATION_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>

        {notice && (
          <div
            role={notice.tone === 'success' ? 'status' : 'alert'}
            className={`tw-mt-4 tw-flex tw-items-start tw-justify-between tw-gap-3 tw-rounded-lg tw-p-3 tw-text-sm ${
              notice.tone === 'success'
                ? 'tw-bg-[var(--c-success-bg)] tw-text-[var(--c-success-ink)]'
                : 'tw-bg-[var(--c-danger-bg)] tw-text-[var(--c-danger-ink)]'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              aria-label="Dismiss message"
              className="tw-border-0 tw-bg-transparent tw-text-inherit"
              onClick={() => setNotice(null)}
            >
              ×
            </button>
          </div>
        )}

        {error ? (
          <div className="tw-mt-4">
            <LoadError message="Unable to load states." onRetry={reload} />
          </div>
        ) : loading ? (
          <LoadingBlock label="Loading states" className="tw-mt-5 tw-h-44" />
        ) : !states.length ? (
          <div className="tw-py-14 tw-text-center">
            <Icon name="globe" size={32} className="tw-mb-3 tw-text-muted" />
            <h2 className="tw-text-lg tw-font-semibold">No states found</h2>
            <p className="tw-mt-1 tw-text-sm tw-text-muted">
              Add states under any country to organize deliverable cities.
            </p>
          </div>
        ) : (
          <div className="tw-overflow-x-auto">
            <table className="admin-table tw-mt-5 tw-w-full tw-min-w-[820px]">
              <caption className="visually-hidden">States and regions</caption>
              <thead>
                <tr>
                  {['State / Region', 'Country', 'Cities', 'Status', 'Updated', 'Operations'].map(
                    (heading) => (
                      <th
                        key={heading}
                        scope="col"
                        className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted"
                      >
                        {heading}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {states.map((st) => {
                  const isBusy = busyId === st.id;
                  return (
                    <tr key={st.id}>
                      <td>
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(st);
                            setModalError('');
                            setModalOpen(true);
                          }}
                          className="link-brand tw-border-0 tw-bg-transparent tw-p-0 tw-text-left tw-font-medium"
                        >
                          {st.name}
                        </button>
                        <div className="tw-font-mono tw-text-xs tw-text-muted">{st.code}</div>
                      </td>
                      <td>
                        <div className="tw-text-sm">{st.countryName}</div>
                        {st.countryStatus !== 'active' && (
                          <div className="tw-text-xs tw-text-muted">Country is Coming Soon</div>
                        )}
                      </td>
                      <td className="tw-tabular-nums">
                        <Link
                          to={`/ecommerce/locations/cities?countryId=${st.countryId}&stateId=${st.id}`}
                          className="link-brand tw-text-sm"
                        >
                          {st.activeCitiesCount}/{st.totalCitiesCount} live
                        </Link>
                      </td>
                      <td>
                        <Pill tone={locationStatusTone(st.status)}>
                          {locationStatusLabel(st.status)}
                        </Pill>
                      </td>
                      <td className="tw-whitespace-nowrap tw-text-xs tw-tabular-nums tw-text-muted">
                        {formatLocationDate(st.updatedAt, settings.locale)}
                      </td>
                      <td>
                        <div className="tw-flex tw-items-center tw-gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Edit ${st.name}`}
                            title="Edit state"
                            onClick={() => {
                              setEditing(st);
                              setModalError('');
                              setModalOpen(true);
                            }}
                            className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-bg-[var(--c-brand)] tw-text-[var(--c-brand-contrast)] hover:tw-opacity-90 disabled:tw-opacity-50"
                          >
                            <Icon name="edit" size={16} />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggle(st)}
                            className="tw-inline-flex tw-h-9 tw-items-center tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-transparent tw-px-2.5 tw-text-xs tw-font-medium tw-text-ink hover:tw-bg-page disabled:tw-opacity-50"
                          >
                            {st.status === 'active' ? 'Pause' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Delete ${st.name}`}
                            title="Delete state"
                            onClick={() => setDeleteTarget(st)}
                            className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid tw-border-[var(--c-danger-ink)] tw-bg-transparent tw-text-[var(--c-danger-ink)] hover:tw-bg-[var(--c-danger-bg)] disabled:tw-opacity-50"
                          >
                            <Icon name="trash" size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <StateFormModal
        show={modalOpen}
        stateItem={editing}
        countries={countries}
        defaultCountryId={query.countryId}
        busy={saving}
        serverError={modalError}
        onSave={handleSave}
        onCancel={() => {
          setModalOpen(false);
          setEditing(null);
          setModalError('');
        }}
      />

      <ConfirmLocationModal
        show={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete ${deleteTarget.name}?` : 'Delete state?'}
        message={
          deleteTarget?.totalCitiesCount > 0
            ? `${deleteTarget.name} still has ${deleteTarget.totalCitiesCount} cities linked to it. Delete those cities first.`
            : `Remove ${deleteTarget?.name} from locations?`
        }
        confirmLabel="Delete State"
        danger
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
