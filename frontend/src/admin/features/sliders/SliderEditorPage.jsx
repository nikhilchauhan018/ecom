import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Form from 'react-bootstrap/Form';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import Pill from '../../components/ui/Pill';
import {
  addSlide,
  createSlider,
  deleteSlide,
  getSlider,
  reorderSlide,
  resolveSliderImageUrl,
  toggleSlideStatus,
  updateSlide,
  updateSlider,
} from '../../services/api/sliders';
import {
  normalizeSliderKey,
  SLIDER_PLACEMENTS,
  SLIDER_STATUS_LABELS,
  validateSliderForm,
} from './sliderUtils';
import SliderLivePreview from './components/SliderLivePreview';
import SlideFormModal from './components/SlideFormModal';
import ConfirmSliderModal from './components/ConfirmSliderModal';
import { safeAssetSrc } from '../appearance/appearanceUtils';

const EMPTY_SLIDER = {
  name: '',
  key: '',
  placement: 'home_hero_slider',
  description: '',
  status: 'published',
  autoplay: true,
  autoplaySpeed: 5000,
  showArrows: true,
  showDots: true,
  infiniteLoop: true,
  slides: [],
};

export default function SliderEditorPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const [slider, setSlider] = useState(EMPTY_SLIDER);
  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [slideBusy, setSlideBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [slideModal, setSlideModal] = useState({ open: false, slide: null });
  const [deleteSlideTarget, setDeleteSlideTarget] = useState(null);

  useEffect(() => {
    if (!isEdit) return undefined;
    let active = true;
    getSlider(id)
      .then((result) => {
        if (!active) return;
        if (!result) {
          setLoadError('Slider not found.');
          return;
        }
        setSlider(result);
      })
      .catch((fetchError) => {
        if (active) setLoadError(fetchError.message || 'Unable to load slider.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [id, isEdit]);

  const updateField = (key, value) => {
    setSlider((current) => ({ ...current, [key]: value }));
    if (error) setError('');
  };

  const handleSaveSlider = async (event) => {
    event.preventDefault();
    const validationError = validateSliderForm(slider);
    if (validationError) {
      setError(validationError);
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        ...slider,
        key: normalizeSliderKey(slider.key || slider.name),
        autoplaySpeed: Math.max(1500, Number(slider.autoplaySpeed) || 5000),
      };
      if (isEdit) {
        const updated = await updateSlider(id, payload);
        setSlider(updated);
        setNotice('Slider settings saved.');
      } else {
        const created = await createSlider(payload);
        navigate(`/ecommerce/sliders/${created.id}/edit`, { replace: true });
      }
    } catch (saveError) {
      setError(saveError.message || 'Unable to save slider.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSlide = async (slidePayload) => {
    if (!isEdit) return;
    setSlideBusy(true);
    setNotice('');
    try {
      const updated = slideModal.slide
        ? await updateSlide(id, slideModal.slide.id, slidePayload)
        : await addSlide(id, slidePayload);
      setSlider(updated);
      setSlideModal({ open: false, slide: null });
      setNotice(slideModal.slide ? 'Slide updated.' : 'New slide added to slider.');
    } finally {
      setSlideBusy(false);
    }
  };

  const handleReorder = async (index, direction) => {
    if (!isEdit || slideBusy) return;
    setSlideBusy(true);
    setError('');
    try {
      const updated = await reorderSlide(id, index, direction);
      setSlider(updated);
    } catch (reorderError) {
      setError(reorderError.message || 'Unable to reorder slide.');
    } finally {
      setSlideBusy(false);
    }
  };

  const handleToggleSlide = async (slideId) => {
    if (!isEdit || slideBusy) return;
    setSlideBusy(true);
    setError('');
    try {
      const updated = await toggleSlideStatus(id, slideId);
      setSlider(updated);
    } catch (toggleError) {
      setError(toggleError.message || 'Unable to update slide status.');
    } finally {
      setSlideBusy(false);
    }
  };

  const handleConfirmDeleteSlide = async () => {
    if (!isEdit || !deleteSlideTarget || slideBusy) return;
    setSlideBusy(true);
    setError('');
    try {
      const updated = await deleteSlide(id, deleteSlideTarget.id);
      setSlider(updated);
      setDeleteSlideTarget(null);
      setNotice('Slide removed.');
    } catch (deleteError) {
      setError(deleteError.message || 'Unable to remove slide.');
      setDeleteSlideTarget(null);
    } finally {
      setSlideBusy(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <div role="status" aria-label="Loading slider" className="tw-h-60 tw-animate-pulse tw-rounded tw-bg-page" />
      </Card>
    );
  }

  if (loadError) {
    return (
      <Card className="tw-space-y-3">
        <p role="alert" className="tw-text-[var(--c-danger-ink)]">{loadError}</p>
        <Link to="/ecommerce/sliders" className="link-brand tw-inline-block">Back to Sliders</Link>
      </Card>
    );
  }

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb items={[
            { label: 'Dashboard', to: '/ecommerce' },
            { label: 'Sliders', to: '/ecommerce/sliders' },
            { label: isEdit ? slider.name || 'Edit Slider' : 'Create Slider' },
          ]} />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">
            {isEdit ? slider.name : 'Create Slider'}
          </h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Add, reorder, and preview multiple rotating slides for your storefront carousel.
          </p>
        </div>
        <div className="tw-flex tw-flex-wrap tw-gap-2">
          <Button variant="brandOutline" onClick={() => navigate('/ecommerce/sliders')}>
            Back to list
          </Button>
          {isEdit && (
            <Button variant="primary" onClick={() => setSlideModal({ open: true, slide: null })}>
              <Icon name="plus" size={16} /> Add Slide
            </Button>
          )}
        </div>
      </header>

      {error && (
        <div role="alert" className="tw-rounded-lg tw-bg-[var(--c-danger-bg)] tw-p-3 tw-text-sm tw-text-[var(--c-danger-ink)]">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="tw-rounded-lg tw-bg-[var(--c-success-bg)] tw-p-3 tw-text-sm tw-text-[var(--c-success-ink)]">
          {notice}
        </div>
      )}

      <div className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-3">
        <div className="tw-flex tw-flex-col tw-gap-5 lg:tw-col-span-2">
          <Card>
            <SliderLivePreview slider={slider} />
          </Card>

          <Card>
            <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-3">
              <div>
                <h2 className="tw-text-[15px] tw-font-semibold">
                  Slides ({slider.slides.length})
                </h2>
                <p className="tw-text-xs tw-text-muted">
                  Slides rotate in the order shown below. Disable any slide to pause it without deleting.
                </p>
              </div>
              {isEdit ? (
                <Button variant="brandOutline" onClick={() => setSlideModal({ open: true, slide: null })}>
                  <Icon name="plus" size={15} /> Add Slide
                </Button>
              ) : (
                <span className="tw-text-xs tw-text-muted">Save slider settings first to add slides.</span>
              )}
            </div>

            {!slider.slides.length ? (
              <div className="tw-mt-4 tw-rounded-xl tw-border tw-border-dashed tw-border-field tw-bg-page tw-py-10 tw-text-center tw-text-sm tw-text-muted">
                {isEdit ? 'No slides yet. Click "Add Slide" to add your first hero banner.' : 'Create the slider on the right to start adding slides.'}
              </div>
            ) : (
              <div className="tw-mt-4 tw-space-y-3">
                {slider.slides.map((slide, index) => (
                  <div
                    key={slide.id}
                    className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-4 tw-rounded-xl tw-border tw-border-solid tw-border-line tw-bg-page tw-p-3.5"
                  >
                    <div className="tw-flex tw-min-w-0 tw-items-center tw-gap-3.5">
                      <span className="tw-inline-flex tw-h-7 tw-w-7 tw-shrink-0 tw-items-center tw-justify-center tw-rounded-full tw-bg-card tw-text-xs tw-font-semibold tw-text-muted">
                        {index + 1}
                      </span>
                      <div
                        className="tw-flex tw-h-14 tw-w-24 tw-shrink-0 tw-items-center tw-justify-center tw-overflow-hidden tw-rounded-lg tw-border tw-border-solid tw-border-hair"
                        style={{ backgroundColor: slide.backdropColor }}
                      >
                        {safeAssetSrc(resolveSliderImageUrl(slide.imageUrl)) ? (
                          <img
                            src={safeAssetSrc(resolveSliderImageUrl(slide.imageUrl))}
                            alt={slide.imageAlt || slide.title}
                            className="tw-h-full tw-w-full tw-object-cover"
                          />
                        ) : (
                          <Icon name="image" size={18} className="tw-text-[#17181a]/60" />
                        )}
                      </div>
                      <div className="tw-min-w-0">
                        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
                          <span className="tw-truncate tw-font-semibold">
                            {slide.title.replace(/\n/g, ' ')}
                          </span>
                          <Pill tone={slide.active ? 'ok' : 'wait'}>
                            {slide.active ? 'Active' : 'Paused'}
                          </Pill>
                        </div>
                        <div className="tw-mt-0.5 tw-truncate tw-text-xs tw-text-muted">
                          {slide.eyebrow ? `${slide.eyebrow} · ` : ''}
                          {slide.ctaLabel || 'No CTA'} → <span className="tw-font-mono">{slide.ctaUrl}</span>
                        </div>
                      </div>
                    </div>

                    <div className="tw-flex tw-items-center tw-gap-1.5">
                      <button
                        type="button"
                        disabled={slideBusy || index === 0}
                        aria-label={`Move slide ${index + 1} up`}
                        title="Move up"
                        onClick={() => handleReorder(index, 'up')}
                        className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-card tw-text-ink hover:tw-border-brand disabled:tw-opacity-40"
                      >
                        <Icon name="arrowUp" size={15} />
                      </button>
                      <button
                        type="button"
                        disabled={slideBusy || index === slider.slides.length - 1}
                        aria-label={`Move slide ${index + 1} down`}
                        title="Move down"
                        onClick={() => handleReorder(index, 'down')}
                        className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-card tw-text-ink hover:tw-border-brand disabled:tw-opacity-40"
                      >
                        <Icon name="arrowDown" size={15} />
                      </button>
                      <button
                        type="button"
                        disabled={slideBusy}
                        aria-label={slide.active ? 'Pause slide' : 'Activate slide'}
                        title={slide.active ? 'Pause slide' : 'Activate slide'}
                        onClick={() => handleToggleSlide(slide.id)}
                        className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-card tw-text-ink hover:tw-border-brand disabled:tw-opacity-40"
                      >
                        <Icon name="check" size={15} />
                      </button>
                      <button
                        type="button"
                        disabled={slideBusy}
                        aria-label={`Edit slide ${index + 1}`}
                        title="Edit slide"
                        onClick={() => setSlideModal({ open: true, slide })}
                        className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border-0 tw-bg-[var(--c-brand)] tw-text-[var(--c-brand-contrast)] hover:tw-opacity-90 disabled:tw-opacity-40"
                      >
                        <Icon name="edit" size={15} />
                      </button>
                      <button
                        type="button"
                        disabled={slideBusy}
                        aria-label={`Delete slide ${index + 1}`}
                        title="Delete slide"
                        onClick={() => setDeleteSlideTarget(slide)}
                        className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid tw-border-[var(--c-danger-ink)] tw-bg-transparent tw-text-[var(--c-danger-ink)] hover:tw-bg-[var(--c-danger-bg)] disabled:tw-opacity-40"
                      >
                        <Icon name="trash" size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <Form onSubmit={handleSaveSlider} className="tw-flex tw-flex-col tw-gap-5">
          <Card title="Slider settings">
            <div className="tw-space-y-4">
              <Form.Group controlId="slider-name">
                <Form.Label className="tw-text-sm tw-font-medium">Slider name</Form.Label>
                <Form.Control
                  required
                  placeholder="e.g. Home Hero Slider"
                  value={slider.name}
                  onChange={(event) => updateField('name', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
                />
              </Form.Group>

              <Form.Group controlId="slider-key">
                <Form.Label className="tw-text-sm tw-font-medium">Slider key</Form.Label>
                <Form.Control
                  placeholder={normalizeSliderKey(slider.name || 'home-slider')}
                  value={slider.key}
                  onChange={(event) => updateField('key', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-font-mono tw-text-ink tw-border-field"
                />
              </Form.Group>

              <Form.Group controlId="slider-placement">
                <Form.Label className="tw-text-sm tw-font-medium">Placement</Form.Label>
                <Form.Select
                  value={slider.placement}
                  onChange={(event) => updateField('placement', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
                >
                  {SLIDER_PLACEMENTS.map((slot) => (
                    <option key={slot.code} value={slot.code}>{slot.label}</option>
                  ))}
                </Form.Select>
              </Form.Group>

              <Form.Group controlId="slider-status">
                <Form.Label className="tw-text-sm tw-font-medium">Status</Form.Label>
                <Form.Select
                  value={slider.status}
                  onChange={(event) => updateField('status', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
                >
                  {Object.entries(SLIDER_STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </Form.Select>
              </Form.Group>

              <Form.Group controlId="slider-desc">
                <Form.Label className="tw-text-sm tw-font-medium">Description</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={2}
                  value={slider.description}
                  onChange={(event) => updateField('description', event.target.value)}
                  className="tw-bg-page tw-text-ink tw-border-field"
                />
              </Form.Group>
            </div>
          </Card>

          <Card title="Carousel playback">
            <div className="tw-space-y-3">
              <Form.Check
                type="switch"
                id="slider-autoplay"
                label="Autoplay slides"
                checked={slider.autoplay}
                onChange={(event) => updateField('autoplay', event.target.checked)}
              />
              {slider.autoplay && (
                <Form.Group controlId="slider-speed">
                  <Form.Label className="tw-text-xs tw-uppercase tw-text-muted">Interval (milliseconds)</Form.Label>
                  <Form.Control
                    type="number"
                    min="1500"
                    step="500"
                    value={slider.autoplaySpeed}
                    onChange={(event) => updateField('autoplaySpeed', Number(event.target.value))}
                    className="tw-h-10 tw-bg-page tw-text-ink tw-border-field"
                  />
                </Form.Group>
              )}
              <Form.Check
                type="switch"
                id="slider-arrows"
                label="Show prev / next arrows"
                checked={slider.showArrows}
                onChange={(event) => updateField('showArrows', event.target.checked)}
              />
              <Form.Check
                type="switch"
                id="slider-dots"
                label="Show pagination dots"
                checked={slider.showDots}
                onChange={(event) => updateField('showDots', event.target.checked)}
              />
              <Form.Check
                type="switch"
                id="slider-loop"
                label="Infinite loop"
                checked={slider.infiniteLoop}
                onChange={(event) => updateField('infiniteLoop', event.target.checked)}
              />

              <Button type="submit" variant="primary" loading={saving} className="tw-mt-2 tw-w-full">
                {isEdit ? 'Save slider settings' : 'Create slider'}
              </Button>
            </div>
          </Card>
        </Form>
      </div>

      <SlideFormModal
        key={slideModal.open ? (slideModal.slide?.id ?? 'new') : 'closed'}
        show={slideModal.open}
        slide={slideModal.slide}
        busy={slideBusy}
        onSave={handleSaveSlide}
        onClose={() => setSlideModal({ open: false, slide: null })}
      />

      <ConfirmSliderModal
        show={Boolean(deleteSlideTarget)}
        title="Delete slide?"
        message={deleteSlideTarget ? `Remove "${deleteSlideTarget.title.replace(/\n/g, ' ')}" from this slider?` : ''}
        confirmLabel="Delete slide"
        danger
        busy={slideBusy}
        onConfirm={handleConfirmDeleteSlide}
        onCancel={() => setDeleteSlideTarget(null)}
      />
    </div>
  );
}
