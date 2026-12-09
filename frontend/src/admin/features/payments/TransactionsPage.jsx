import { useState } from 'react';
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
import { formatMoney } from '../../utils/formatMoney';
import {
  bulkDeleteTransactions,
  bulkUpdateTransactionStatus,
  deleteTransaction,
  listPaymentMethodsConfig,
  listTransactions,
  refundTransaction,
} from '../../services/api/payments';
import {
  escapePaymentCsvCell,
  TRANSACTION_STATUS_LABELS,
} from './paymentUtils';
import TransactionFilters from './components/TransactionFilters';
import TransactionsTable from './components/TransactionsTable';
import TransactionRefundModal from './components/TransactionRefundModal';
import ConfirmActionModal from './components/ConfirmActionModal';

const QUERY = {
  page: 1,
  pageSize: 10,
  search: '',
  status: '',
  method: '',
  dateFrom: '',
  dateTo: '',
  amountMin: '',
  amountMax: '',
  sort: 'createdAt',
  order: 'desc',
};

const FILTER_KEYS = ['status', 'method', 'dateFrom', 'dateTo', 'amountMin', 'amountMax'];
const NO_TRANSACTIONS = [];
const NO_METHODS = [];
const NO_PARAMS = {};
const EMPTY_META = { page: 1, pageSize: 10, total: 0, totalPages: 1 };
const EMPTY_SUMMARY = {
  count: 0,
  completedCount: 0,
  pendingCount: 0,
  failedCount: 0,
  grossVolume: 0,
  netVolume: 0,
  pendingVolume: 0,
  refundedVolume: 0,
};

function SummaryTile({ label, value, subtext, accent = '' }) {
  return (
    <Card className="tw-p-4">
      <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">{label}</div>
      <div className={`tw-mt-2 tw-text-2xl tw-font-semibold ${accent}`}>{value}</div>
      <div className="tw-mt-1 tw-text-xs tw-text-muted">{subtext}</div>
    </Card>
  );
}

export default function TransactionsPage() {
  const [query, setQuery] = useQueryState(QUERY);
  const [searchInput, setSearchInput] = useSearchInput(
    query.search,
    (search) => setQuery({ search }, { replace: true }),
  );
  const { data: result, error, loading, reload } = useResource(listTransactions, query);
  const { data: methodsResult } = useResource(listPaymentMethodsConfig, NO_PARAMS);

  const transactions = result?.data ?? NO_TRANSACTIONS;
  const meta = result?.meta ?? EMPTY_META;
  const summary = result?.summary ?? EMPTY_SUMMARY;
  const methods = methodsResult?.data ?? NO_METHODS;

  const [showFilters, setShowFilters] = useState(false);
  const [draftFilters, setDraftFilters] = useState({
    status: query.status,
    method: query.method,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    amountMin: query.amountMin,
    amountMax: query.amountMax,
  });
  const [selection, setSelection] = useState({ source: null, ids: [] });
  const [notice, setNotice] = useState(null);
  const [acting, setActing] = useState(false);
  const [refundTarget, setRefundTarget] = useState(null);
  const [confirmState, setConfirmState] = useState(null);

  const selected = selection.source === result ? selection.ids : NO_TRANSACTIONS;
  const setSelected = (next) => setSelection((current) => {
    const base = current.source === result ? current.ids : NO_TRANSACTIONS;
    return { source: result, ids: typeof next === 'function' ? next(base) : next };
  });

  const activeFilters = FILTER_KEYS.filter((key) => Boolean(query[key]));
  const hasAnyFilter = activeFilters.length > 0 || Boolean(query.search);

  const openFilters = () => {
    setDraftFilters({
      status: query.status,
      method: query.method,
      dateFrom: query.dateFrom,
      dateTo: query.dateTo,
      amountMin: query.amountMin,
      amountMax: query.amountMax,
    });
    setShowFilters((prev) => !prev);
  };

  const applyFilters = () => {
    setQuery(draftFilters);
    setShowFilters(false);
  };

  const resetFilters = () => {
    const empty = { status: '', method: '', dateFrom: '', dateTo: '', amountMin: '', amountMax: '' };
    setDraftFilters(empty);
    setSearchInput('');
    setQuery({ ...empty, search: '' });
  };

  const handleSort = (field) => {
    setQuery({
      sort: field,
      order: query.sort === field && query.order === 'desc' ? 'asc' : 'desc',
    });
  };

  const toggleSelectAll = (checked) => {
    setSelected(checked ? transactions.map((item) => item.id) : []);
  };

  const toggleSelectOne = (id) => {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  const exportCsv = () => {
    const rows = selected.length
      ? transactions.filter((item) => selected.includes(item.id))
      : transactions;
    const csv = [
      ['Transaction ID', 'Charge ID', 'Order', 'Customer', 'Email', 'Method', 'Amount', 'Fee', 'Refunded', 'Net', 'Status', 'Date'],
      ...rows.map((item) => [
        item.code || item.id,
        item.chargeId,
        item.orderNumber,
        item.customer.name,
        item.customer.email,
        item.paymentMethod.label,
        item.amount,
        item.fee,
        item.refundedAmount,
        item.netAmount,
        item.status,
        item.createdAt,
      ]),
    ]
      .map((row) => row.map(escapePaymentCsvCell).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'payment-transactions.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleRefundSubmit = async ({ amount, reason }) => {
    if (!refundTarget || acting) return;
    setActing(true);
    setNotice(null);
    try {
      const updated = await refundTransaction(refundTarget.id, { amount, reason });
      const label = updated.code || updated.id;
      setNotice({
        tone: 'success',
        text: `Refund of ${formatMoney(amount)} processed for ${label}.`,
      });
      setRefundTarget(null);
      reload();
    } catch (refundError) {
      setNotice({ tone: 'error', text: refundError.message || 'Unable to process refund.' });
    } finally {
      setActing(false);
    }
  };

  const requestDelete = (txn) => {
    const label = txn.code || txn.id;
    setConfirmState({
      title: `Delete ${label}?`,
      message: `This will permanently remove transaction ${label}${txn.orderNumber ? ` (${txn.orderNumber})` : ''} from the ledger.`,
      confirmLabel: 'Delete transaction',
      danger: true,
      action: async () => {
        const outcome = await deleteTransaction(txn.id);
        if (!outcome.deleted) throw new Error('Unable to delete transaction.');
        setNotice({ tone: 'success', text: `Transaction ${label} deleted.` });
      },
    });
  };

  const requestBulkAction = (action) => {
    if (!selected.length) return;
    const count = selected.length;
    const isDelete = action === 'delete';
    const label = isDelete ? 'Delete' : `Mark as ${TRANSACTION_STATUS_LABELS[action]}`;
    setConfirmState({
      title: `${label} (${count})?`,
      message: isDelete
        ? `Delete ${count} selected ${count === 1 ? 'transaction' : 'transactions'}? This cannot be undone.`
        : `Update status to "${TRANSACTION_STATUS_LABELS[action]}" for ${count} selected ${count === 1 ? 'transaction' : 'transactions'}?`,
      confirmLabel: label,
      danger: isDelete,
      action: async () => {
        if (isDelete) {
          const outcome = await bulkDeleteTransactions(selected);
          setNotice({ tone: 'success', text: `Deleted ${outcome.deleted.length} transaction(s).` });
        } else {
          const outcome = await bulkUpdateTransactionStatus(selected, action);
          setNotice({ tone: 'success', text: `Updated ${outcome.updated.length} transaction(s).` });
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

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb items={[
            { label: 'Dashboard', to: '/ecommerce' },
            { label: 'Payments' },
            { label: 'Transactions' },
          ]} />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Transactions</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Monitor captured payments, gateway fees, settlements, and customer refunds.
          </p>
        </div>
        <div className="tw-flex tw-flex-wrap tw-gap-2">
          <Button variant="brandOutline" onClick={exportCsv} disabled={!transactions.length}>
            <Icon name="download" size={16} /> Export CSV
          </Button>
          <Button variant="brandOutline" onClick={reload} loading={loading}>
            <Icon name="refresh" size={16} /> Reload
          </Button>
        </div>
      </header>

      <section aria-label="Transaction summary" className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2 lg:tw-grid-cols-4">
        <SummaryTile
          label="Captured volume"
          value={formatMoney(summary.grossVolume)}
          subtext={`${summary.completedCount} completed payment${summary.completedCount === 1 ? '' : 's'}`}
        />
        <SummaryTile
          label="Net settled"
          value={formatMoney(summary.netVolume)}
          subtext="After gateway fees & refunds"
          accent="tw-text-brand"
        />
        <SummaryTile
          label="Pending settlement"
          value={formatMoney(summary.pendingVolume)}
          subtext={`${summary.pendingCount} awaiting confirmation`}
        />
        <SummaryTile
          label="Refunded"
          value={formatMoney(summary.refundedVolume)}
          subtext={`${summary.failedCount} failed attempt${summary.failedCount === 1 ? '' : 's'}`}
        />
      </section>

      <Card>
        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-3">
          {selected.length > 0 && (
            <Dropdown>
              <Dropdown.Toggle variant="outline-secondary" className="tw-h-11 tw-text-sm">
                Bulk actions ({selected.length})
              </Dropdown.Toggle>
              <Dropdown.Menu>
                <Dropdown.Item onClick={() => requestBulkAction('completed')}>Mark completed</Dropdown.Item>
                <Dropdown.Item onClick={() => requestBulkAction('pending')}>Mark pending</Dropdown.Item>
                <Dropdown.Item onClick={() => requestBulkAction('failed')}>Mark failed</Dropdown.Item>
                <Dropdown.Divider />
                <Dropdown.Item className="text-danger" onClick={() => requestBulkAction('delete')}>Delete selected</Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown>
          )}

          <label className="tw-min-w-[220px] tw-flex-1">
            <span className="visually-hidden">Search transactions</span>
            <input
              className="form-control tw-h-11"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search transaction ID, charge ID, order, or customer..."
            />
          </label>

          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[180px]"
            aria-label="Filter status"
            value={query.status}
            onChange={(event) => setQuery({ status: event.target.value })}
          >
            <option value="">All statuses</option>
            {Object.entries(TRANSACTION_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>

          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[190px]"
            aria-label="Filter payment method"
            value={query.method}
            onChange={(event) => setQuery({ method: event.target.value })}
          >
            <option value="">All methods</option>
            {methods.map((method) => (
              <option key={method.code} value={method.code}>{method.name}</option>
            ))}
          </select>

          <Button variant="brandOutline" onClick={openFilters}>
            <Icon name="filter" size={16} /> Filters{activeFilters.length ? ` (${activeFilters.length})` : ''}
          </Button>
        </div>

        {showFilters && (
          <TransactionFilters
            filters={draftFilters}
            methods={methods}
            onChange={(key, value) => setDraftFilters((current) => ({ ...current, [key]: value }))}
            onApply={applyFilters}
            onReset={resetFilters}
          />
        )}

        {activeFilters.length > 0 && (
          <div className="tw-mt-3 tw-flex tw-flex-wrap tw-items-center tw-gap-2">
            {activeFilters.map((key) => (
              <button
                key={key}
                type="button"
                className="tw-rounded-full tw-border tw-border-solid tw-border-brand tw-bg-transparent tw-px-3 tw-py-1 tw-text-xs tw-text-brand"
                onClick={() => setQuery({ [key]: '' })}
              >
                {key}: {query[key]} ×
              </button>
            ))}
            <button
              type="button"
              className="tw-border-0 tw-bg-transparent tw-text-xs tw-text-muted tw-underline"
              onClick={resetFilters}
            >
              Clear all
            </button>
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
            <LoadError message="Unable to load payment transactions." onRetry={reload} />
          </div>
        ) : loading ? (
          <LoadingBlock label="Loading payment transactions" className="tw-mt-5 tw-h-48" />
        ) : !transactions.length ? (
          <div className="tw-py-14 tw-text-center">
            <Icon name="card" size={32} className="tw-mb-3 tw-text-muted" />
            <h2 className="tw-text-lg tw-font-semibold">No transactions found</h2>
            <p className="tw-mt-1 tw-text-sm tw-text-muted">
              {hasAnyFilter ? 'Try adjusting your search or filter criteria.' : 'Transactions will appear here once orders are paid.'}
            </p>
            {hasAnyFilter && (
              <button
                type="button"
                className="tw-mt-3 tw-border-0 tw-bg-transparent tw-text-sm tw-text-brand tw-underline"
                onClick={resetFilters}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <>
            <TransactionsTable
              transactions={transactions}
              selected={selected}
              sort={query.sort}
              order={query.order}
              onSelectAll={toggleSelectAll}
              onToggleSelect={toggleSelectOne}
              onSort={handleSort}
              onRefund={(txn) => setRefundTarget(txn)}
              onDelete={requestDelete}
            />
            <Pagination
              page={meta.page}
              pageSize={meta.pageSize}
              total={meta.total}
              totalPages={meta.totalPages}
              onPage={(page) => setQuery({ page })}
              onPageSize={(pageSize) => setQuery({ pageSize: Number(pageSize) })}
              noun="Transactions"
            />
          </>
        )}
      </Card>

      <TransactionRefundModal
        key={refundTarget?.id ?? 'closed'}
        transaction={refundTarget}
        busy={acting}
        onSubmit={handleRefundSubmit}
        onClose={() => setRefundTarget(null)}
      />

      <ConfirmActionModal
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
