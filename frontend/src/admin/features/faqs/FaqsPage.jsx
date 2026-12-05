import { useState } from 'react';
import { Modal } from 'react-bootstrap';
import { Link, useNavigate } from 'react-router-dom';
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
  bulkDeleteFaqs,
  bulkUpdateFaqStatus,
  deleteFaq,
  listFaqs,
  reorderFaq,
  toggleFaqStatus,
} from '../../services/api/faqs';
import {
  FAQ_PLACEMENTS,
  FAQ_STATUS_LABELS,
  faqStatusLabel,
  faqStatusTone,
  formatFaqDate,
  getFaqPlacementMeta,
} from './faqUtils';
import ConfirmFaqModal from './components/ConfirmFaqModal';
import FaqStorefrontPreview from './components/FaqStorefrontPreview';

const settings = getStoreSettings();
const QUERY = {
  search: '',
  categoryId: '',
  status: '',
  placement: '',
  sort: 'order',
  dir: 'asc',
  page: 1,
  perPage: 10,
};
const NO_ROWS = [];
const EMPTY_SUMMARY = {
  total: 0,
  published: 0,
  draft: 0,
  featured: 0,
  activeCategories: 0,
  totalCategories: 0,
  helpfulRate: 0,
  helpfulVotes: 0,
};

export default function FaqsPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useQueryState(QUERY);
  const [searchInput, setSearchInput] = useSearchInput(
    query.search,
    (search) => setQuery({ search, page: 1 }, { replace: true }),
  );

  const { data: result, error, loading, reload } = useResource(listFaqs, query);

  const faqs = result?.data ?? NO_ROWS;
  const allPublished = result?.allPublished ?? NO_ROWS;
  const categories = result?.categories ?? NO_ROWS;
  const summary = result?.summary ?? EMPTY_SUMMARY;
  const meta = result?.meta ?? { page: 1, perPage: 10, total: 0, totalPages: 1 };

  const [selectedIds, setSelectedIds] = useState([]);
  const [expandedId, setExpandedId] = useState('');
  const [busyId, setBusyId] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [notice, setNotice] = useState(null);

  const hasFilters = Boolean(query.search || query.categoryId || query.status || query.placement);
  const canReorder = !hasFilters && query.sort === 'order' && query.dir === 'asc';
  const visibleIds = faqs.map((item) => item.id);
  const activeSelected = selectedIds.filter((id) => visibleIds.includes(id));
  const allVisibleSelected = visibleIds.length > 0 && activeSelected.length === visibleIds.length;

  const clearFilters = () => {
    setSearchInput('');
    setSelectedIds([]);
    setQuery({ ...QUERY, perPage: query.perPage });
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

  const handleToggleStatus = async (faq) => {
    setBusyId(faq.id);
    setNotice(null);
    try {
      const updated = await toggleFaqStatus(faq.id);
      setNotice({
        tone: 'success',
        text: `FAQ moved to ${faqStatusLabel(updated.status)}.`,
      });
      reload();
    } catch (toggleError) {
      setNotice({ tone: 'error', text: toggleError.message || 'Unable to update FAQ status.' });
    } finally {
      setBusyId('');
    }
  };

  const handleReorder = async (faq, direction) => {
    setBusyId(faq.id);
    setNotice(null);
    try {
      await reorderFaq(faq.id, direction);
      reload();
    } catch (reorderError) {
      setNotice({ tone: 'error', text: reorderError.message || 'Unable to reorder FAQ.' });
    } finally {
      setBusyId('');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || bulkBusy) return;
    setBulkBusy(true);
    setNotice(null);
    try {
      await deleteFaq(deleteTarget.id);
      setSelectedIds((prev) => prev.filter((id) => id !== deleteTarget.id));
      setDeleteTarget(null);
      setNotice({ tone: 'success', text: 'FAQ deleted.' });
      reload();
    } catch (deleteError) {
      setNotice({ tone: 'error', text: deleteError.message || 'Unable to delete FAQ.' });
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
      const res = await bulkUpdateFaqStatus(activeSelected, nextStatus);
      setSelectedIds([]);
      setNotice({
        tone: 'success',
        text: `${res.updatedCount} FAQ${res.updatedCount === 1 ? '' : 's'} marked as ${faqStatusLabel(nextStatus)}.`,
      });
      reload();
    } catch (bulkError) {
      setNotice({ tone: 'error', text: bulkError.message || 'Unable to update selected FAQs.' });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (!activeSelected.length || bulkBusy) return;
    setBulkBusy(true);
    setNotice(null);
    try {
      const res = await bulkDeleteFaqs(activeSelected);
      setSelectedIds([]);
      setBulkDeleteOpen(false);
      setNotice({
        tone: 'success',
        text: `${res.deletedCount} FAQ${res.deletedCount === 1 ? '' : 's'} deleted.`,
      });
      reload();
    } catch (bulkError) {
      setNotice({ tone: 'error', text: bulkError.message || 'Unable to delete selected FAQs.' });
      setBulkDeleteOpen(false);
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
              { label: 'FAQs' },
            ]}
          />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Frequently Asked Questions</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Manage storefront help center answers, product page Q&As, and checkout reassurance tips.
          </p>
        </div>
        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
          <Button variant="ghost" onClick={() => setPreviewOpen(true)}>
            <Icon name="eye" size={16} /> Preview Help Center
          </Button>
          <Button variant="ghost" onClick={() => navigate('/ecommerce/faqs/categories')}>
            <Icon name="list" size={16} /> Categories
          </Button>
          <Button variant="primary" onClick={() => navigate('/ecommerce/faqs/create')}>
            <Icon name="plus" size={16} /> Create FAQ
          </Button>
        </div>
      </header>

      <section
        aria-label="FAQ metrics"
        className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2 lg:tw-grid-cols-4"
      >
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-text-muted">Published FAQs</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-tabular-nums tw-text-brand">
            {summary.published}
          </div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            {summary.featured} featured on Help Center
          </div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-text-muted">Drafts</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-tabular-nums">
            {summary.draft}
          </div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            {summary.total} total questions configured
          </div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-text-muted">Active Categories</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-tabular-nums">
            {summary.activeCategories}
          </div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            of {summary.totalCategories} total categories
          </div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-text-muted">Customer Helpful Rate</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-tabular-nums">
            {summary.helpfulVotes > 0 ? `${summary.helpfulRate}%` : '—'}
          </div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            {summary.helpfulVotes.toLocaleString(settings.locale)} storefront votes
          </div>
        </Card>
      </section>

      <Card>
        <div className="tw-flex tw-flex-wrap tw-gap-3">
          <label className="tw-min-w-[220px] tw-flex-1">
            <span className="visually-hidden">Search FAQs</span>
            <input
              className="form-control tw-h-11"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search questions, answers, or category..."
            />
          </label>
          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[200px]"
            aria-label="Filter by category"
            value={query.categoryId}
            onChange={(event) => setQuery({ categoryId: event.target.value, page: 1 })}
          >
            <option value="">All categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[190px]"
            aria-label="Filter by placement"
            value={query.placement}
            onChange={(event) => setQuery({ placement: event.target.value, page: 1 })}
          >
            <option value="">All placements</option>
            {FAQ_PLACEMENTS.map((slot) => (
              <option key={slot.code} value={slot.code}>
                {slot.label}
              </option>
            ))}
          </select>
          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[150px]"
            aria-label="Filter by status"
            value={query.status}
            onChange={(event) => setQuery({ status: event.target.value, page: 1 })}
          >
            <option value="">All statuses</option>
            {Object.entries(FAQ_STATUS_LABELS).map(([value, label]) => (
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
              {activeSelected.length} FAQ{activeSelected.length === 1 ? '' : 's'} selected
            </span>
            <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
              <Button
                variant="ghost"
                disabled={bulkBusy}
                onClick={() => handleBulkStatus('published')}
              >
                Publish
              </Button>
              <Button
                variant="ghost"
                disabled={bulkBusy}
                onClick={() => handleBulkStatus('draft')}
              >
                Move to Draft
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
            <LoadError message="Unable to load FAQs." onRetry={reload} />
          </div>
        ) : loading ? (
          <LoadingBlock label="Loading FAQs" className="tw-mt-5 tw-h-48" />
        ) : !faqs.length ? (
          <div className="tw-py-14 tw-text-center">
            <Icon name="help" size={32} className="tw-mb-3 tw-text-muted" />
            <h2 className="tw-text-lg tw-font-semibold">No FAQs found</h2>
            <p className="tw-mt-1 tw-text-sm tw-text-muted">
              {hasFilters
                ? 'No questions match your current search or filter selection.'
                : 'Add your first customer question to populate the storefront Help Center.'}
            </p>
            <div className="tw-mt-4 tw-flex tw-justify-center tw-gap-2">
              {hasFilters ? (
                <Button variant="ghost" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : (
                <Button variant="primary" onClick={() => navigate('/ecommerce/faqs/create')}>
                  <Icon name="plus" size={16} /> Create First FAQ
                </Button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="tw-mt-5 tw-overflow-x-auto">
              <table className="admin-table tw-w-full tw-min-w-[700px]">
                <caption className="visually-hidden">Storefront FAQs</caption>
                <thead>
                  <tr>
                    <th scope="col" className="tw-w-10">
                      <input
                        type="checkbox"
                        className="form-check-input"
                        aria-label="Select all visible FAQs"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAll}
                      />
                    </th>
                    <th scope="col" className="tw-w-24">
                      <SortButton
                        field="order"
                        label="Order"
                        sort={query.sort}
                        order={query.dir}
                        onSort={handleSort}
                      />
                    </th>
                    <th scope="col">
                      <SortButton
                        field="question"
                        label="Question & Answer"
                        sort={query.sort}
                        order={query.dir}
                        onSort={handleSort}
                      />
                    </th>
                    <th scope="col">
                      <SortButton
                        field="category"
                        label="Category & Slots"
                        sort={query.sort}
                        order={query.dir}
                        onSort={handleSort}
                      />
                    </th>
                    <th scope="col">
                      <SortButton
                        field="helpful"
                        label="Helpful"
                        sort={query.sort}
                        order={query.dir}
                        onSort={handleSort}
                      />
                    </th>
                    <th scope="col" className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">
                      Status
                    </th>
                    <th scope="col">
                      <SortButton
                        field="updatedAt"
                        label="Updated"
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
                  {faqs.map((faq, idx) => {
                    const isBusy = busyId === faq.id;
                    const isExpanded = expandedId === faq.id;
                    const totalVotes = (faq.helpfulYes || 0) + (faq.helpfulNo || 0);
                    const rate =
                      totalVotes > 0 ? Math.round(((faq.helpfulYes || 0) / totalVotes) * 100) : null;
                    const placementSummary = faq.placements
                      .map((code) => getFaqPlacementMeta(code).label.replace(' (/faqs)', ''))
                      .join(' · ');

                    return (
                      <tr key={faq.id}>
                        <td>
                          <input
                            type="checkbox"
                            className="form-check-input"
                            aria-label={`Select "${faq.question}"`}
                            checked={activeSelected.includes(faq.id)}
                            onChange={() => toggleSelectRow(faq.id)}
                          />
                        </td>
                        <td>
                          <div className="tw-flex tw-items-center tw-gap-1.5">
                            <span className="tw-w-6 tw-text-sm tw-font-medium tw-tabular-nums tw-text-muted">
                              #{faq.order}
                            </span>
                            {canReorder && (
                              <div className="tw-flex tw-items-center tw-gap-0.5">
                                <button
                                  type="button"
                                  disabled={isBusy || (meta.page === 1 && idx === 0)}
                                  aria-label={`Move "${faq.question}" up`}
                                  title="Move up"
                                  onClick={() => handleReorder(faq, 'up')}
                                  className="tw-inline-flex tw-h-7 tw-w-7 tw-items-center tw-justify-center tw-rounded tw-border tw-border-solid tw-border-field tw-bg-transparent tw-text-ink hover:tw-bg-page disabled:tw-opacity-35"
                                >
                                  <Icon name="arrowUp" size={13} />
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    isBusy || (meta.page === meta.totalPages && idx === faqs.length - 1)
                                  }
                                  aria-label={`Move "${faq.question}" down`}
                                  title="Move down"
                                  onClick={() => handleReorder(faq, 'down')}
                                  className="tw-inline-flex tw-h-7 tw-w-7 tw-items-center tw-justify-center tw-rounded tw-border tw-border-solid tw-border-field tw-bg-transparent tw-text-ink hover:tw-bg-page disabled:tw-opacity-35"
                                >
                                  <Icon name="arrowDown" size={13} />
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="tw-max-w-[360px]">
                          <div className="tw-flex tw-items-start tw-justify-between tw-gap-2">
                            <Link
                              to={`/ecommerce/faqs/${faq.id}/edit`}
                              className="link-brand tw-font-medium"
                            >
                              {faq.question}
                            </Link>
                          </div>
                          <div className="tw-mt-1 tw-text-xs tw-text-muted">
                            {isExpanded ? (
                              <span className="tw-block tw-whitespace-pre-line tw-leading-relaxed tw-text-ink">
                                {faq.answer}
                              </span>
                            ) : (
                              <span className="tw-line-clamp-1">{faq.answer}</span>
                            )}
                          </div>
                          <div className="tw-mt-1 tw-flex tw-items-center tw-gap-2 tw-text-xs tw-text-muted">
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExpanded ? '' : faq.id)}
                              className="tw-border-0 tw-bg-transparent tw-p-0 tw-text-xs tw-text-brand hover:tw-underline"
                            >
                              {isExpanded ? 'Hide answer' : 'Read answer'}
                            </button>
                            {faq.featured && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Featured</span>
                              </>
                            )}
                            {faq.includeInSchema && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>SEO Schema</span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="tw-max-w-[230px]">
                          <div className="tw-text-sm tw-font-medium">{faq.categoryName}</div>
                          <div className="tw-mt-0.5 tw-text-xs tw-text-muted">{placementSummary}</div>
                        </td>
                        <td className="tw-whitespace-nowrap tw-tabular-nums">
                          {rate !== null ? (
                            <div>
                              <div className="tw-text-sm tw-font-medium">{rate}%</div>
                              <div className="tw-text-xs tw-text-muted">
                                {faq.helpfulYes}/{totalVotes} helpful
                              </div>
                            </div>
                          ) : (
                            <span className="tw-text-xs tw-text-muted">No votes yet</span>
                          )}
                        </td>
                        <td>
                          <Pill tone={faqStatusTone(faq.status)}>
                            {faqStatusLabel(faq.status)}
                          </Pill>
                        </td>
                        <td className="tw-whitespace-nowrap tw-text-xs tw-tabular-nums tw-text-muted">
                          {formatFaqDate(faq.updatedAt, settings.locale)}
                        </td>
                        <td>
                          <div className="tw-flex tw-items-center tw-gap-2">
                            <Link
                              to={`/ecommerce/faqs/${faq.id}/edit`}
                              aria-label={`Edit "${faq.question}"`}
                              title="Edit FAQ"
                              className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-bg-[var(--c-brand)] tw-text-[var(--c-brand-contrast)] hover:tw-opacity-90"
                            >
                              <Icon name="edit" size={16} />
                            </Link>
                            <button
                              type="button"
                              disabled={isBusy}
                              aria-label={
                                faq.status === 'published'
                                  ? `Move "${faq.question}" to draft`
                                  : `Publish "${faq.question}"`
                              }
                              title={faq.status === 'published' ? 'Move to draft' : 'Publish'}
                              onClick={() => handleToggleStatus(faq)}
                              className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-transparent tw-text-ink hover:tw-bg-page disabled:tw-opacity-50"
                            >
                              <Icon name="check" size={16} />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              aria-label={`Delete "${faq.question}"`}
                              title="Delete FAQ"
                              onClick={() => setDeleteTarget(faq)}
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
              noun="FAQs"
              onPage={(page) => setQuery({ page })}
              onPageSize={(perPage) => setQuery({ perPage: Number(perPage), page: 1 })}
            />
          </>
        )}
      </Card>

      <Modal show={previewOpen} onHide={() => setPreviewOpen(false)} size="lg" centered scrollable>
        <Modal.Header closeButton className="tw-border-b tw-border-solid tw-border-hair">
          <Modal.Title className="tw-text-base tw-font-semibold">
            Storefront Help Center Preview
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p className="tw-mb-4 tw-text-sm tw-text-muted">
            Previewing {allPublished.length} published FAQ{allPublished.length === 1 ? '' : 's'} as shoppers see them on <span className="tw-font-mono">/faqs</span>.
          </p>
          <FaqStorefrontPreview faqs={allPublished} categories={categories} />
        </Modal.Body>
        <Modal.Footer className="tw-border-t tw-border-solid tw-border-hair">
          <Button variant="ghost" onClick={() => setPreviewOpen(false)}>
            Close Preview
          </Button>
        </Modal.Footer>
      </Modal>

      <ConfirmFaqModal
        show={Boolean(deleteTarget)}
        title="Delete FAQ?"
        message={
          deleteTarget
            ? `Remove "${deleteTarget.question}" from all storefront placements?`
            : ''
        }
        confirmLabel="Delete FAQ"
        danger
        busy={bulkBusy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmFaqModal
        show={bulkDeleteOpen}
        title={`Delete ${activeSelected.length} selected FAQs?`}
        message="This will permanently remove the selected questions from your Help Center and product pages."
        confirmLabel="Delete Selected"
        danger
        busy={bulkBusy}
        onConfirm={handleConfirmBulkDelete}
        onCancel={() => setBulkDeleteOpen(false)}
      />
    </div>
  );
}
