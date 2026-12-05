import { useState } from 'react';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import Pill from '../../components/ui/Pill';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useQueryState } from '../../hooks/useQueryState';
import { useResource } from '../../hooks/useResource';
import { useSearchInput } from '../../hooks/useSearchInput';
import {
  bulkUpdateCities,
  deleteCity,
  listCities,
  saveCity,
  toggleCityStatus,
} from '../../services/api/locations';
import {
  LOCATION_STATUS_LABELS,
  locationStatusLabel,
  locationStatusTone,
} from './locationUtils';
import CityFormModal from './components/CityFormModal';
import ConfirmLocationModal from './components/ConfirmLocationModal';
import ServiceabilityTesterCard from './components/ServiceabilityTesterCard';

const QUERY = { search: '', countryId: '', stateId: '', status: '', cod: '' };
const NO_ROWS = [];

export default function CitiesPage() {
  const [query, setQuery] = useQueryState(QUERY);
  const [searchInput, setSearchInput] = useSearchInput(
    query.search,
    (search) => setQuery({ search }, { replace: true }),
  );
  const { data: result, error, loading, reload } = useResource(listCities, query);

  const cities = result?.data ?? NO_ROWS;
  const countries = result?.countries ?? NO_ROWS;
  const states = result?.states ?? NO_ROWS;
  const config = result?.config;

  const filteredStates = query.countryId
    ? states.filter((s) => s.countryId === query.countryId)
    : states;

  const [selectedIds, setSelectedIds] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [modalError, setModalError] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [notice, setNotice] = useState(null);

  const visibleIds = cities.map((c) => c.id);
  const activeSelected = selectedIds.filter((id) => visibleIds.includes(id));
  const allVisibleSelected = visibleIds.length > 0 && activeSelected.length === visibleIds.length;
  const hasFilters = Boolean(
    query.search || query.countryId || query.stateId || query.status || query.cod,
  );

  const handleSave = async (payload) => {
    setSaving(true);
    setModalError('');
    setNotice(null);
    try {
      const saved = await saveCity(payload, editing?.id || '');
      setModalOpen(false);
      setEditing(null);
      setNotice({
        tone: 'success',
        text: editing
          ? `Updated ${saved.name} delivery rules.`
          : `Added ${saved.name} (${locationStatusLabel(saved.status)}).`,
      });
      reload();
    } catch (saveError) {
      setModalError(saveError.message || 'Unable to save city.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (city) => {
    setBusyId(city.id);
    setNotice(null);
    try {
      const updated = await toggleCityStatus(city.id);
      setNotice({
        tone: 'success',
        text: `${updated.name} is now ${locationStatusLabel(updated.status)}.`,
      });
      reload();
    } catch (toggleError) {
      setNotice({ tone: 'error', text: toggleError.message || 'Unable to update city.' });
    } finally {
      setBusyId('');
    }
  };

  const handleBulkPatch = async (patch, label) => {
    if (!activeSelected.length || bulkBusy) return;
    setBulkBusy(true);
    setNotice(null);
    try {
      const res = await bulkUpdateCities(activeSelected, patch);
      setSelectedIds([]);
      setNotice({
        tone: 'success',
        text: `Updated ${res.updatedCount} cit${res.updatedCount === 1 ? 'y' : 'ies'} (${label}).`,
      });
      reload();
    } catch (bulkError) {
      setNotice({ tone: 'error', text: bulkError.message || 'Unable to update cities.' });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || bulkBusy) return;
    setBulkBusy(true);
    setNotice(null);
    try {
      await deleteCity(deleteTarget.id);
      setSelectedIds((prev) => prev.filter((id) => id !== deleteTarget.id));
      setNotice({ tone: 'success', text: `Deleted ${deleteTarget.name}.` });
      setDeleteTarget(null);
      reload();
    } catch (delError) {
      setNotice({ tone: 'error', text: delError.message || 'Unable to delete city.' });
      setDeleteTarget(null);
    } finally {
      setBulkBusy(false);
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
              { label: 'Cities & Delivery' },
            ]}
          />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Cities &amp; Delivery Zones</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Select which cities and PIN/postal codes can place orders, set delivery ETAs, and control COD availability.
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
          <Icon name="plus" size={16} /> Add City
        </Button>
      </header>

      {config && <ServiceabilityTesterCard config={config} />}

      <Card>
        <div className="tw-flex tw-flex-wrap tw-gap-3">
          <label className="tw-min-w-[200px] tw-flex-1">
            <span className="visually-hidden">Search cities or PIN codes</span>
            <input
              className="form-control tw-h-11"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search city, state, country, or PIN prefix..."
            />
          </label>
          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[175px]"
            aria-label="Filter by country"
            value={query.countryId}
            onChange={(event) => setQuery({ countryId: event.target.value, stateId: '' })}
          >
            <option value="">All countries</option>
            {countries.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[175px]"
            aria-label="Filter by state"
            value={query.stateId}
            onChange={(event) => setQuery({ stateId: event.target.value })}
          >
            <option value="">All states</option>
            {filteredStates.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[155px]"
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
          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[140px]"
            aria-label="Filter by COD"
            value={query.cod}
            onChange={(event) => setQuery({ cod: event.target.value })}
          >
            <option value="">COD: Any</option>
            <option value="yes">COD Allowed</option>
            <option value="no">Prepaid Only</option>
          </select>
          {hasFilters && (
            <Button
              variant="ghost"
              onClick={() => {
                setSearchInput('');
                setQuery(QUERY);
              }}
            >
              Clear
            </Button>
          )}
        </div>

        {activeSelected.length > 0 && (
          <div className="tw-mt-4 tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-3 tw-rounded-lg tw-border tw-border-solid tw-border-line tw-bg-page tw-px-4 tw-py-2.5">
            <span className="tw-text-sm tw-font-medium tw-tabular-nums">
              {activeSelected.length} cit{activeSelected.length === 1 ? 'y' : 'ies'} selected
            </span>
            <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
              <Button
                variant="ghost"
                disabled={bulkBusy}
                onClick={() => handleBulkPatch({ status: 'active' }, 'Serviceable')}
              >
                Enable Delivery
              </Button>
              <Button
                variant="ghost"
                disabled={bulkBusy}
                onClick={() => handleBulkPatch({ status: 'coming_soon' }, 'Coming Soon')}
              >
                Mark Coming Soon
              </Button>
              <Button
                variant="ghost"
                disabled={bulkBusy}
                onClick={() => handleBulkPatch({ codAvailable: true }, 'COD Enabled')}
              >
                Allow COD
              </Button>
              <Button
                variant="ghost"
                disabled={bulkBusy}
                onClick={() => handleBulkPatch({ codAvailable: false }, 'Prepaid Only')}
              >
                Disable COD
              </Button>
              <button
                type="button"
                className="tw-border-0 tw-bg-transparent tw-text-xs tw-text-muted tw-underline"
                onClick={() => setSelectedIds([])}
              >
                Clear
              </button>
            </div>
          </div>
        )}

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
            <LoadError message="Unable to load cities." onRetry={reload} />
          </div>
        ) : loading ? (
          <LoadingBlock label="Loading cities" className="tw-mt-5 tw-h-44" />
        ) : !cities.length ? (
          <div className="tw-py-14 tw-text-center">
            <Icon name="truck" size={32} className="tw-mb-3 tw-text-muted" />
            <h2 className="tw-text-lg tw-font-semibold">No cities found</h2>
            <p className="tw-mt-1 tw-text-sm tw-text-muted">
              Add deliverable cities and PIN ranges so shoppers in those areas can purchase.
            </p>
          </div>
        ) : (
          <div className="tw-mt-5 tw-overflow-x-auto">
            <table className="admin-table tw-w-full tw-min-w-[700px]">
              <caption className="visually-hidden">Deliverable cities</caption>
              <thead>
                <tr>
                  <th scope="col" className="tw-w-10">
                    <input
                      type="checkbox"
                      className="form-check-input"
                      aria-label="Select all visible cities"
                      checked={allVisibleSelected}
                      onChange={() => setSelectedIds(allVisibleSelected ? [] : visibleIds)}
                    />
                  </th>
                  {['City & Region', 'PIN / Postal Rules', 'Delivery & COD', 'Status', 'Operations'].map(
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
                {cities.map((city) => {
                  const isBusy = busyId === city.id;
                  return (
                    <tr key={city.id}>
                      <td>
                        <input
                          type="checkbox"
                          className="form-check-input"
                          aria-label={`Select ${city.name}`}
                          checked={activeSelected.includes(city.id)}
                          onChange={() =>
                            setSelectedIds((prev) =>
                              prev.includes(city.id)
                                ? prev.filter((item) => item !== city.id)
                                : [...prev, city.id],
                            )
                          }
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(city);
                            setModalError('');
                            setModalOpen(true);
                          }}
                          className="link-brand tw-border-0 tw-bg-transparent tw-p-0 tw-text-left tw-font-medium"
                        >
                          {city.name}
                        </button>
                        <div className="tw-text-xs tw-text-muted">
                          {city.stateName} · {city.countryName} ({city.countryCode})
                        </div>
                        {city.status === 'active' && !city.effectivelyLive && (
                          <div className="tw-mt-0.5 tw-text-xs tw-text-[var(--c-warning-ink)]">
                            Paused by parent {city.countryStatus !== 'active' ? 'country' : 'state'}
                          </div>
                        )}
                      </td>
                      <td className="tw-max-w-[220px]">
                        {city.pinPatterns.length > 0 ? (
                          <span className="tw-font-mono tw-text-xs tw-text-ink">
                            {city.pinPatterns.join(', ')}
                          </span>
                        ) : (
                          <span className="tw-text-xs tw-text-muted">Matched by city name</span>
                        )}
                      </td>
                      <td>
                        <div className="tw-text-sm">{city.deliveryDays}</div>
                        <div className="tw-text-xs tw-text-muted">
                          {city.codAvailable ? 'COD allowed' : 'Prepaid only'} ·{' '}
                          {city.shippingFee > 0 ? `Fee ${city.shippingFee}` : 'Free shipping'}
                        </div>
                      </td>
                      <td>
                        <Pill tone={locationStatusTone(city.status)}>
                          {locationStatusLabel(city.status)}
                        </Pill>
                      </td>
                      <td>
                        <div className="tw-flex tw-items-center tw-gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Edit ${city.name}`}
                            title="Edit city"
                            onClick={() => {
                              setEditing(city);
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
                            onClick={() => handleToggle(city)}
                            className="tw-inline-flex tw-h-9 tw-items-center tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-transparent tw-px-2.5 tw-text-xs tw-font-medium tw-text-ink hover:tw-bg-page disabled:tw-opacity-50"
                          >
                            {city.status === 'active' ? 'Pause' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Delete ${city.name}`}
                            title="Delete city"
                            onClick={() => setDeleteTarget(city)}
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

      <CityFormModal
        show={modalOpen}
        city={editing}
        countries={countries}
        states={states}
        defaultCountryId={query.countryId}
        defaultStateId={query.stateId}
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
        title={deleteTarget ? `Delete ${deleteTarget.name}?` : 'Delete city?'}
        message={`Remove ${deleteTarget?.name} from your delivery zones? Shoppers in ${deleteTarget?.name} will immediately see the Coming Soon notice.`}
        confirmLabel="Delete City"
        danger
        busy={bulkBusy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
