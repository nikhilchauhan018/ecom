import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Dropdown from 'react-bootstrap/Dropdown';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import Pagination from '../../components/ui/Pagination';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useQueryState } from '../../hooks/useQueryState';
import { useResource } from '../../hooks/useResource';
import { useSearchInput } from '../../hooks/useSearchInput';
import { getStoreSettings } from '../../config/settings';
import {
  bulkDeleteAds,
  bulkUpdateAdStatus,
  deleteAd,
  duplicateAd,
  listAds,
  toggleAdStatus,
} from '../../services/api/ads';
import {
  AD_PLACEMENTS,
  AD_STATUS_LABELS,
  escapeAdCsvCell,
  formatCtr,
  getPlacementMeta,
} from './adUtils';
import AdsTable from './components/AdsTable';
import ConfirmAdModal from './components/ConfirmAdModal';

const settings = getStoreSettings();
const QUERY = {
  page: 1,
  pageSize: 10,
  search: '',
  placement: '',
  status: '',
  sort: 'updatedAt',
  order: 'desc',
};
const NO_ADS = [];
const EMPTY_META = { page: 1, pageSize: 10, total: 0, totalPages: 1 };
const EMPTY_SUMMARY = { total: 0, published: 0, scheduled: 0, draft: 0, impressions: 0, clicks: 0, avgCtr: 0 };

export default function AdsPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useQueryState(QUERY);
  const [searchInput, setSearchInput] = useSearchInput(
    query.search,
    (search) => setQuery({ search }, { replace: true }),
  );
  const { data: result, error, loading, reload } = useResource(listAds, query);

  const ads = result?.data ?? NO_ADS;
  const meta = result?.meta ?? EMPTY_META;
  const summary = result?.summary ?? EMPTY_SUMMARY;
  const placementCounts = result?.placementCounts ?? {};

  const [selection, setSelection] = useState({ source: null, ids: [] });
  const [busyId, setBusyId] = useState('');
  const [acting, setActing] = useState(false);
  const [notice, setNotice] = useState(null);
  const [confirmState, setConfirmState] = useState(null);

  const selected = selection.source === result ? selection.ids : NO_ADS;
  const setSelected = (next) => setSelection((current) => {
    const base = current.source === result ? current.ids : NO_ADS;
    return { source: result, ids: typeof next === 'function' ? next(base) : next };
  });

  const hasFilters = Boolean(query.search || query.placement || query.status);

  const clearFilters = () => {
    setSearchInput('');
    setQuery({ search: '', placement: '', status: '' });
  };

  const handleSort = (field) => {
    setQuery({
      sort: field,
      order: query.sort === field && query.order === 'desc' ? 'asc' : 'desc',
    });
  };

  const toggleSelectAll = (checked) => {
    setSelected(checked ? ads.map((item) => item.id) : []);
  };

  const toggleSelectOne = (id) => {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  const exportCsv = () => {
    const rows = selected.length ? ads.filter((item) => selected.includes(item.id)) : ads;
    const csv = [
      ['Key', 'Name', 'Placement', 'Headline', 'Target URL', 'Status', 'Priority', 'Impressions', 'Clicks', 'CTR', 'Start', 'End'],
      ...rows.map((item) => [
        item.key,
        item.name,
        getPlacementMeta(item.placement).label,
        item.title.replace(/\n/g, ' '),
        item.ctaUrl,
        item.status,
        item.priority,
        item.impressions,
        item.clicks,
        formatCtr(item.clicks, item.impressions),
        item.startsAt,
        item.endsAt,
      ]),
    ]
      .map((row) => row.map(escapeAdCsvCell).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'storefront-ads.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleToggleStatus = async (ad) => {
    setBusyId(ad.id);
    setNotice(null);
    try {
      const updated = await toggleAdStatus(ad.id);
      setNotice({
        tone: 'success',
        text: `"${updated.name}" is now ${AD_STATUS_LABELS[updated.status]}.`,
      });
      reload();
    } catch (toggleError) {
      setNotice({ tone: 'error', text: toggleError.message || 'Unable to update ad status.' });
    } finally {
      setBusyId('');
    }
  };

  const handleDuplicate = async (ad) => {
    setBusyId(ad.id);
    setNotice(null);
    try {
      const copy = await duplicateAd(ad.id);
      setNotice({ tone: 'success', text: `Created draft copy "${copy.name}".` });
      reload();
    } catch (dupError) {
      setNotice({ tone: 'error', text: dupError.message || 'Unable to duplicate ad.' });
    } finally {
      setBusyId('');
    }
  };

  const requestDelete = (ad) => {
    setConfirmState({
      title: `Delete "${ad.name}"?`,
      message: `Remove ad campaign ${ad.key} from the ${getPlacementMeta(ad.placement).shortLabel} slot?`,
      confirmLabel: 'Delete ad',
      danger: true,
      action: async () => {
        const outcome = await deleteAd(ad.id);
        if (!outcome.deleted) throw new Error('Unable to delete ad.');
        setNotice({ tone: 'success', text: `Ad "${ad.name}" deleted.` });
      },
    });
  };

  const requestBulkAction = (action) => {
    if (!selected.length) return;
    const count = selected.length;
    const isDelete = action === 'delete';
    const label = isDelete ? 'Delete' : `Mark as ${AD_STATUS_LABELS[action]}`;
    setConfirmState({
      title: `${label} (${count})?`,
      message: isDelete
        ? `Permanently delete ${count} selected ad campaign(s)?`
        : `Change status to "${AD_STATUS_LABELS[action]}" for ${count} selected ad campaign(s)?`,
      confirmLabel: label,
      danger: isDelete,
      action: async () => {
        if (isDelete) {
          const outcome = await bulkDeleteAds(selected);
          setNotice({ tone: 'success', text: `Deleted ${outcome.deleted.length} ad(s).` });
        } else {
          const outcome = await bulkUpdateAdStatus(selected, action);
          setNotice({ tone: 'success', text: `Updated ${outcome.updated.length} ad(s).` });
        }
      },
    });
  };

  const runConfirmAction = async () => {
    if (!confirmState || acting) return;
    setActing(true);
    setNotice(null);
    try {
      await confirmState.action();
      setConfirmState(null);
      reload();
    } catch (actionError) {
      setNotice({ tone: 'error', text: actionError.message || 'Action failed.' });
      setConfirmState(null);
    } finally {
      setActing(false);
    }
  };

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb items={[
            { label: 'Dashboard', to: '/ecommerce' },
            { label: 'Ads' },
          ]} />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Ads & Banners</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Manage promotional banners mapped directly to your Storefront Home and Shop placements.
          </p>
        </div>
        <div className="tw-flex tw-flex-wrap tw-gap-2">
          <Button variant="brandOutline" onClick={exportCsv} disabled={!ads.length}>
            <Icon name="download" size={16} /> Export CSV
          </Button>
          <Button variant="primary" onClick={() => navigate('/ecommerce/ads/create')}>
            <Icon name="plus" size={16} /> Create Ad
          </Button>
        </div>
      </header>

      <section aria-label="Ads summary" className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2 lg:tw-grid-cols-4">
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">Active ads</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-text-brand">{summary.published}</div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">{summary.total} total campaigns</div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">Scheduled / Draft</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold">{summary.scheduled + summary.draft}</div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">{summary.scheduled} scheduled · {summary.draft} draft</div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">Total impressions</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold">{summary.impressions.toLocaleString(settings.locale)}</div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">Across filtered placements</div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">Total clicks & CTR</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold">{summary.clicks.toLocaleString(settings.locale)}</div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">{summary.avgCtr.toFixed(2)}% average CTR</div>
        </Card>
      </section>

      <Card title="Home & Storefront ad placements">
        <div className="tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2 lg:tw-grid-cols-4">
          {AD_PLACEMENTS.map((slot) => {
            const active = query.placement === slot.code;
            const liveCount = placementCounts[slot.code] ?? 0;
            return (
              <button
                key={slot.code}
                type="button"
                aria-pressed={active}
                onClick={() => setQuery({ placement: active ? '' : slot.code })}
                className={`tw-flex tw-flex-col tw-items-start tw-rounded-xl tw-border tw-border-solid tw-p-3.5 tw-text-left tw-transition-colors ${
                  active
                    ? 'tw-border-brand tw-bg-brand/10'
                    : 'tw-border-line tw-bg-page hover:tw-border-brand'
                }`}
              >
                <div className="tw-flex tw-w-full tw-items-center tw-justify-between tw-gap-2">
                  <span
                    className="tw-h-3 tw-w-3 tw-rounded-full tw-border tw-border-solid tw-border-black/15"
                    style={{ backgroundColor: slot.defaultColor }}
                  />
                  <span className="tw-text-xs tw-font-semibold tw-text-brand">
                    {liveCount} live
                  </span>
                </div>
                <div className="tw-mt-2 tw-text-sm tw-font-semibold tw-text-ink">{slot.shortLabel}</div>
                <div className="tw-mt-0.5 tw-text-[11px] tw-text-muted">{slot.desktopSize}</div>
              </button>
            );
          })}
        </div>
      </Card>

      <Card>
        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-3">
          {selected.length > 0 && (
            <Dropdown>
              <Dropdown.Toggle variant="outline-secondary" className="tw-h-11 tw-text-sm">
                Bulk actions ({selected.length})
              </Dropdown.Toggle>
              <Dropdown.Menu>
                <Dropdown.Item onClick={() => requestBulkAction('published')}>Publish selected</Dropdown.Item>
                <Dropdown.Item onClick={() => requestBulkAction('draft')}>Move to draft</Dropdown.Item>
                <Dropdown.Divider />
                <Dropdown.Item className="text-danger" onClick={() => requestBulkAction('delete')}>Delete selected</Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown>
          )}

          <label className="tw-min-w-[220px] tw-flex-1">
            <span className="visually-hidden">Search ads</span>
            <input
              className="form-control tw-h-11"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search ad name, key, headline, or URL..."
            />
          </label>

          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[210px]"
            aria-label="Filter ad placement"
            value={query.placement}
            onChange={(event) => setQuery({ placement: event.target.value })}
          >
            <option value="">All placements</option>
            {AD_PLACEMENTS.map((slot) => (
              <option key={slot.code} value={slot.code}>{slot.label}</option>
            ))}
          </select>

          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[170px]"
            aria-label="Filter ad status"
            value={query.status}
            onChange={(event) => setQuery({ status: event.target.value })}
          >
            <option value="">All statuses</option>
            {Object.entries(AD_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>

          <Button variant="brandOutline" onClick={reload} loading={loading}>
            <Icon name="refresh" size={16} /> Reload
          </Button>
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
            <LoadError message="Unable to load ads." onRetry={reload} />
          </div>
        ) : loading ? (
          <LoadingBlock label="Loading ads" className="tw-mt-5 tw-h-48" />
        ) : !ads.length ? (
          <div className="tw-py-14 tw-text-center">
            <Icon name="megaphone" size={32} className="tw-mb-3 tw-text-muted" />
            <h2 className="tw-text-lg tw-font-semibold">No ads found</h2>
            <p className="tw-mt-1 tw-text-sm tw-text-muted">
              {hasFilters ? 'Try clearing your search or placement filter.' : 'Create your first storefront campaign banner.'}
            </p>
            {hasFilters ? (
              <button
                type="button"
                className="tw-mt-3 tw-border-0 tw-bg-transparent tw-text-sm tw-text-brand tw-underline"
                onClick={clearFilters}
              >
                Clear filters
              </button>
            ) : (
              <div className="tw-mt-4">
                <Button variant="primary" onClick={() => navigate('/ecommerce/ads/create')}>
                  <Icon name="plus" size={16} /> Create Ad
                </Button>
              </div>
            )}
          </div>
        ) : (
          <>
            <AdsTable
              ads={ads}
              selected={selected}
              sort={query.sort}
              order={query.order}
              busyId={busyId}
              onSelectAll={toggleSelectAll}
              onToggleSelect={toggleSelectOne}
              onSort={handleSort}
              onToggleStatus={handleToggleStatus}
              onDuplicate={handleDuplicate}
              onDelete={requestDelete}
            />
            <Pagination
              page={meta.page}
              pageSize={meta.pageSize}
              total={meta.total}
              totalPages={meta.totalPages}
              onPage={(page) => setQuery({ page })}
              onPageSize={(pageSize) => setQuery({ pageSize: Number(pageSize) })}
              noun="Ads"
            />
          </>
        )}
      </Card>

      <ConfirmAdModal
        show={Boolean(confirmState)}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        busy={acting}
        onConfirm={runConfirmAction}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
