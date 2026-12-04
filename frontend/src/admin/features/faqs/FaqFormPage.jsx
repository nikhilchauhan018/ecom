import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useResource } from '../../hooks/useResource';
import {
  createFaq,
  deleteFaq,
  getFaq,
  listFaqCategories,
  updateFaq,
} from '../../services/api/faqs';
import {
  FAQ_PLACEMENTS,
  FAQ_STATUS_LABELS,
  validateFaqForm,
} from './faqUtils';
import ConfirmFaqModal from './components/ConfirmFaqModal';
import FaqStorefrontPreview from './components/FaqStorefrontPreview';

async function loadFaqFormData({ id }) {
  if (id) {
    return getFaq(id);
  }
  const catRes = await listFaqCategories();
  return {
    faq: null,
    categories: catRes.data,
    nextOrder: (catRes.summary?.totalFaqs || 0) + 1,
  };
}

function FaqEditorForm({ initialFaq, categories, nextOrder }) {
  const navigate = useNavigate();
  const isEditing = Boolean(initialFaq?.id);

  const [question, setQuestion] = useState(initialFaq?.question ?? '');
  const [answer, setAnswer] = useState(initialFaq?.answer ?? '');
  const [categoryId, setCategoryId] = useState(
    initialFaq?.categoryId ?? categories[0]?.id ?? '',
  );
  const [placements, setPlacements] = useState(
    initialFaq?.placements ?? ['help_center'],
  );
  const [order, setOrder] = useState(initialFaq?.order ?? nextOrder ?? 1);
  const [status, setStatus] = useState(initialFaq?.status ?? 'published');
  const [featured, setFeatured] = useState(Boolean(initialFaq?.featured));
  const [includeInSchema, setIncludeInSchema] = useState(
    initialFaq ? Boolean(initialFaq.includeInSchema) : true,
  );

  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [serverError, setServerError] = useState('');

  const selectedCategory = categories.find((c) => c.id === categoryId);

  const togglePlacement = (code) => {
    setPlacements((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code],
    );
    if (errors.placements) setErrors((prev) => ({ ...prev, placements: undefined }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setServerError('');

    const payload = {
      question: question.trim(),
      answer: answer.trim(),
      categoryId,
      placements,
      order: Number(order),
      status,
      featured,
      includeInSchema,
    };

    const nextErrors = validateFaqForm(payload);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    try {
      if (isEditing) {
        await updateFaq(initialFaq.id, payload);
      } else {
        await createFaq(payload);
      }
      navigate('/ecommerce/faqs');
    } catch (saveError) {
      setServerError(saveError.message || 'Unable to save FAQ.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!isEditing || deleting) return;
    setDeleting(true);
    setServerError('');
    try {
      await deleteFaq(initialFaq.id);
      navigate('/ecommerce/faqs');
    } catch (deleteError) {
      setServerError(deleteError.message || 'Unable to delete FAQ.');
      setDeleteOpen(false);
      setDeleting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb
            items={[
              { label: 'Dashboard', to: '/ecommerce' },
              { label: 'FAQs', to: '/ecommerce/faqs' },
              { label: isEditing ? 'Edit FAQ' : 'Create FAQ' },
            ]}
          />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">
            {isEditing ? 'Edit FAQ' : 'Create FAQ'}
          </h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Write concise answers shoppers can scan quickly across your Help Center, product pages, and checkout.
          </p>
        </div>
        <div className="tw-flex tw-items-center tw-gap-2">
          <Button variant="ghost" type="button" onClick={() => navigate('/ecommerce/faqs')}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={saving}>
            <Icon name="check" size={16} />
            {saving ? 'Saving…' : isEditing ? 'Save Changes' : 'Publish FAQ'}
          </Button>
        </div>
      </header>

      {serverError && (
        <div
          role="alert"
          className="tw-rounded-lg tw-bg-[var(--c-danger-bg)] tw-p-3 tw-text-sm tw-text-[var(--c-danger-ink)]"
        >
          {serverError}
        </div>
      )}

      <div className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-12">
        <div className="tw-flex tw-flex-col tw-gap-5 lg:tw-col-span-7">
          <Card className="tw-flex tw-flex-col tw-gap-4">
            <h2 className="tw-m-0 tw-text-base tw-font-semibold">Question & Answer</h2>

            <div>
              <label htmlFor="faq-question" className="form-label tw-text-sm tw-font-medium">
                Question <span className="tw-text-[var(--c-danger-ink)]">*</span>
              </label>
              <input
                id="faq-question"
                className={`form-control tw-h-11 ${errors.question ? 'is-invalid' : ''}`}
                value={question}
                onChange={(event) => {
                  setQuestion(event.target.value);
                  if (errors.question) setErrors((prev) => ({ ...prev, question: undefined }));
                }}
                placeholder="e.g., How long does shipping take and how do I track my order?"
                maxLength={240}
              />
              <div className="tw-mt-1 tw-flex tw-justify-between tw-text-xs tw-text-muted">
                <span>Phrase it the way customers actually ask.</span>
                <span className="tw-tabular-nums">{question.length}/240</span>
              </div>
              {errors.question && <div className="invalid-feedback tw-block">{errors.question}</div>}
            </div>

            <div>
              <label htmlFor="faq-answer" className="form-label tw-text-sm tw-font-medium">
                Answer <span className="tw-text-[var(--c-danger-ink)]">*</span>
              </label>
              <textarea
                id="faq-answer"
                rows={7}
                className={`form-control ${errors.answer ? 'is-invalid' : ''}`}
                value={answer}
                onChange={(event) => {
                  setAnswer(event.target.value);
                  if (errors.answer) setErrors((prev) => ({ ...prev, answer: undefined }));
                }}
                placeholder="Write a direct, easy-to-follow answer. Leave a blank line to separate paragraphs."
                maxLength={3000}
              />
              <div className="tw-mt-1 tw-flex tw-justify-between tw-text-xs tw-text-muted">
                <span>Use blank lines between paragraphs for scannability.</span>
                <span className="tw-tabular-nums">{answer.length}/3000</span>
              </div>
              {errors.answer && <div className="invalid-feedback tw-block">{errors.answer}</div>}
            </div>
          </Card>

          <Card className="tw-flex tw-flex-col tw-gap-4">
            <div className="tw-flex tw-items-center tw-justify-between tw-gap-2">
              <h2 className="tw-m-0 tw-text-base tw-font-semibold">Category & Storefront Placements</h2>
              <Link
                to="/ecommerce/faqs/categories"
                className="link-brand tw-text-xs tw-font-medium"
              >
                Manage categories
              </Link>
            </div>

            <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-3">
              <div className="sm:tw-col-span-2">
                <label htmlFor="faq-category" className="form-label tw-text-sm tw-font-medium">
                  Category <span className="tw-text-[var(--c-danger-ink)]">*</span>
                </label>
                <select
                  id="faq-category"
                  className={`form-select tw-h-11 ${errors.categoryId ? 'is-invalid' : ''}`}
                  value={categoryId}
                  onChange={(event) => {
                    setCategoryId(event.target.value);
                    if (errors.categoryId) setErrors((prev) => ({ ...prev, categoryId: undefined }));
                  }}
                >
                  <option value="">Select category…</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name} {cat.status === 'draft' ? '(Draft)' : ''}
                    </option>
                  ))}
                </select>
                {errors.categoryId && <div className="invalid-feedback">{errors.categoryId}</div>}
              </div>

              <div>
                <label htmlFor="faq-order" className="form-label tw-text-sm tw-font-medium">
                  Display order
                </label>
                <input
                  id="faq-order"
                  type="number"
                  min={1}
                  max={999}
                  className={`form-control tw-h-11 tw-tabular-nums ${errors.order ? 'is-invalid' : ''}`}
                  value={order}
                  onChange={(event) => {
                    setOrder(event.target.value);
                    if (errors.order) setErrors((prev) => ({ ...prev, order: undefined }));
                  }}
                />
                {errors.order && <div className="invalid-feedback">{errors.order}</div>}
              </div>
            </div>

            <div>
              <div className="tw-mb-2 tw-text-sm tw-font-medium">
                Show on storefront placements <span className="tw-text-[var(--c-danger-ink)]">*</span>
              </div>
              <div className="tw-grid tw-grid-cols-1 tw-gap-2.5 sm:tw-grid-cols-2">
                {FAQ_PLACEMENTS.map((slot) => {
                  const checked = placements.includes(slot.code);
                  return (
                    <label
                      key={slot.code}
                      className={`tw-flex tw-cursor-pointer tw-items-start tw-gap-3 tw-rounded-lg tw-border tw-border-solid tw-p-3 tw-transition-colors ${
                        checked
                          ? 'tw-border-[var(--c-brand)] tw-bg-page'
                          : 'tw-border-hair tw-bg-transparent hover:tw-bg-page'
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="form-check-input tw-mt-0.5"
                        checked={checked}
                        onChange={() => togglePlacement(slot.code)}
                      />
                      <span className="tw-min-w-0">
                        <span className="tw-block tw-text-sm tw-font-medium tw-text-ink">
                          {slot.label}
                        </span>
                        <span className="tw-mt-0.5 tw-block tw-text-xs tw-text-muted">
                          {slot.description}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
              {errors.placements && (
                <div className="tw-mt-1.5 tw-text-xs tw-text-[var(--c-danger-ink)]">
                  {errors.placements}
                </div>
              )}
            </div>
          </Card>
        </div>

        <div className="tw-flex tw-flex-col tw-gap-5 lg:tw-col-span-5">
          <Card className="tw-flex tw-flex-col tw-gap-4">
            <h2 className="tw-m-0 tw-text-base tw-font-semibold">Publishing & SEO</h2>

            <div>
              <label htmlFor="faq-status" className="form-label tw-text-sm tw-font-medium">
                Status
              </label>
              <select
                id="faq-status"
                className="form-select tw-h-11"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                {Object.entries(FAQ_STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-check form-switch tw-m-0">
              <input
                id="faq-featured"
                type="checkbox"
                className="form-check-input"
                checked={featured}
                onChange={(event) => setFeatured(event.target.checked)}
              />
              <label htmlFor="faq-featured" className="form-check-label tw-text-sm">
                Highlight in Featured Questions on Help Center
              </label>
            </div>

            <div className="form-check form-switch tw-m-0">
              <input
                id="faq-schema"
                type="checkbox"
                className="form-check-input"
                checked={includeInSchema}
                onChange={(event) => setIncludeInSchema(event.target.checked)}
              />
              <label htmlFor="faq-schema" className="form-check-label tw-text-sm">
                Include in FAQPage structured data (Google SEO rich snippet)
              </label>
            </div>

            {isEditing && (
              <div className="tw-border-t tw-border-solid tw-border-hair tw-pt-3">
                <Button
                  variant="danger"
                  type="button"
                  disabled={saving || deleting}
                  onClick={() => setDeleteOpen(true)}
                >
                  <Icon name="trash" size={16} /> Delete FAQ
                </Button>
              </div>
            )}
          </Card>

          <Card className="tw-flex tw-flex-col tw-gap-3">
            <div className="tw-flex tw-items-center tw-justify-between tw-gap-2">
              <h2 className="tw-m-0 tw-text-base tw-font-semibold">Live Storefront Preview</h2>
              <span className="tw-text-xs tw-text-muted">Accordion view</span>
            </div>
            <FaqStorefrontPreview
              singleMode
              faqs={[
                {
                  id: initialFaq?.id || 'preview-single',
                  question,
                  answer,
                  categoryName: selectedCategory?.name || 'Uncategorized',
                  featured,
                },
              ]}
            />
          </Card>
        </div>
      </div>

      <ConfirmFaqModal
        show={deleteOpen}
        title="Delete this FAQ?"
        message={`Permanently delete "${question || initialFaq?.question || 'this FAQ'}"?`}
        confirmLabel="Delete FAQ"
        danger
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteOpen(false)}
      />
    </form>
  );
}

export default function FaqFormPage() {
  const { id } = useParams();
  const { data, error, loading, reload } = useResource(loadFaqFormData, { id: id || '' });

  if (error) {
    return (
      <div className="tw-flex tw-flex-col tw-gap-4">
        <Breadcrumb
          items={[
            { label: 'Dashboard', to: '/ecommerce' },
            { label: 'FAQs', to: '/ecommerce/faqs' },
            { label: id ? 'Edit FAQ' : 'Create FAQ' },
          ]}
        />
        <LoadError message={error.message || 'Unable to load FAQ details.'} onRetry={reload} />
      </div>
    );
  }

  if (loading || !data) {
    return <LoadingBlock label="Loading FAQ editor" className="tw-h-64" />;
  }

  return (
    <FaqEditorForm
      key={data.faq?.id || 'create-faq'}
      initialFaq={data.faq}
      categories={data.categories}
      nextOrder={data.nextOrder}
    />
  );
}
