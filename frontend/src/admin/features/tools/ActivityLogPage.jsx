import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Form from 'react-bootstrap/Form';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useResource } from '../../hooks/useResource';
import { clearActivityLogs, listActivityLogs } from '../../services/api/tools';
import { buildCsv, downloadTextFile } from './toolsUtils';

const SECTIONS = ['', 'Platform', 'Products', 'Orders', 'Pages', 'Appearance', 'Tools'];
const PAGE_SIZE = 15;

function formatLogTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ActivityLogPage({
  parentBreadcrumb = { label: 'Tools', to: '/ecommerce/tools/import-export' },
  backLink = null,
} = {}) {
  const [search, setSearch] = useState('');
  const [section, setSection] = useState('');
  const [page, setPage] = useState(1);
  const [confirmClear, setConfirmClear] = useState(false);

  const params = useMemo(() => ({ search, section }), [search, section]);
  const { data, error, reload } = useResource(listActivityLogs, params);

  const rows = data || [];
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleExport = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    const csv = buildCsv(
      [
        { label: 'Time', get: (r) => formatLogTime(r.createdAt) },
        { label: 'Section', key: 'section' },
        { label: 'Action', key: 'action' },
        { label: 'Details', key: 'details' },
        { label: 'By', key: 'actor' },
      ],
      rows,
    );
    downloadTextFile(`activity-log-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
  };

  const handleClear = async () => {
    await clearActivityLogs();
    setConfirmClear(false);
    setPage(1);
    reload();
  };

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb
            items={[
              { label: 'Dashboard', to: '/ecommerce' },
              parentBreadcrumb,
              { label: 'Activity Log' },
            ]}
          />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Activity Log</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Track recent changes made by your team across products, orders, pages, and platform tools.
          </p>
        </div>

        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
          {backLink && (
            <Link to={backLink.to}>
              <Button type="button" variant="brandOutline">
                <Icon name="arrowLeft" size={15} /> {backLink.label}
              </Button>
            </Link>
          )}
          <Button type="button" variant="brandOutline" disabled={rows.length === 0} onClick={handleExport}>
            <Icon name="download" size={15} /> Export CSV
          </Button>

          {confirmClear ? (
            <>
              <Button type="button" variant="danger" onClick={handleClear}>
                Confirm clear
              </Button>
              <Button type="button" variant="ghost" onClick={() => setConfirmClear(false)}>
                Cancel
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="ghost"
              disabled={rows.length === 0}
              onClick={() => setConfirmClear(true)}
            >
              Clear log
            </Button>
          )}
        </div>
      </header>

      <Card>
        <div className="tw-mb-4 tw-flex tw-flex-wrap tw-items-center tw-gap-3">
          <Form.Control
            type="search"
            placeholder="Search actions, details, or staff..."
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            className="tw-h-11 tw-min-w-[220px] tw-flex-1 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
          />

          <Form.Select
            aria-label="Filter by section"
            value={section}
            onChange={(event) => {
              setSection(event.target.value);
              setPage(1);
            }}
            className="tw-h-11 tw-w-48 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
          >
            {SECTIONS.map((sec) => (
              <option key={sec || 'all'} value={sec}>
                {sec || 'All sections'}
              </option>
            ))}
          </Form.Select>
        </div>

        {error && <LoadError message="Unable to load activity log." onRetry={reload} />}
        {!error && !data && <LoadingBlock label="Loading activity log" className="tw-h-48" />}

        {!error && data && visibleRows.length === 0 && (
          <div className="tw-py-10 tw-text-center tw-text-sm tw-text-muted">
            No activity recorded yet.
          </div>
        )}

        {!error && data && visibleRows.length > 0 && (
          <>
            <div className="tw-overflow-x-auto">
              <table className="table tw-mb-0 tw-align-middle tw-text-sm">
                <thead>
                  <tr>
                    <th className="tw-font-medium">Time</th>
                    <th className="tw-font-medium">Section</th>
                    <th className="tw-font-medium">Action</th>
                    <th className="tw-font-medium">Details</th>
                    <th className="tw-font-medium">By</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((entry) => (
                    <tr key={entry.id}>
                      <td className="tw-whitespace-nowrap tw-text-muted">
                        {formatLogTime(entry.createdAt)}
                      </td>
                      <td className="tw-whitespace-nowrap tw-font-medium tw-text-ink">
                        {entry.section}
                      </td>
                      <td className="tw-font-medium tw-text-ink">{entry.action}</td>
                      <td className="tw-text-muted">{entry.details || '—'}</td>
                      <td className="tw-whitespace-nowrap tw-text-ink">{entry.actor}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="tw-mt-4 tw-flex tw-items-center tw-justify-between tw-border-0 tw-border-t tw-border-solid tw-border-hair tw-pt-3 tw-text-sm">
                <span className="tw-text-muted">
                  Page {safePage} of {totalPages} ({rows.length} entries)
                </span>
                <div className="tw-flex tw-items-center tw-gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
