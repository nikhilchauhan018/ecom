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
  createFaqCategory,
  deleteFaqCategory,
  listFaqCategories,
  reorderFaqCategory,
  toggleFaqCategoryStatus,
  updateFaqCategory,
} from '../../services/api/faqs';
import {
  FAQ_STATUS_LABELS,
  faqStatusLabel,
  faqStatusTone,
  formatFaqDate,
} from './faqUtils';
import ConfirmFaqModal from './components/ConfirmFaqModal';
import FaqCategoryModal from './components/FaqCategoryModal';

const settings = getStoreSettings();
const QUERY = { search: '', status: '' };
const NO_CATEGORIES = [];
const EMPTY_SUMMARY = { total: 0, published: 0, draft: 0, totalFaqs: 0 };

export default function FaqCategoriesPage() {
  const [query, setQuery] = useQueryState(QUERY);
  const [searchInput, setSearchInput] = useSearchInput(
    query.search,
    (search) => setQuery({ search }, { replace: true }),
  );
  const { data: result, error, loading, reload } = useResource(listFaqCategories, query);

  const categories = result?.data ?? NO_CATEGORIES;
  const summary = result?.summary ?? EMPTY_SUMMARY;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [modalError, setModalError] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState(null);

  const hasFilters = Boolean(query.search || query.status);

  const openCreateModal = () => {
    setEditingCategory(null);
    setModalError('');
    setModalOpen(true);
  };

  const openEditModal = (cat) => {
    setEditingCategory(cat);
    setModalError('');
    setModalOpen(true);
  };

  const handleSaveCategory = async (payload) => {
    setSaving(true);
    setModalError('');
    setNotice(null);
    try {
      if (editingCategory?.id) {
        const updated = await updateFaqCategory(editingCategory.id, payload);
        setNotice({ tone: 'success', text: `Category "${updated.name}" updated.` });
      } else {
        const created = await createFaqCategory(payload);
        setNotice({ tone: 'success', text: `Category "${created.name}" created.` });
      }
      setModalOpen(false);
      setEditingCategory(null);
      reload();
    } catch (saveError) {
      setModalError(saveError.message || 'Unable to save FAQ category.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (cat) => {
    setBusyId(cat.id);
    setNotice(null);
    try {
      const updated = await toggleFaqCategoryStatus(cat.id);
      setNotice({
        tone: 'success',
        text: `"${updated.name}" is now ${faqStatusLabel(updated.status)}.`,
      });
      reload();
    } catch (toggleError) {
      setNotice({ tone: 'error', text: toggleError.message || 'Unable to update status.' });
    } finally {
      setBusyId('');
    }
  };

  const handleReorder = async (cat, direction) => {
    setBusyId(cat.id);
    setNotice(null);
    try {
      await reorderFaqCategory(cat.id, direction);
      reload();
    } catch (reorderError) {
      setNotice({ tone: 'error', text: reorderError.message || 'Unable to reorder category.' });
    } finally {
      setBusyId('');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setNotice(null);
    try {
      await deleteFaqCategory(deleteTarget.id);
      setNotice({ tone: 'success', text: `Category "${deleteTarget.name}" deleted.` });
      setDeleteTarget(null);
      reload();
    } catch (deleteError) {
      setNotice({ tone: 'error', text: deleteError.message || 'Unable to delete category.' });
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
              { label: 'FAQs', to: '/ecommerce/faqs' },
              { label: 'Categories' },
            ]}
          />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">FAQ Categories</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Group customer questions into clear Help Center sections and control their display order.
          </p>
        </div>
        <div className="tw-flex tw-items-center tw-gap-2">
          <Link
            to="/ecommerce/faqs"
            className="tw-inline-flex tw-h-10 tw-items-center tw-gap-2 tw-rounded-md tw-border tw-border-solid tw-border-field tw-px-4 tw-text-sm tw-font-medium tw-text-ink hover:tw-bg-page"
          >
            All FAQs
          </Link>
          <Button variant="primary" onClick={openCreateModal}>
            <Icon name="plus" size={16} /> Create Category
          </Button>
        </div>
      </header>

      <section
        aria-label="FAQ categories overview"
        className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-3"
      >
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-text-muted">Published Categories</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-tabular-nums tw-text-brand">
            {summary.published}
          </div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            Visible tabs on the storefront Help Center
          </div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-text-muted">Draft Categories</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-tabular-nums">
            {summary.draft}
          </div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            {summary.total} total categories created
          </div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-text-muted">Organized Questions</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-tabular-nums">
            {summary.totalFaqs}
          </div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            Across all active and draft FAQ groups
          </div>
        </Card>
      </section>

      <Card>
        <div className="tw-flex tw-flex-wrap tw-gap-3">
          <label className="tw-min-w-[220px] tw-flex-1">
            <span className="visually-hidden">Search FAQ categories</span>
            <input
              className="form-control tw-h-11"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search category name, slug, or description..."
            />
          </label>
          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[160px]"
            aria-label="Filter category status"
            value={query.status}
            onChange={(event) => setQuery({ status: event.target.value })}
          >
            <option value="">All statuses</option>
            {Object.entries(FAQ_STATUS_LABELS).map(([value, label]) => (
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
            <LoadError message="Unable to load FAQ categories." onRetry={reload} />
          </div>
        ) : loading ? (
          <LoadingBlock label="Loading FAQ categories" className="tw-mt-5 tw-h-44" />
        ) : !categories.length ? (
          <div className="tw-py-14 tw-text-center">
            <Icon name="list" size={32} className="tw-mb-3 tw-text-muted" />
            <h2 className="tw-text-lg tw-font-semibold">No FAQ categories found</h2>
            <p className="tw-mt-1 tw-text-sm tw-text-muted">
              {hasFilters ? 'Try clearing your filters.' : 'Create your first category to organize FAQs.'}
            </p>
            {hasFilters && (
              <button
                type="button"
                className="tw-mt-3 tw-border-0 tw-bg-transparent tw-text-sm tw-text-brand tw-underline"
                onClick={() => {
                  setSearchInput('');
                  setQuery(QUERY);
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="tw-overflow-x-auto">
            <table className="admin-table tw-mt-5 tw-w-full tw-min-w-[840px]">
              <caption className="visually-hidden">FAQ Categories</caption>
              <thead>
                <tr>
                  {['Order', 'Category', 'FAQs', 'Status', 'Updated', 'Operations'].map((heading) => (
                    <th key={heading} scope="col" className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {categories.map((cat, idx) => {
                  const isBusy = busyId === cat.id;
                  return (
                    <tr key={cat.id}>
                      <td>
                        <div className="tw-flex tw-items-center tw-gap-1.5">
                          <span className="tw-w-6 tw-text-sm tw-font-medium tw-tabular-nums tw-text-muted">
                            #{cat.order}
                          </span>
                          {!hasFilters && (
                            <div className="tw-flex tw-items-center tw-gap-0.5">
                              <button
                                type="button"
                                disabled={isBusy || idx === 0}
                                aria-label={`Move ${cat.name} up`}
                                title="Move up"
                                onClick={() => handleReorder(cat, 'up')}
                                className="tw-inline-flex tw-h-7 tw-w-7 tw-items-center tw-justify-center tw-rounded tw-border tw-border-solid tw-border-field tw-bg-transparent tw-text-ink hover:tw-bg-page disabled:tw-opacity-35"
                              >
                                <Icon name="arrowUp" size={13} />
                              </button>
                              <button
                                type="button"
                                disabled={isBusy || idx === categories.length - 1}
                                aria-label={`Move ${cat.name} down`}
                                title="Move down"
                                onClick={() => handleReorder(cat, 'down')}
                                className="tw-inline-flex tw-h-7 tw-w-7 tw-items-center tw-justify-center tw-rounded tw-border tw-border-solid tw-border-field tw-bg-transparent tw-text-ink hover:tw-bg-page disabled:tw-opacity-35"
                              >
                                <Icon name="arrowDown" size={13} />
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="tw-max-w-[380px]">
                        <button
                          type="button"
                          onClick={() => openEditModal(cat)}
                          className="link-brand tw-border-0 tw-bg-transparent tw-p-0 tw-text-left tw-font-medium"
                        >
                          {cat.name}
                        </button>
                        <div className="tw-mt-0.5 tw-text-xs tw-text-muted">
                          <span className="tw-font-mono">/{cat.slug}</span>
                          {cat.description && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{cat.description}</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="tw-whitespace-nowrap tw-tabular-nums">
                        <Link
                          to={`/ecommerce/faqs?categoryId=${cat.id}`}
                          className="link-brand tw-text-sm tw-font-medium"
                        >
                          {cat.faqCount} {cat.faqCount === 1 ? 'FAQ' : 'FAQs'}
                        </Link>
                      </td>
                      <td>
                        <Pill tone={faqStatusTone(cat.status)}>
                          {faqStatusLabel(cat.status)}
                        </Pill>
                      </td>
                      <td className="tw-whitespace-nowrap tw-text-xs tw-tabular-nums tw-text-muted">
                        {formatFaqDate(cat.updatedAt, settings.locale)}
                      </td>
                      <td>
                        <div className="tw-flex tw-items-center tw-gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Edit ${cat.name}`}
                            title="Edit category"
                            onClick={() => openEditModal(cat)}
                            className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-bg-[var(--c-brand)] tw-text-[var(--c-brand-contrast)] hover:tw-opacity-90 disabled:tw-opacity-50"
                          >
                            <Icon name="edit" size={16} />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={
                              cat.status === 'published'
                                ? `Move ${cat.name} to draft`
                                : `Publish ${cat.name}`
                            }
                            title={cat.status === 'published' ? 'Move to draft' : 'Publish'}
                            onClick={() => handleToggleStatus(cat)}
                            className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-transparent tw-text-ink hover:tw-bg-page disabled:tw-opacity-50"
                          >
                            <Icon name="check" size={16} />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Delete ${cat.name}`}
                            title="Delete category"
                            onClick={() => setDeleteTarget(cat)}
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

      <FaqCategoryModal
        show={modalOpen}
        category={editingCategory}
        nextOrder={summary.total + 1}
        busy={saving}
        serverError={modalError}
        onSave={handleSaveCategory}
        onCancel={() => {
          setModalOpen(false);
          setEditingCategory(null);
          setModalError('');
        }}
      />

      <ConfirmFaqModal
        show={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete "${deleteTarget.name}"?` : 'Delete category?'}
        message={
          deleteTarget?.faqCount > 0
            ? `"${deleteTarget.name}" still contains ${deleteTarget.faqCount} FAQ${deleteTarget.faqCount === 1 ? '' : 's'}. Reassign or delete those FAQs before removing this category.`
            : `Permanently delete the "${deleteTarget?.name}" FAQ category?`
        }
        confirmLabel="Delete Category"
        danger
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
