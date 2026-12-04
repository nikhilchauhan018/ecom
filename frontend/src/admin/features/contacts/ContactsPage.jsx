import { useState } from 'react';
import { Link } from 'react-router-dom';
import Dropdown from 'react-bootstrap/Dropdown';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import Pagination from '../../components/ui/Pagination';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useQueryState } from '../../hooks/useQueryState';
import { useResource } from '../../hooks/useResource';
import { useSearchInput } from '../../hooks/useSearchInput';
import {
  bulkDeleteContacts,
  bulkUpdateContactStatus,
  deleteContact,
  listContacts,
  updateContact,
} from '../../services/api/contacts';
import {
  CONTACT_PRIORITY_LABELS,
  CONTACT_STATUS_LABELS,
  CONTACT_TOPIC_LABELS,
  contactTopicLabel,
  escapeContactCsvCell,
} from './contactUtils';
import ContactsTable from './components/ContactsTable';
import ConfirmContactModal from './components/ConfirmContactModal';

const QUERY = {
  page: 1,
  pageSize: 10,
  search: '',
  status: '',
  topic: '',
  priority: '',
  sort: 'createdAt',
  order: 'desc',
};
const NO_CONTACTS = [];
const EMPTY_META = { page: 1, pageSize: 10, total: 0, totalPages: 1 };
const EMPTY_SUMMARY = { total: 0, unread: 0, read: 0, replied: 0, resolved: 0, spam: 0, highPriorityOpen: 0 };

const STATUS_TABS = [
  { key: '', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'read', label: 'Read' },
  { key: 'replied', label: 'Replied' },
  { key: 'resolved', label: 'Resolved' },
  { key: 'spam', label: 'Spam' },
];

export default function ContactsPage() {
  const [query, setQuery] = useQueryState(QUERY);
  const [searchInput, setSearchInput] = useSearchInput(
    query.search,
    (search) => setQuery({ search }, { replace: true }),
  );
  const { data: result, error, loading, reload } = useResource(listContacts, query);

  const contacts = result?.data ?? NO_CONTACTS;
  const meta = result?.meta ?? EMPTY_META;
  const summary = result?.summary ?? EMPTY_SUMMARY;

  const [selection, setSelection] = useState({ source: null, ids: [] });
  const [busyId, setBusyId] = useState('');
  const [acting, setActing] = useState(false);
  const [notice, setNotice] = useState(null);
  const [confirmState, setConfirmState] = useState(null);

  const selected = selection.source === result ? selection.ids : NO_CONTACTS;
  const setSelected = (next) => setSelection((current) => {
    const base = current.source === result ? current.ids : NO_CONTACTS;
    return { source: result, ids: typeof next === 'function' ? next(base) : next };
  });

  const hasFilters = Boolean(query.search || query.status || query.topic || query.priority);

  const clearFilters = () => {
    setSearchInput('');
    setQuery({ search: '', status: '', topic: '', priority: '' });
  };

  const handleSort = (field) => {
    setQuery({
      sort: field,
      order: query.sort === field && query.order === 'desc' ? 'asc' : 'desc',
    });
  };

  const toggleSelectAll = (checked) => {
    setSelected(checked ? contacts.map((item) => item.id) : []);
  };

  const toggleSelectOne = (id) => {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  const exportCsv = () => {
    const rows = selected.length ? contacts.filter((item) => selected.includes(item.id)) : contacts;
    const csv = [
      ['ID', 'Customer', 'Email', 'Phone', 'Order', 'Topic', 'Priority', 'Status', 'Subject', 'Received'],
      ...rows.map((item) => [
        item.id,
        item.name,
        item.email,
        item.phone,
        item.orderNumber,
        contactTopicLabel(item.topic),
        item.priority,
        item.status,
        item.subject,
        item.createdAt,
      ]),
    ]
      .map((row) => row.map(escapeContactCsvCell).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'contact-messages.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleQuickToggleRead = async (item) => {
    setBusyId(item.id);
    setNotice(null);
    const nextStatus = item.status === 'unread' ? 'read' : 'unread';
    try {
      await updateContact(item.id, { status: nextStatus });
      setNotice({
        tone: 'success',
        text: `Message ${item.id} marked as ${CONTACT_STATUS_LABELS[nextStatus]}.`,
      });
      reload();
    } catch (toggleError) {
      setNotice({ tone: 'error', text: toggleError.message || 'Unable to update message.' });
    } finally {
      setBusyId('');
    }
  };

  const requestDelete = (item) => {
    setConfirmState({
      title: `Delete ${item.id}?`,
      message: `Permanently delete message from ${item.name} ("${item.subject}")?`,
      confirmLabel: 'Delete message',
      danger: true,
      action: async () => {
        const outcome = await deleteContact(item.id);
        if (!outcome.deleted) throw new Error('Unable to delete message.');
        setNotice({ tone: 'success', text: `Message ${item.id} deleted.` });
      },
    });
  };

  const requestBulkAction = (action) => {
    if (!selected.length) return;
    const count = selected.length;
    const isDelete = action === 'delete';
    const label = isDelete ? 'Delete' : `Mark as ${CONTACT_STATUS_LABELS[action]}`;
    setConfirmState({
      title: `${label} (${count})?`,
      message: isDelete
        ? `Permanently delete ${count} selected message(s)?`
        : `Update ${count} selected message(s) to "${CONTACT_STATUS_LABELS[action]}"?`,
      confirmLabel: label,
      danger: isDelete,
      action: async () => {
        if (isDelete) {
          const outcome = await bulkDeleteContacts(selected);
          setNotice({ tone: 'success', text: `Deleted ${outcome.deleted.length} message(s).` });
        } else {
          const outcome = await bulkUpdateContactStatus(selected, action);
          setNotice({ tone: 'success', text: `Updated ${outcome.updated.length} message(s).` });
        }
      },
    });
  };

  const runConfirmAction = async () => {
    if (!confirmState || acting) return;
    setActing(true);
    setNotice(null);
    try {
      await confirmState.action();
      setConfirmState(null);
      reload();
    } catch (actionError) {
      setNotice({ tone: 'error', text: actionError.message || 'Action failed.' });
      setConfirmState(null);
    } finally {
      setActing(false);
    }
  };

  const tabCount = (key) => {
    if (!key) return summary.total;
    return summary[key] ?? 0;
  };

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb items={[
            { label: 'Dashboard', to: '/ecommerce' },
            { label: 'Contact' },
            { label: 'Messages' },
          ]} />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Customer Messages</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Manage storefront inquiries, order support tickets, return requests, and bulk queries.
          </p>
        </div>
        <div className="tw-flex tw-flex-wrap tw-gap-2">
          <Link
            to="/ecommerce/contacts/settings"
            className="tw-inline-flex tw-min-h-11 tw-items-center tw-gap-2 tw-rounded-lg tw-border tw-border-solid tw-border-brand tw-bg-card tw-px-4 tw-text-sm tw-font-medium tw-text-brand hover:tw-bg-brand hover:tw-text-white"
          >
            <Icon name="cog" size={16} /> Contact settings
          </Link>
          <Button variant="brandOutline" onClick={exportCsv} disabled={!contacts.length}>
            <Icon name="download" size={16} /> Export CSV
          </Button>
          <Button variant="brandOutline" onClick={reload} loading={loading}>
            <Icon name="refresh" size={16} /> Reload
          </Button>
        </div>
      </header>

      <section aria-label="Contact summary" className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2 lg:tw-grid-cols-4">
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">Unread messages</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-text-brand">{summary.unread}</div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">Awaiting first review</div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">High priority open</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-text-[var(--c-danger-ink)]">{summary.highPriorityOpen}</div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">Urgent order or payment issues</div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">Replied</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold">{summary.replied}</div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">Waiting on customer follow-up</div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">Resolved</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold">{summary.resolved}</div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">{summary.spam} marked as spam</div>
        </Card>
      </section>

      <Card>
        <div role="tablist" aria-label="Filter messages by status" className="tw-mb-4 tw-flex tw-flex-wrap tw-gap-2 tw-border-0 tw-border-b tw-border-solid tw-border-hair tw-pb-3">
          {STATUS_TABS.map((tab) => {
            const active = query.status === tab.key;
            return (
              <button
                key={tab.key || 'all'}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setQuery({ status: tab.key })}
                className={`tw-inline-flex tw-items-center tw-gap-1.5 tw-rounded-lg tw-border tw-border-solid tw-px-3 tw-py-1.5 tw-text-xs tw-font-medium ${
                  active
                    ? 'tw-border-brand tw-bg-brand tw-text-white'
                    : 'tw-border-line tw-bg-page tw-text-ink hover:tw-border-brand'
                }`}
              >
                <span>{tab.label}</span>
                <span className={`tw-rounded-full tw-px-1.5 tw-text-[11px] ${active ? 'tw-bg-white/20' : 'tw-bg-card tw-text-muted'}`}>
                  {tabCount(tab.key)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-3">
          {selected.length > 0 && (
            <Dropdown>
              <Dropdown.Toggle variant="outline-secondary" className="tw-h-11 tw-text-sm">
                Bulk actions ({selected.length})
              </Dropdown.Toggle>
              <Dropdown.Menu>
                <Dropdown.Item onClick={() => requestBulkAction('read')}>Mark as read</Dropdown.Item>
                <Dropdown.Item onClick={() => requestBulkAction('unread')}>Mark as unread</Dropdown.Item>
                <Dropdown.Item onClick={() => requestBulkAction('resolved')}>Mark as resolved</Dropdown.Item>
                <Dropdown.Item onClick={() => requestBulkAction('spam')}>Mark as spam</Dropdown.Item>
                <Dropdown.Divider />
                <Dropdown.Item className="text-danger" onClick={() => requestBulkAction('delete')}>Delete selected</Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown>
          )}

          <label className="tw-min-w-[220px] tw-flex-1">
            <span className="visually-hidden">Search customer messages</span>
            <input
              className="form-control tw-h-11"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search customer, email, order ID, subject, or message..."
            />
          </label>

          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[190px]"
            aria-label="Filter topic"
            value={query.topic}
            onChange={(event) => setQuery({ topic: event.target.value })}
          >
            <option value="">All topics</option>
            {Object.entries(CONTACT_TOPIC_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>

          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[160px]"
            aria-label="Filter priority"
            value={query.priority}
            onChange={(event) => setQuery({ priority: event.target.value })}
          >
            <option value="">All priorities</option>
            {Object.entries(CONTACT_PRIORITY_LABELS).map(([value, label]) => (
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
            <LoadError message="Unable to load contact messages." onRetry={reload} />
          </div>
        ) : loading ? (
          <LoadingBlock label="Loading customer messages" className="tw-mt-5 tw-h-48" />
        ) : !contacts.length ? (
          <div className="tw-py-14 tw-text-center">
            <Icon name="mail" size={32} className="tw-mb-3 tw-text-muted" />
            <h2 className="tw-text-lg tw-font-semibold">No messages found</h2>
            <p className="tw-mt-1 tw-text-sm tw-text-muted">
              {hasFilters ? 'Try clearing your search or status filters.' : 'Customer inquiries from your Contact Us page will appear here.'}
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
          <>
            <ContactsTable
              contacts={contacts}
              selected={selected}
              sort={query.sort}
              order={query.order}
              busyId={busyId}
              onSelectAll={toggleSelectAll}
              onToggleSelect={toggleSelectOne}
              onSort={handleSort}
              onQuickToggleRead={handleQuickToggleRead}
              onDelete={requestDelete}
            />
            <Pagination
              page={meta.page}
              pageSize={meta.pageSize}
              total={meta.total}
              totalPages={meta.totalPages}
              onPage={(page) => setQuery({ page })}
              onPageSize={(pageSize) => setQuery({ pageSize: Number(pageSize) })}
              noun="Messages"
            />
          </>
        )}
      </Card>

      <ConfirmContactModal
        show={Boolean(confirmState)}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        busy={acting}
        onConfirm={runConfirmAction}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
