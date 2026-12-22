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
  deleteCountry,
  listCountries,
  saveCountry,
  seedIndiaLocations,
  toggleCountryStatus,
} from '../../services/api/locations';
import {
  formatLocationDate,
  LOCATION_STATUS_LABELS,
  locationStatusLabel,
  locationStatusTone,
} from './locationUtils';
import ConfirmLocationModal from './components/ConfirmLocationModal';
import CountryFormModal from './components/CountryFormModal';

const settings = getStoreSettings();
const QUERY = { search: '', status: '' };
const NO_ROWS = [];
const EMPTY_SUMMARY = {
  totalCountries: 0,
  activeCountries: 0,
  activeStates: 0,
  activeCities: 0,
  pendingWaitlist: 0,
};

export default function CountriesPage() {
  const [query, setQuery] = useQueryState(QUERY);
  const [searchInput, setSearchInput] = useSearchInput(
    query.search,
    (search) => setQuery({ search }, { replace: true }),
  );
  const { data: result, error, loading, reload } = useResource(listCountries, query);

  const countries = result?.data ?? NO_ROWS;
  const summary = result?.summary ?? EMPTY_SUMMARY;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [modalError, setModalError] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [seedingIndia, setSeedingIndia] = useState(false);
  const [notice, setNotice] = useState(null);

  const openCreate = () => {
    setEditing(null);
    setModalError('');
    setModalOpen(true);
  };

  const openEdit = (country) => {
    setEditing(country);
    setModalError('');
    setModalOpen(true);
  };

  const handleSave = async (payload) => {
    setSaving(true);
    setModalError('');
    setNotice(null);
    try {
      const saved = await saveCountry(payload, editing?.id || '');
      setModalOpen(false);
      setEditing(null);
      setNotice({
        tone: 'success',
        text: editing ? `Updated ${saved.name}.` : `Added ${saved.name} to locations.`,
      });
      reload();
    } catch (saveError) {
      setModalError(saveError.message || 'Unable to save country.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (country) => {
    setBusyId(country.id);
    setNotice(null);
    try {
      const updated = await toggleCountryStatus(country.id);
      setNotice({
        tone: 'success',
        text: `${updated.name} is now ${locationStatusLabel(updated.status)} on the storefront.`,
      });
      reload();
    } catch (toggleError) {
      setNotice({ tone: 'error', text: toggleError.message || 'Unable to update country.' });
    } finally {
      setBusyId('');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setNotice(null);
    try {
      await deleteCountry(deleteTarget.id);
      setNotice({ tone: 'success', text: `Deleted ${deleteTarget.name}.` });
      setDeleteTarget(null);
      reload();
    } catch (delError) {
      setNotice({ tone: 'error', text: delError.message || 'Unable to delete country.' });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleSeedIndia = async () => {
    if (seedingIndia) return;
    setSeedingIndia(true);
    setNotice(null);
    try {
      const stats = await seedIndiaLocations();
      const addedAnything =
        (stats?.createdCountries || 0) +
          (stats?.createdStates || 0) +
          (stats?.createdCities || 0) >
        0;
      setNotice({
        tone: 'success',
        text: addedAnything
          ? `India locations loaded: +${stats.createdStates} states/UTs and +${stats.createdCities} cities added (Total: ${stats.totalStates} states/UTs, ${stats.totalCities} cities).`
          : `All India states (${stats.totalStates}) and cities (${stats.totalCities}) are already loaded.`,
      });
      reload();
    } catch (seedError) {
      setNotice({
        tone: 'error',
        text: seedError.message || 'Unable to load India locations right now.',
      });
    } finally {
      setSeedingIndia(false);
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
              { label: 'Countries' },
            ]}
          />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Countries</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Control which countries can place orders. Disabled countries automatically show your Coming Soon message.
          </p>
        </div>
        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
          <Button
            variant="secondary"
            onClick={handleSeedIndia}
            disabled={seedingIndia}
          >
            {seedingIndia ? 'Loading India Data...' : 'Load India States & Cities'}
          </Button>
          <Link
            to="/ecommerce/locations/rules"
            className="tw-inline-flex tw-h-10 tw-items-center tw-gap-2 tw-rounded-md tw-border tw-border-solid tw-border-field tw-px-3.5 tw-text-sm tw-font-medium tw-text-ink hover:tw-bg-page"
          >
            Rules &amp; Waitlist ({summary.pendingWaitlist})
          </Link>
          <Button variant="primary" onClick={openCreate}>
            <Icon name="plus" size={16} /> Add Country
          </Button>
        </div>
      </header>

      <section
        aria-label="Locations summary"
        className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2 lg:tw-grid-cols-4"
      >
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-text-muted">Serviceable Countries</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-tabular-nums tw-text-brand">
            {summary.activeCountries}
          </div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            of {summary.totalCountries} configured
          </div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-text-muted">Active States</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-tabular-nums">
            {summary.activeStates}
          </div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            <Link to="/ecommerce/locations/states" className="link-brand">
              Manage states
            </Link>
          </div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-text-muted">Deliverable Cities</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-tabular-nums">
            {summary.activeCities}
          </div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            <Link to="/ecommerce/locations/cities" className="link-brand">
              Manage cities &amp; PINs
            </Link>
          </div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-text-muted">Waitlist Requests</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-tabular-nums">
            {summary.pendingWaitlist}
          </div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            Shoppers requesting new areas
          </div>
        </Card>
      </section>

      <Card>
        <div className="tw-flex tw-flex-wrap tw-gap-3">
          <label className="tw-min-w-[220px] tw-flex-1">
            <span className="visually-hidden">Search countries</span>
            <input
              className="form-control tw-h-11"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search country name, ISO code, or dial code..."
            />
          </label>
          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[180px]"
            aria-label="Filter country status"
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
            <LoadError message="Unable to load countries." onRetry={reload} />
          </div>
        ) : loading ? (
          <LoadingBlock label="Loading countries" className="tw-mt-5 tw-h-44" />
        ) : !countries.length ? (
          <div className="tw-py-14 tw-text-center">
            <Icon name="globe" size={32} className="tw-mb-3 tw-text-muted" />
            <h2 className="tw-text-lg tw-font-semibold">No countries found</h2>
            <p className="tw-mt-1 tw-text-sm tw-text-muted">
              Add your first country to configure delivery availability.
            </p>
          </div>
        ) : (
          <div className="tw-mt-5 tw-overflow-x-auto">
            <table className="admin-table tw-w-full tw-min-w-[660px]">
              <caption className="visually-hidden">Countries</caption>
              <thead>
                <tr>
                  {['Country', 'ISO / Dial', 'States', 'Cities', 'Status', 'Updated', 'Operations'].map(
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
                {countries.map((country) => {
                  const isBusy = busyId === country.id;
                  return (
                    <tr key={country.id}>
                      <td>
                        <button
                          type="button"
                          onClick={() => openEdit(country)}
                          className="link-brand tw-border-0 tw-bg-transparent tw-p-0 tw-text-left tw-font-medium"
                        >
                          {country.name}
                        </button>
                        <div className="tw-text-xs tw-text-muted">Currency: {country.currency}</div>
                      </td>
                      <td className="tw-font-mono tw-text-xs">
                        {country.code} · {country.phoneCode}
                      </td>
                      <td className="tw-tabular-nums">
                        <Link
                          to={`/ecommerce/locations/states?countryId=${country.id}`}
                          className="link-brand tw-text-sm"
                        >
                          {country.statesCount} {country.statesCount === 1 ? 'state' : 'states'}
                        </Link>
                      </td>
                      <td className="tw-tabular-nums">
                        <Link
                          to={`/ecommerce/locations/cities?countryId=${country.id}`}
                          className="link-brand tw-text-sm"
                        >
                          {country.activeCitiesCount}/{country.totalCitiesCount} live
                        </Link>
                      </td>
                      <td>
                        <Pill tone={locationStatusTone(country.status)}>
                          {locationStatusLabel(country.status)}
                        </Pill>
                      </td>
                      <td className="tw-whitespace-nowrap tw-text-xs tw-tabular-nums tw-text-muted">
                        {formatLocationDate(country.updatedAt, settings.locale)}
                      </td>
                      <td>
                        <div className="tw-flex tw-items-center tw-gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Edit ${country.name}`}
                            title="Edit country"
                            onClick={() => openEdit(country)}
                            className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-bg-[var(--c-brand)] tw-text-[var(--c-brand-contrast)] hover:tw-opacity-90 disabled:tw-opacity-50"
                          >
                            <Icon name="edit" size={16} />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={
                              country.status === 'active'
                                ? `Mark ${country.name} as Coming Soon`
                                : `Enable delivery in ${country.name}`
                            }
                            title={
                              country.status === 'active' ? 'Mark Coming Soon' : 'Enable Delivery'
                            }
                            onClick={() => handleToggle(country)}
                            className="tw-inline-flex tw-h-9 tw-items-center tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-transparent tw-px-2.5 tw-text-xs tw-font-medium tw-text-ink hover:tw-bg-page disabled:tw-opacity-50"
                          >
                            {country.status === 'active' ? 'Pause' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Delete ${country.name}`}
                            title="Delete country"
                            onClick={() => setDeleteTarget(country)}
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

      <CountryFormModal
        show={modalOpen}
        country={editing}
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
        title={deleteTarget ? `Delete ${deleteTarget.name}?` : 'Delete country?'}
        message={
          deleteTarget?.statesCount > 0
            ? `${deleteTarget.name} still has ${deleteTarget.statesCount} linked states. Delete its states first before removing this country.`
            : `Remove ${deleteTarget?.name} from your store locations?`
        }
        confirmLabel="Delete Country"
        danger
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
