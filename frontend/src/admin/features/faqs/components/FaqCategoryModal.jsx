import { useState } from 'react';
import { Modal } from 'react-bootstrap';
import Button from '../../../components/ui/Button';
import {
  FAQ_STATUS_LABELS,
  slugifyFaqCategory,
  validateFaqCategoryForm,
} from '../faqUtils';

function CategoryModalForm({ initial, nextOrder, busy, serverError, onSave, onCancel }) {
  const isEditing = Boolean(initial?.id);
  const [name, setName] = useState(initial?.name ?? '');
  const [slug, setSlug] = useState(initial?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(isEditing);
  const [description, setDescription] = useState(initial?.description ?? '');
  const [order, setOrder] = useState(initial?.order ?? nextOrder);
  const [status, setStatus] = useState(initial?.status ?? 'published');
  const [errors, setErrors] = useState({});

  const handleNameChange = (value) => {
    setName(value);
    if (!slugTouched) {
      setSlug(slugifyFaqCategory(value));
    }
    if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
  };

  const handleSlugChange = (value) => {
    setSlugTouched(true);
    setSlug(value);
    if (errors.slug) setErrors((prev) => ({ ...prev, slug: undefined }));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const payload = {
      name: name.trim(),
      slug: slugifyFaqCategory(slug || name),
      description: description.trim(),
      order: Number(order),
      status,
    };
    const nextErrors = validateFaqCategoryForm(payload);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    onSave(payload);
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Modal.Header closeButton={!busy} className="tw-border-b tw-border-solid tw-border-hair">
        <Modal.Title className="tw-text-base tw-font-semibold">
          {isEditing ? `Edit "${initial.name}"` : 'Create FAQ Category'}
        </Modal.Title>
      </Modal.Header>

      <Modal.Body className="tw-flex tw-flex-col tw-gap-4">
        {serverError && (
          <div
            role="alert"
            className="tw-rounded-lg tw-bg-[var(--c-danger-bg)] tw-p-3 tw-text-sm tw-text-[var(--c-danger-ink)]"
          >
            {serverError}
          </div>
        )}

        <div>
          <label htmlFor="faq-cat-name" className="form-label tw-text-sm tw-font-medium">
            Category name <span className="tw-text-[var(--c-danger-ink)]">*</span>
          </label>
          <input
            id="faq-cat-name"
            className={`form-control tw-h-11 ${errors.name ? 'is-invalid' : ''}`}
            value={name}
            onChange={(event) => handleNameChange(event.target.value)}
            placeholder="e.g., Orders & Shipping"
            maxLength={80}
          />
          {errors.name && <div className="invalid-feedback">{errors.name}</div>}
        </div>

        <div>
          <label htmlFor="faq-cat-slug" className="form-label tw-text-sm tw-font-medium">
            URL slug <span className="tw-text-[var(--c-danger-ink)]">*</span>
          </label>
          <input
            id="faq-cat-slug"
            className={`form-control tw-h-11 tw-font-mono tw-text-sm ${errors.slug ? 'is-invalid' : ''}`}
            value={slug}
            onChange={(event) => handleSlugChange(event.target.value)}
            placeholder="orders-shipping"
            maxLength={64}
          />
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            Used for Help Center anchor links (e.g., <span className="tw-font-mono">/faqs#{slug || 'category-slug'}</span>).
          </div>
          {errors.slug && <div className="invalid-feedback">{errors.slug}</div>}
        </div>

        <div>
          <label htmlFor="faq-cat-desc" className="form-label tw-text-sm tw-font-medium">
            Short description
          </label>
          <textarea
            id="faq-cat-desc"
            rows={2}
            className="form-control"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="One-line summary shown under the category heading on the storefront."
            maxLength={220}
          />
        </div>

        <div className="tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2">
          <div>
            <label htmlFor="faq-cat-order" className="form-label tw-text-sm tw-font-medium">
              Display order
            </label>
            <input
              id="faq-cat-order"
              type="number"
              min={1}
              max={999}
              className={`form-control tw-h-11 tw-tabular-nums ${errors.order ? 'is-invalid' : ''}`}
              value={order}
              onChange={(event) => setOrder(event.target.value)}
            />
            {errors.order && <div className="invalid-feedback">{errors.order}</div>}
          </div>

          <div>
            <label htmlFor="faq-cat-status" className="form-label tw-text-sm tw-font-medium">
              Status
            </label>
            <select
              id="faq-cat-status"
              className="form-select tw-h-11"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              {Object.entries(FAQ_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
        </div>
      </Modal.Body>

      <Modal.Footer className="tw-border-t tw-border-solid tw-border-hair">
        <Button variant="ghost" type="button" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={busy}>
          {busy ? 'Saving…' : isEditing ? 'Save Changes' : 'Create Category'}
        </Button>
      </Modal.Footer>
    </form>
  );
}

export default function FaqCategoryModal({
  show,
  category,
  nextOrder = 1,
  busy = false,
  serverError = '',
  onSave,
  onCancel,
}) {
  return (
    <Modal show={show} onHide={busy ? undefined : onCancel} centered>
      {show && (
        <CategoryModalForm
          key={category?.id || 'new'}
          initial={category}
          nextOrder={nextOrder}
          busy={busy}
          serverError={serverError}
          onSave={onSave}
          onCancel={onCancel}
        />
      )}
    </Modal>
  );
}
