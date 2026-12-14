import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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
  deleteSlider,
  listSliders,
  resolveSliderImageUrl,
  toggleSliderStatus,
} from '../../services/api/sliders';
import { safeAssetSrc } from '../appearance/appearanceUtils';
import {
  formatSliderDate,
  getSliderPlacementMeta,
  SLIDER_PLACEMENTS,
  SLIDER_STATUS_LABELS,
  sliderStatusLabel,
  sliderStatusTone,
} from './sliderUtils';
import ConfirmSliderModal from './components/ConfirmSliderModal';

const settings = getStoreSettings();
const QUERY = { search: '', status: '', placement: '' };
const NO_SLIDERS = [];
const EMPTY_SUMMARY = { totalSliders: 0, publishedSliders: 0, totalSlides: 0, activeSlides: 0 };

export default function SlidersPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useQueryState(QUERY);
  const [searchInput, setSearchInput] = useSearchInput(
    query.search,
    (search) => setQuery({ search }, { replace: true }),
  );
  const { data: result, error, loading, reload } = useResource(listSliders, query);

  const sliders = result?.data ?? NO_SLIDERS;
  const summary = result?.summary ?? EMPTY_SUMMARY;

  const [busyId, setBusyId] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [notice, setNotice] = useState(null);

  const hasFilters = Boolean(query.search || query.status || query.placement);

  const clearFilters = () => {
    setSearchInput('');
    setQuery(QUERY);
  };

  const handleToggle = async (slider) => {
    setBusyId(slider.id);
    setNotice(null);
    try {
      const updated = await toggleSliderStatus(slider.id);
      setNotice({
        tone: 'success',
        text: `"${updated.name}" is now ${sliderStatusLabel(updated.status)}.`,
      });
      reload();
    } catch (toggleError) {
      setNotice({ tone: 'error', text: toggleError.message || 'Unable to update slider status.' });
    } finally {
      setBusyId('');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setNotice(null);
    try {
      await deleteSlider(deleteTarget.id);
      setNotice({ tone: 'success', text: `Slider "${deleteTarget.name}" deleted.` });
      setDeleteTarget(null);
      reload();
    } catch (deleteError) {
      setNotice({ tone: 'error', text: deleteError.message || 'Unable to delete slider.' });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb items={[
            { label: 'Dashboard', to: '/ecommerce' },
            { label: 'Sliders' },
          ]} />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Hero & Promo Sliders</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Run multiple rotating slides in your Storefront Home Hero carousel and promotional sliders.
          </p>
        </div>
        <Button variant="primary" onClick={() => navigate('/ecommerce/sliders/create')}>
          <Icon name="plus" size={16} /> Create Slider
        </Button>
      </header>

      <section aria-label="Sliders overview" className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-3">
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">Published sliders</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-text-brand">{summary.publishedSliders}</div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">{summary.totalSliders} total sliders configured</div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">Active slides</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold">{summary.activeSlides}</div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">{summary.totalSlides} total slides across all carousels</div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">Primary hero slot</div>
          <div className="tw-mt-2 tw-text-lg tw-font-semibold">Home Hero Carousel</div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">Desktop 1440×640 · Mobile 780×800</div>
        </Card>
      </section>

      <Card>
        <div className="tw-flex tw-flex-wrap tw-gap-3">
          <label className="tw-min-w-[220px] tw-flex-1">
            <span className="visually-hidden">Search sliders</span>
            <input
              className="form-control tw-h-11"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search slider name or key..."
            />
          </label>
          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[210px]"
            aria-label="Filter slider placement"
            value={query.placement}
            onChange={(event) => setQuery({ placement: event.target.value })}
          >
            <option value="">All placements</option>
            {SLIDER_PLACEMENTS.map((slot) => (
              <option key={slot.code} value={slot.code}>{slot.label}</option>
            ))}
          </select>
          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[160px]"
            aria-label="Filter slider status"
            value={query.status}
            onChange={(event) => setQuery({ status: event.target.value })}
          >
            <option value="">All statuses</option>
            {Object.entries(SLIDER_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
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
            <LoadError message="Unable to load sliders." onRetry={reload} />
          </div>
        ) : loading ? (
          <LoadingBlock label="Loading sliders" className="tw-mt-5 tw-h-44" />
        ) : !sliders.length ? (
          <div className="tw-py-14 tw-text-center">
            <Icon name="image" size={32} className="tw-mb-3 tw-text-muted" />
            <h2 className="tw-text-lg tw-font-semibold">No sliders found</h2>
            <p className="tw-mt-1 tw-text-sm tw-text-muted">
              {hasFilters ? 'Try clearing your filters.' : 'Create your first multi-slide hero carousel.'}
            </p>
            {hasFilters && (
              <button
                type="button"
                className="tw-mt-3 tw-border-0 tw-bg-transparent tw-text-sm tw-text-brand tw-underline"
                onClick={clearFilters}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="tw-mt-5 tw-overflow-x-auto">
            <table className="admin-table tw-w-full tw-min-w-[680px]">
              <caption className="visually-hidden">Storefront sliders</caption>
              <thead>
                <tr>
                  {['Slider', 'Placement', 'Slides', 'Autoplay', 'Status', 'Updated', 'Operations'].map((heading) => (
                    <th key={heading} scope="col" className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sliders.map((slider) => {
                  const slot = getSliderPlacementMeta(slider.placement);
                  const activeCount = slider.slides.filter((s) => s.active).length;
                  const isBusy = busyId === slider.id;
                  return (
                    <tr key={slider.id}>
                      <td>
                        <Link to={`/ecommerce/sliders/${slider.id}/edit`} className="link-brand tw-font-medium">
                          {slider.name}
                        </Link>
                        <div className="tw-text-xs tw-text-muted">
                          <span className="tw-font-mono">{slider.key}</span>
                        </div>
                      </td>
                      <td>
                        <div className="tw-text-sm">{slot.label}</div>
                        <div className="tw-text-xs tw-text-muted">{slot.desktopSize}</div>
                      </td>
                      <td>
                        <div className="tw-flex tw-items-center tw-gap-2">
                          <div className="tw-flex -tw-space-x-1.5">
                            {slider.slides.slice(0, 4).map((slide) => {
                              const thumbSrc = safeAssetSrc(resolveSliderImageUrl(slide.imageUrl));
                              return (
                                <span
                                  key={slide.id}
                                  className="tw-inline-block tw-h-6 tw-w-8 tw-overflow-hidden tw-rounded tw-border tw-border-solid tw-border-card"
                                  style={{ backgroundColor: slide.backdropColor }}
                                >
                                  {thumbSrc && (
                                    <img src={thumbSrc} alt="" className="tw-h-full tw-w-full tw-object-cover" />
                                  )}
                                </span>
                              );
                            })}
                          </div>
                          <span className="tw-text-xs tw-text-muted">
                            {activeCount}/{slider.slides.length} active
                          </span>
                        </div>
                      </td>
                      <td className="tw-text-xs tw-text-muted">
                        {slider.autoplay ? `${(slider.autoplaySpeed / 1000).toFixed(1)}s` : 'Manual'}
                      </td>
                      <td>
                        <Pill tone={sliderStatusTone(slider.status)}>{sliderStatusLabel(slider.status)}</Pill>
                      </td>
                      <td className="tw-whitespace-nowrap tw-text-xs tw-text-muted">
                        {formatSliderDate(slider.updatedAt, settings.locale)}
                      </td>
                      <td>
                        <div className="tw-flex tw-items-center tw-gap-2">
                          <Link
                            to={`/ecommerce/sliders/${slider.id}/edit`}
                            aria-label={`Manage slides for ${slider.name}`}
                            title="Manage slides"
                            className="tw-inline-flex tw-h-9 tw-items-center tw-gap-1.5 tw-rounded-md tw-bg-[var(--c-brand)] tw-px-3 tw-text-xs tw-font-medium tw-text-[var(--c-brand-contrast)] hover:tw-opacity-90"
                          >
                            <Icon name="edit" size={14} /> Manage slides
                          </Link>
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={slider.status === 'published' ? `Move ${slider.name} to draft` : `Publish ${slider.name}`}
                            title={slider.status === 'published' ? 'Move to draft' : 'Publish'}
                            onClick={() => handleToggle(slider)}
                            className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-transparent tw-text-ink hover:tw-bg-page disabled:tw-opacity-50"
                          >
                            <Icon name="check" size={16} />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Delete ${slider.name}`}
                            title={`Delete ${slider.name}`}
                            onClick={() => setDeleteTarget(slider)}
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

      <ConfirmSliderModal
        show={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete "${deleteTarget.name}"?` : 'Delete slider?'}
        message={deleteTarget ? `Delete "${deleteTarget.name}" and all ${deleteTarget.slides.length} of its slides?` : ''}
        confirmLabel="Delete slider"
        danger
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
