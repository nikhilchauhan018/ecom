import { Link } from 'react-router-dom';
import Icon from '../../../components/ui/Icon';
import Pill from '../../../components/ui/Pill';
import SortButton from '../../../components/ui/SortButton';
import { getStoreSettings } from '../../../config/settings';
import { resolveAdImageUrl } from '../../../services/api/ads';
import {
  adStatusLabel,
  adStatusTone,
  formatAdDate,
  formatCtr,
  getPlacementMeta,
} from '../adUtils';

const settings = getStoreSettings();

const HEADINGS = [
  ['name', 'Ad campaign'],
  ['placement', 'Placement'],
  ['priority', 'Order'],
  ['impressions', 'Impressions'],
  ['clicks', 'Clicks / CTR'],
  ['status', 'Status'],
];

export default function AdsTable({
  ads,
  selected,
  sort,
  order,
  busyId,
  onSelectAll,
  onToggleSelect,
  onSort,
  onToggleStatus,
  onDuplicate,
  onDelete,
}) {
  const allSelected = ads.length > 0 && selected.length === ads.length;

  return (
    <div className="tw-mt-5 tw-overflow-x-auto">
      <table className="admin-table tw-w-full tw-min-w-[720px]">
        <caption className="visually-hidden">Storefront advertisements</caption>
        <thead>
          <tr>
            <th scope="col" className="tw-w-10">
              <input
                type="checkbox"
                aria-label="Select all ads"
                checked={allSelected}
                onChange={(event) => onSelectAll(event.target.checked)}
              />
            </th>
            {HEADINGS.map(([field, label]) => (
              <th key={field} scope="col">
                <SortButton field={field} label={label} sort={sort} order={order} onSort={onSort} />
              </th>
            ))}
            <th scope="col" className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Schedule</th>
            <th scope="col" className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Operations</th>
          </tr>
        </thead>
        <tbody>
          {ads.map((ad) => {
            const slot = getPlacementMeta(ad.placement);
            const isBusy = busyId === ad.id;
            return (
              <tr key={ad.id}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Select ad ${ad.name}`}
                    checked={selected.includes(ad.id)}
                    onChange={() => onToggleSelect(ad.id)}
                  />
                </td>
                <td>
                  <div className="tw-flex tw-items-center tw-gap-3">
                    <div
                      className="tw-flex tw-h-11 tw-w-16 tw-shrink-0 tw-items-center tw-justify-center tw-overflow-hidden tw-rounded-md tw-border tw-border-solid tw-border-hair"
                      style={{ backgroundColor: ad.backdropColor || slot.defaultColor }}
                    >
                      {ad.imageUrl ? (
                        <img src={resolveAdImageUrl(ad.imageUrl)} alt={ad.imageAlt || ad.name} className="tw-h-full tw-w-full tw-object-cover" />
                      ) : (
                        <Icon name="megaphone" size={16} className="tw-text-[#17181a]/70" />
                      )}
                    </div>
                    <div className="tw-min-w-0">
                      <Link to={`/ecommerce/ads/${ad.id}/edit`} className="link-brand tw-font-medium">
                        {ad.name}
                      </Link>
                      <div className="tw-truncate tw-text-xs tw-text-muted">
                        <span className="tw-font-mono">{ad.key}</span>
                        {ad.ctaUrl ? ` · ${ad.ctaUrl}` : ''}
                      </div>
                    </div>
                  </div>
                </td>
                <td>
                  <div className="tw-font-medium">{slot.shortLabel}</div>
                  <div className="tw-text-xs tw-text-muted">{slot.desktopSize}</div>
                </td>
                <td>
                  <span className="tw-rounded tw-bg-page tw-px-2 tw-py-0.5 tw-text-xs tw-font-medium">
                    #{ad.priority}
                  </span>
                </td>
                <td>{ad.impressions.toLocaleString(settings.locale)}</td>
                <td>
                  <div className="tw-font-medium">{ad.clicks.toLocaleString(settings.locale)}</div>
                  <div className="tw-text-xs tw-text-muted">{formatCtr(ad.clicks, ad.impressions)} CTR</div>
                </td>
                <td>
                  <Pill tone={adStatusTone(ad.status)}>{adStatusLabel(ad.status)}</Pill>
                </td>
                <td className="tw-whitespace-nowrap tw-text-xs tw-text-muted">
                  <div>{ad.startsAt ? formatAdDate(ad.startsAt, settings.locale) : 'Immediate'}</div>
                  <div>→ {formatAdDate(ad.endsAt, settings.locale)}</div>
                </td>
                <td>
                  <div className="tw-flex tw-items-center tw-gap-2">
                    <Link
                      to={`/ecommerce/ads/${ad.id}/edit`}
                      aria-label={`Edit ad ${ad.name}`}
                      title={`Edit ${ad.name}`}
                      className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-bg-[var(--c-brand)] tw-text-[var(--c-brand-contrast)] hover:tw-opacity-90"
                    >
                      <Icon name="edit" size={16} />
                    </Link>
                    <button
                      type="button"
                      disabled={isBusy}
                      aria-label={ad.status === 'published' ? `Move ${ad.name} to draft` : `Publish ${ad.name}`}
                      title={ad.status === 'published' ? 'Unpublish (Draft)' : 'Publish'}
                      onClick={() => onToggleStatus(ad)}
                      className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-transparent tw-text-ink hover:tw-bg-page disabled:tw-opacity-50"
                    >
                      <Icon name="check" size={16} />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      aria-label={`Duplicate ad ${ad.name}`}
                      title={`Duplicate ${ad.name}`}
                      onClick={() => onDuplicate(ad)}
                      className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-transparent tw-text-ink hover:tw-bg-page disabled:tw-opacity-50"
                    >
                      <Icon name="plus" size={16} />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      aria-label={`Delete ad ${ad.name}`}
                      title={`Delete ${ad.name}`}
                      onClick={() => onDelete(ad)}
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
  );
}
