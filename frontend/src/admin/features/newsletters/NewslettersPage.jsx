import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import Pagination from '../../components/ui/Pagination';
import Pill from '../../components/ui/Pill';
import SortButton from '../../components/ui/SortButton';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useQueryState } from '../../hooks/useQueryState';
import { useResource } from '../../hooks/useResource';
import { useSearchInput } from '../../hooks/useSearchInput';
import { getStoreSettings } from '../../config/settings';
import {
  bulkDeleteSubscribers,
  bulkUpdateSubscriberStatus,
  createSubscriber,
  deleteSubscriber,
  listSubscribers,
  toggleSubscriberStatus,
  updateSubscriber,
} from '../../services/api/newsletters';
import {
  formatNewsletterDate,
  getSourceLabel,
  SUBSCRIBER_SOURCES,
  SUBSCRIBER_STATUS_LABELS,
  subscribersToCsv,
  subscriberStatusLabel,
  subscriberStatusTone,
} from './newsletterUtils';
import CampaignsTab from './components/CampaignsTab';
import ConfirmNewsletterModal from './components/ConfirmNewsletterModal';
import NewsletterSettingsTab from './components/NewsletterSettingsTab';
import SubscriberFormModal from './components/SubscriberFormModal';

const storeSettings = getStoreSettings();
const QUERY = {
  tab: 'subscribers',
  search: '',
  status: '',
  source: '',
  sort: 'subscribedAt',
  dir: 'desc',
  page: 1,
  perPage: 10,
};
const NO_ROWS = [];
const EMPTY_SUMMARY = {
  totalSubscribers: 0,
  active: 0,
  pending: 0,
  unsubscribed: 0,
  bounced: 0,
  sentCount: 0,
  scheduledCount: 0,
  avgOpenRate: 0,
  avgClickRate: 0,
};

function downloadCsv(filename, csvContent) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function NewslettersPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useQueryState(QUERY);
  const [searchInput, setSearchInput] = useSearchInput(
    query.search,
    (search) => setQuery({ search, page: 1 }, { replace: true }),
  );

  const subscriberQuery = {
    search: query.search,
    status: query.status,
    source: query.source,
    sort: query.sort,
    dir: query.dir,
    page: query.page,
    perPage: query.perPage,
  };
  const { data: result, error, loading, reload } = useResource(listSubscribers, subscriberQuery);

  const subscribers = result?.data ?? NO_ROWS;
  const filteredAll = result?.filteredAll ?? NO_ROWS;
  const summary = result?.summary ?? EMPTY_SUMMARY;
  const meta = result?.meta ?? { page: 1, perPage: 10, total: 0, totalPages: 1 };

  const activeTab = ['subscribers', 'campaigns', 'settings'].includes(query.tab)
    ? query.tab
    : 'subscribers';

  const [selectedIds, setSelectedIds] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSubscriber, setEditingSubscriber] = useState(null);
  const [modalError, setModalError] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [notice, setNotice] = useState(null);

  const hasFilters = Boolean(query.search || query.status || query.source);
  const visibleIds = subscribers.map((item) => item.id);
  const activeSelected = selectedIds.filter((id) => visibleIds.includes(id));
  const allVisibleSelected = visibleIds.length > 0 && activeSelected.length === visibleIds.length;

  const clearFilters = () => {
    setSearchInput('');
    setSelectedIds([]);
    setQuery({ ...QUERY, tab: activeTab, perPage: query.perPage });
  };

  const handleSort = (field) => {
    const nextDir = query.sort === field && query.dir === 'asc' ? 'desc' : 'asc';
    setQuery({ sort: field, dir: nextDir, page: 1 });
  };

  const toggleSelectAll = () => {
    setSelectedIds(allVisibleSelected ? [] : visibleIds);
  };

  const toggleSelectRow = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const openAddModal = () => {
    setEditingSubscriber(null);
    setModalError('');
    setModalOpen(true);
  };

  const openEditModal = (sub) => {
    setEditingSubscriber(sub);
    setModalError('');
    setModalOpen(true);
  };

  const handleSaveSubscriber = async (payload) => {
    setSaving(true);
    setModalError('');
    setNotice(null);
    try {
      if (editingSubscriber?.id) {
        const updated = await updateSubscriber(editingSubscriber.id, payload);
        setNotice({ tone: 'success', text: `Updated subscriber ${updated.email}.` });
      } else {
        const created = await createSubscriber(payload);
        setNotice({ tone: 'success', text: `Added ${created.email} to the newsletter list.` });
      }
      setModalOpen(false);
      setEditingSubscriber(null);
      reload();
    } catch (saveError) {
      setModalError(saveError.message || 'Unable to save subscriber.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (sub) => {
    setBusyId(sub.id);
    setNotice(null);
    try {
      const updated = await toggleSubscriberStatus(sub.id);
      setNotice({
        tone: 'success',
        text: `${updated.email} is now ${subscriberStatusLabel(updated.status)}.`,
      });
      reload();
    } catch (toggleError) {
      setNotice({ tone: 'error', text: toggleError.message || 'Unable to update subscriber.' });
    } finally {
      setBusyId('');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || bulkBusy) return;
    setBulkBusy(true);
    setNotice(null);
    try {
      await deleteSubscriber(deleteTarget.id);
      setSelectedIds((prev) => prev.filter((id) => id !== deleteTarget.id));
      setNotice({ tone: 'success', text: `Removed ${deleteTarget.email}.` });
      setDeleteTarget(null);
      reload();
    } catch (deleteError) {
      setNotice({ tone: 'error', text: deleteError.message || 'Unable to delete subscriber.' });
      setDeleteTarget(null);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkStatus = async (nextStatus) => {
    if (!activeSelected.length || bulkBusy) return;
    setBulkBusy(true);
    setNotice(null);
    try {
      const res = await bulkUpdateSubscriberStatus(activeSelected, nextStatus);
      setSelectedIds([]);
      setNotice({
        tone: 'success',
        text: `${res.updatedCount} subscriber${res.updatedCount === 1 ? '' : 's'} marked as ${subscriberStatusLabel(nextStatus)}.`,
      });
      reload();
    } catch (bulkError) {
      setNotice({ tone: 'error', text: bulkError.message || 'Unable to update selected rows.' });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (!activeSelected.length || bulkBusy) return;
    setBulkBusy(true);
    setNotice(null);
    try {
      const res = await bulkDeleteSubscribers(activeSelected);
      setSelectedIds([]);
      setBulkDeleteOpen(false);
      setNotice({
        tone: 'success',
        text: `${res.deletedCount} subscriber${res.deletedCount === 1 ? '' : 's'} deleted.`,
      });
      reload();
    } catch (bulkError) {
      setNotice({ tone: 'error', text: bulkError.message || 'Unable to delete selected rows.' });
      setBulkDeleteOpen(false);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleExportCsv = (onlySelected = false) => {
    const rows = onlySelected
      ? subscribers.filter((s) => activeSelected.includes(s.id))
      : filteredAll;
    if (!rows.length) {
      setNotice({ tone: 'error', text: 'There are no subscribers to export.' });
      return;
    }
    const csv = subscribersToCsv(rows);
    downloadCsv(`newsletter-subscribers-${new Date().toISOString().slice(0, 10)}.csv`, csv);
    setNotice({
      tone: 'success',
      text: `Exported ${rows.length} subscriber${rows.length === 1 ? '' : 's'} to CSV.`,
    });
  };

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb
            items={[
              { label: 'Dashboard', to: '/ecommerce' },
              { label: 'Newsletters' },
            ]}
          />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Newsletters</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Grow your subscriber list, send promotional drops, and manage storefront signup settings.
          </p>
        </div>
        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
          <Button variant="ghost" onClick={() => handleExportCsv(false)}>
            <Icon name="download" size={16} /> Export CSV
          </Button>
          <Button variant="ghost" onClick={openAddModal}>
            <Icon name="plus" size={16} /> Add Subscriber
          </Button>
          <Button
            variant="primary"
            onClick={() => navigate('/ecommerce/newsletters/campaigns/create')}
          >
            <Icon name="mail" size={16} /> New Campaign
          </Button>
        </div>
      </header>

      <section
        aria-label="Newsletter overview"
        className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2 lg:tw-grid-cols-4"
      >
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-text-muted">Active Subscribers</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-tabular-nums tw-text-brand">
            {summary.active.toLocaleString(storeSettings.locale)}
          </div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            {summary.pending} pending confirmation
          </div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-text-muted">Unsubscribed & Bounced</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-tabular-nums">
            {summary.unsubscribed + summary.bounced}
          </div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            {summary.unsubscribed} opted out · {summary.bounced} bounced
          </div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-text-muted">Avg. Open / Click Rate</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-tabular-nums">
            {summary.sentCount > 0 ? `${summary.avgOpenRate}%` : '—'}
          </div>
          <div className="tw-mt-1 tw-text-xs tw-tabular-nums tw-text-muted">
            {summary.sentCount > 0 ? `${summary.avgClickRate}% average click-through` : 'No sent campaigns yet'}
          </div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-text-muted">Campaigns</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-tabular-nums">
            {summary.sentCount} sent
          </div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            {summary.scheduledCount} scheduled upcoming
          </div>
        </Card>
      </section>

      <Card>
        <div
          role="tablist"
          aria-label="Newsletter sections"
          className="tw-mb-5 tw-flex tw-flex-wrap tw-items-center tw-gap-1 tw-border-b tw-border-solid tw-border-hair tw-pb-3"
        >
          {[
            { id: 'subscribers', label: `Subscribers (${summary.totalSubscribers})` },
            { id: 'campaigns', label: 'Email Campaigns' },
            { id: 'settings', label: 'Signup Settings' },
          ].map((tabItem) => {
            const isActive = activeTab === tabItem.id;
            return (
              <button
                key={tabItem.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => setQuery({ tab: tabItem.id })}
                className={`tw-whitespace-nowrap tw-rounded-md tw-border-0 tw-px-3.5 tw-py-2 tw-text-sm tw-font-medium tw-transition-colors ${
                  isActive
                    ? 'tw-bg-[var(--c-brand)] tw-text-[var(--c-brand-contrast)]'
                    : 'tw-bg-transparent tw-text-muted hover:tw-bg-page hover:tw-text-ink'
                }`}
              >
                {tabItem.label}
              </button>
            );
          })}
        </div>

        {activeTab === 'campaigns' ? (
          <CampaignsTab onChanged={reload} />
        ) : activeTab === 'settings' ? (
          <NewsletterSettingsTab />
        ) : (
          <div>
            <div className="tw-flex tw-flex-wrap tw-gap-3">
              <label className="tw-min-w-[220px] tw-flex-1">
                <span className="visually-hidden">Search subscribers</span>
                <input
                  className="form-control tw-h-11"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Search email, subscriber name, or tag..."
                />
              </label>
              <select
                className="form-select tw-h-11 tw-w-full sm:tw-max-w-[175px]"
                aria-label="Filter by source"
                value={query.source}
                onChange={(event) => setQuery({ source: event.target.value, page: 1 })}
              >
                <option value="">All sources</option>
                {SUBSCRIBER_SOURCES.map((src) => (
                  <option key={src.code} value={src.code}>
                    {src.label}
                  </option>
                ))}
              </select>
              <select
                className="form-select tw-h-11 tw-w-full sm:tw-max-w-[165px]"
                aria-label="Filter by status"
                value={query.status}
                onChange={(event) => setQuery({ status: event.target.value, page: 1 })}
              >
                <option value="">All statuses</option>
                {Object.entries(SUBSCRIBER_STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              {hasFilters && (
                <Button variant="ghost" onClick={clearFilters}>
                  Clear
                </Button>
              )}
            </div>

            {activeSelected.length > 0 && (
              <div className="tw-mt-4 tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-3 tw-rounded-lg tw-border tw-border-solid tw-border-line tw-bg-page tw-px-4 tw-py-2.5">
                <span className="tw-text-sm tw-font-medium tw-tabular-nums">
                  {activeSelected.length} subscriber{activeSelected.length === 1 ? '' : 's'} selected
                </span>
                <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
                  <Button
                    variant="ghost"
                    disabled={bulkBusy}
                    onClick={() => handleBulkStatus('subscribed')}
                  >
                    Resubscribe
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={bulkBusy}
                    onClick={() => handleBulkStatus('unsubscribed')}
                  >
                    Unsubscribe
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={bulkBusy}
                    onClick={() => handleExportCsv(true)}
                  >
                    Export CSV
                  </Button>
                  <Button
                    variant="danger"
                    disabled={bulkBusy}
                    onClick={() => setBulkDeleteOpen(true)}
                  >
                    Delete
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
                <LoadError message="Unable to load newsletter subscribers." onRetry={reload} />
              </div>
            ) : loading ? (
              <LoadingBlock label="Loading subscribers" className="tw-mt-5 tw-h-48" />
            ) : !subscribers.length ? (
              <div className="tw-py-14 tw-text-center">
                <Icon name="mail" size={32} className="tw-mb-3 tw-text-muted" />
                <h2 className="tw-text-lg tw-font-semibold">No subscribers found</h2>
                <p className="tw-mt-1 tw-text-sm tw-text-muted">
                  {hasFilters
                    ? 'No subscribers match your search or filters.'
                    : 'Add subscribers manually or collect signups from your storefront footer.'}
                </p>
                <div className="tw-mt-4 tw-flex tw-justify-center tw-gap-2">
                  {hasFilters ? (
                    <Button variant="ghost" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  ) : (
                    <Button variant="primary" onClick={openAddModal}>
                      <Icon name="plus" size={16} /> Add First Subscriber
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="tw-overflow-x-auto">
                  <table className="admin-table tw-mt-5 tw-w-full tw-min-w-[880px]">
                    <caption className="visually-hidden">Newsletter subscribers</caption>
                    <thead>
                      <tr>
                        <th scope="col" className="tw-w-10">
                          <input
                            type="checkbox"
                            className="form-check-input"
                            aria-label="Select all visible subscribers"
                            checked={allVisibleSelected}
                            onChange={toggleSelectAll}
                          />
                        </th>
                        <th scope="col">
                          <SortButton
                            field="email"
                            label="Subscriber"
                            sort={query.sort}
                            order={query.dir}
                            onSort={handleSort}
                          />
                        </th>
                        <th scope="col" className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">
                          Source & Tags
                        </th>
                        <th scope="col">
                          <SortButton
                            field="status"
                            label="Status"
                            sort={query.sort}
                            order={query.dir}
                            onSort={handleSort}
                          />
                        </th>
                        <th scope="col">
                          <SortButton
                            field="subscribedAt"
                            label="Subscribed"
                            sort={query.sort}
                            order={query.dir}
                            onSort={handleSort}
                          />
                        </th>
                        <th scope="col" className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">
                          Operations
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {subscribers.map((sub) => {
                        const isBusy = busyId === sub.id;
                        return (
                          <tr key={sub.id}>
                            <td>
                              <input
                                type="checkbox"
                                className="form-check-input"
                                aria-label={`Select ${sub.email}`}
                                checked={activeSelected.includes(sub.id)}
                                onChange={() => toggleSelectRow(sub.id)}
                              />
                            </td>
                            <td>
                              <button
                                type="button"
                                onClick={() => openEditModal(sub)}
                                className="link-brand tw-border-0 tw-bg-transparent tw-p-0 tw-text-left tw-font-medium"
                              >
                                {sub.email}
                              </button>
                              <div className="tw-text-xs tw-text-muted">
                                {sub.name || 'No name provided'}
                              </div>
                            </td>
                            <td>
                              <div className="tw-text-sm">{getSourceLabel(sub.source)}</div>
                              {sub.tags.length > 0 && (
                                <div className="tw-mt-0.5 tw-text-xs tw-text-muted">
                                  {sub.tags.join(' · ')}
                                </div>
                              )}
                            </td>
                            <td>
                              <Pill tone={subscriberStatusTone(sub.status)}>
                                {subscriberStatusLabel(sub.status)}
                              </Pill>
                            </td>
                            <td className="tw-whitespace-nowrap tw-text-xs tw-tabular-nums tw-text-muted">
                              {formatNewsletterDate(sub.subscribedAt, storeSettings.locale)}
                            </td>
                            <td>
                              <div className="tw-flex tw-items-center tw-gap-2">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  aria-label={`Edit ${sub.email}`}
                                  title="Edit subscriber"
                                  onClick={() => openEditModal(sub)}
                                  className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-bg-[var(--c-brand)] tw-text-[var(--c-brand-contrast)] hover:tw-opacity-90 disabled:tw-opacity-50"
                                >
                                  <Icon name="edit" size={16} />
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  aria-label={
                                    sub.status === 'subscribed'
                                      ? `Unsubscribe ${sub.email}`
                                      : `Resubscribe ${sub.email}`
                                  }
                                  title={
                                    sub.status === 'subscribed' ? 'Unsubscribe' : 'Resubscribe'
                                  }
                                  onClick={() => handleToggleStatus(sub)}
                                  className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-transparent tw-text-ink hover:tw-bg-page disabled:tw-opacity-50"
                                >
                                  <Icon name="check" size={16} />
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  aria-label={`Delete ${sub.email}`}
                                  title="Delete subscriber"
                                  onClick={() => setDeleteTarget(sub)}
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

                <Pagination
                  page={meta.page}
                  pageSize={meta.perPage}
                  total={meta.total}
                  totalPages={meta.totalPages}
                  noun="Subscribers"
                  onPage={(page) => setQuery({ page })}
                  onPageSize={(perPage) => setQuery({ perPage: Number(perPage), page: 1 })}
                />
              </>
            )}
          </div>
        )}
      </Card>

      <SubscriberFormModal
        show={modalOpen}
        subscriber={editingSubscriber}
        busy={saving}
        serverError={modalError}
        onSave={handleSaveSubscriber}
        onCancel={() => {
          setModalOpen(false);
          setEditingSubscriber(null);
          setModalError('');
        }}
      />

      <ConfirmNewsletterModal
        show={Boolean(deleteTarget)}
        title="Remove subscriber?"
        message={
          deleteTarget
            ? `Permanently delete ${deleteTarget.email} from your newsletter list?`
            : ''
        }
        confirmLabel="Remove Subscriber"
        danger
        busy={bulkBusy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmNewsletterModal
        show={bulkDeleteOpen}
        title={`Delete ${activeSelected.length} selected subscribers?`}
        message="This will permanently remove the selected email addresses from your list."
        confirmLabel="Delete Selected"
        danger
        busy={bulkBusy}
        onConfirm={handleConfirmBulkDelete}
        onCancel={() => setBulkDeleteOpen(false)}
      />
    </div>
  );
}
