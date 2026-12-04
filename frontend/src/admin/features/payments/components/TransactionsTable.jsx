import { Link } from 'react-router-dom';
import Icon from '../../../components/ui/Icon';
import Pill from '../../../components/ui/Pill';
import SortButton from '../../../components/ui/SortButton';
import { formatMoney } from '../../../utils/formatMoney';
import { getStoreSettings } from '../../../config/settings';
import {
  canRefundTransaction,
  paymentDateLabel,
  transactionStatusLabel,
  transactionStatusTone,
} from '../paymentUtils';

const settings = getStoreSettings();

const HEADINGS = [
  ['id', 'Transaction'],
  ['customer', 'Customer'],
  ['method', 'Method'],
  ['amount', 'Amount'],
  ['netAmount', 'Net'],
  ['status', 'Status'],
  ['createdAt', 'Date'],
];

export default function TransactionsTable({
  transactions,
  selected,
  sort,
  order,
  onSelectAll,
  onToggleSelect,
  onSort,
  onRefund,
  onDelete,
}) {
  const allSelected = transactions.length > 0 && selected.length === transactions.length;

  return (
    <div className="tw-overflow-x-auto">
      <table className="admin-table tw-mt-5 tw-w-full tw-min-w-[960px]">
        <caption className="visually-hidden">Payment transactions</caption>
        <thead>
          <tr>
            <th scope="col" className="tw-w-10">
              <input
                type="checkbox"
                aria-label="Select all transactions"
                checked={allSelected}
                onChange={(event) => onSelectAll(event.target.checked)}
              />
            </th>
            {HEADINGS.map(([field, label]) => (
              <th key={field} scope="col">
                <SortButton field={field} label={label} sort={sort} order={order} onSort={onSort} />
              </th>
            ))}
            <th scope="col" className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Operations</th>
          </tr>
        </thead>
        <tbody>
          {transactions.map((txn) => {
            const refundable = canRefundTransaction(txn);
            return (
              <tr key={txn.id}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Select transaction ${txn.id}`}
                    checked={selected.includes(txn.id)}
                    onChange={() => onToggleSelect(txn.id)}
                  />
                </td>
                <td>
                  <Link to={`/ecommerce/payments/transactions/${txn.id}`} className="link-brand tw-font-medium">
                    {txn.id}
                  </Link>
                  <div className="tw-text-xs tw-text-muted">
                    <Link to={`/ecommerce/orders/${txn.orderId}`} className="hover:tw-underline">
                      {txn.orderNumber}
                    </Link>
                    {' · '}
                    <span className="tw-font-mono">{txn.chargeId}</span>
                  </div>
                </td>
                <td>
                  <div className="tw-font-medium">{txn.customer.name}</div>
                  <div className="tw-text-xs tw-text-muted">{txn.customer.email}</div>
                </td>
                <td>
                  <div>{txn.paymentMethod.label}</div>
                  <div className="tw-text-xs tw-text-muted">{txn.currency}</div>
                </td>
                <td>
                  <div className="tw-font-medium">{formatMoney(txn.amount)}</div>
                  {txn.refundedAmount > 0 && (
                    <div className="tw-text-xs tw-text-[var(--c-danger-ink)]">
                      Refunded {formatMoney(txn.refundedAmount)}
                    </div>
                  )}
                </td>
                <td>
                  <div>{formatMoney(txn.netAmount)}</div>
                  <div className="tw-text-xs tw-text-muted">Fee {formatMoney(txn.fee)}</div>
                </td>
                <td>
                  <Pill tone={transactionStatusTone(txn.status)}>
                    {transactionStatusLabel(txn.status)}
                  </Pill>
                </td>
                <td className="tw-whitespace-nowrap tw-text-muted">
                  {paymentDateLabel(txn.createdAt, settings.locale)}
                </td>
                <td>
                  <div className="tw-flex tw-items-center tw-gap-2">
                    <Link
                      to={`/ecommerce/payments/transactions/${txn.id}`}
                      aria-label={`View transaction ${txn.id}`}
                      title={`View ${txn.id}`}
                      className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-bg-[var(--c-brand)] tw-text-[var(--c-brand-contrast)] hover:tw-opacity-90"
                    >
                      <Icon name="eye" size={16} />
                    </Link>
                    <button
                      type="button"
                      disabled={!refundable}
                      aria-label={`Refund transaction ${txn.id}`}
                      title={refundable ? `Refund ${txn.id}` : 'Not refundable'}
                      onClick={() => onRefund(txn)}
                      className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-transparent tw-text-ink hover:tw-bg-page disabled:tw-cursor-not-allowed disabled:tw-opacity-40"
                    >
                      <Icon name="refresh" size={16} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete transaction ${txn.id}`}
                      title={`Delete ${txn.id}`}
                      onClick={() => onDelete(txn)}
                      className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid tw-border-[var(--c-danger-ink)] tw-bg-transparent tw-text-[var(--c-danger-ink)] hover:tw-bg-[var(--c-danger-bg)]"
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
