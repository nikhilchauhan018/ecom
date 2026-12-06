import { useState } from 'react';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useResource } from '../../hooks/useResource';
import { clearStoreCache, getCacheStatus } from '../../services/api/platform';
import { formatBytes, formatDateTime } from './platformUtils';

const CACHE_TARGETS = [
  {
    scope: 'appearance',
    title: 'Storefront Appearance Cache',
    description: 'Re-sync theme colors, header/footer menus, and homepage sections across storefront tabs.',
    timestampKey: 'appearanceClearedAt',
  },
  {
    scope: 'catalog',
    title: 'Catalog & Listing Cache',
    description: 'Refresh cached product tables, category filters, and inventory counts.',
    timestampKey: 'catalogClearedAt',
  },
  {
    scope: 'search',
    title: 'Search & Session Filter Cache',
    description: 'Clear temporary browser session state and remembered search/filter queries.',
    timestampKey: 'searchClearedAt',
  },
];

export default function CacheManagementView() {
  const { data, error, reload } = useResource(getCacheStatus, null);
  const [busyScope, setBusyScope] = useState('');
  const [notice, setNotice] = useState(null);

  const handleClear = async (scope) => {
    if (busyScope) return;
    setBusyScope(scope);
    setNotice(null);
    try {
      const result = await clearStoreCache(scope);
      setNotice({ tone: 'success', text: result.message });
      reload();
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to clear cache.' });
    } finally {
      setBusyScope('');
    }
  };

  if (error) return <LoadError message="Unable to inspect store cache." onRetry={reload} />;
  if (!data) return <LoadingBlock label="Inspecting store cache" className="tw-h-56" />;

  const { cache, storage } = data;

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      {notice && (
        <div
          role={notice.tone === 'success' ? 'status' : 'alert'}
          className={`tw-rounded-lg tw-p-3 tw-text-sm ${
            notice.tone === 'success'
              ? 'tw-bg-[var(--c-success-bg)] tw-text-[var(--c-success-ink)]'
              : 'tw-bg-[var(--c-danger-bg)] tw-text-[var(--c-danger-ink)]'
          }`}
        >
          {notice.text}
        </div>
      )}

      <Card
        title="Cache Operations"
        headerRight={
          <Button
            type="button"
            variant="primary"
            loading={busyScope === 'all'}
            disabled={Boolean(busyScope)}
            onClick={() => handleClear('all')}
          >
            <Icon name="refresh" size={15} /> Clear all caches
          </Button>
        }
      >
        <div className="tw-divide-y tw-divide-[var(--c-hair)]">
          {CACHE_TARGETS.map((target) => (
            <div
              key={target.scope}
              className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-3 tw-py-4 first:tw-pt-0 last:tw-pb-0"
            >
              <div className="tw-min-w-0 tw-flex-1">
                <div className="tw-text-sm tw-font-semibold tw-text-ink">{target.title}</div>
                <p className="tw-m-0 tw-mt-0.5 tw-text-sm tw-text-muted">{target.description}</p>
                <div className="tw-mt-1 tw-text-xs tw-tabular-nums tw-text-muted">
                  Last cleared: {formatDateTime(cache[target.timestampKey])}
                </div>
              </div>

              <Button
                type="button"
                variant="brandOutline"
                loading={busyScope === target.scope}
                disabled={Boolean(busyScope)}
                onClick={() => handleClear(target.scope)}
              >
                Clear
              </Button>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Local Browser Storage Usage">
        <div className="tw-mb-4 tw-flex tw-flex-wrap tw-items-center tw-gap-x-5 tw-gap-y-1 tw-text-sm tw-text-muted">
          <span>
            Total stored:{' '}
            <strong className="tw-tabular-nums tw-text-ink">{formatBytes(storage.totalBytes)}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Store buckets:{' '}
            <strong className="tw-tabular-nums tw-text-ink">{storage.storeKeys}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Total keys:{' '}
            <strong className="tw-tabular-nums tw-text-ink">{storage.totalKeys}</strong>
          </span>
        </div>

        {storage.keys.length === 0 ? (
          <p className="tw-m-0 tw-py-6 tw-text-center tw-text-sm tw-text-muted">
            No browser storage keys recorded yet.
          </p>
        ) : (
          <div className="tw-overflow-x-auto">
            <table className="table tw-mb-0 tw-align-middle tw-text-sm">
              <thead>
                <tr>
                  <th className="tw-font-medium">Storage Key</th>
                  <th className="tw-font-medium">Scope</th>
                  <th className="tw-text-right tw-font-medium">Size</th>
                </tr>
              </thead>
              <tbody>
                {storage.keys.slice(0, 12).map((entry) => (
                  <tr key={entry.key}>
                    <td className="tw-font-mono tw-text-xs tw-text-ink">{entry.key}</td>
                    <td className="tw-text-muted">{entry.isStoreKey ? 'Store data' : 'Browser'}</td>
                    <td className="tw-whitespace-nowrap tw-text-right tw-tabular-nums tw-text-ink">
                      {formatBytes(entry.bytes)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
