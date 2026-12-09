import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Form from 'react-bootstrap/Form';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import Pill from '../../components/ui/Pill';
import { formatMoney } from '../../utils/formatMoney';
import { getStoreSettings } from '../../config/settings';
import {
  deleteTransaction,
  getTransaction,
  refundTransaction,
  updateTransactionStatus,
} from '../../services/api/payments';
import {
  canRefundTransaction,
  paymentDateTimeLabel,
  TRANSACTION_STATUS_LABELS,
  transactionStatusLabel,
  transactionStatusTone,
} from './paymentUtils';
import TransactionRefundModal from './components/TransactionRefundModal';
import ConfirmActionModal from './components/ConfirmActionModal';

const settings = getStoreSettings();

export default function TransactionDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [transaction, setTransaction] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusDraft, setStatusDraft] = useState('completed');
  const [noteDraft, setNoteDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const [showRefund, setShowRefund] = useState(false);
  const [showDelete, setShowDelete] = useState(false);

  useEffect(() => {
    let active = true;
    getTransaction(id)
      .then((result) => {
        if (!active) return;
        setTransaction(result);
        if (result) {
          setStatusDraft(result.status);
          setError('');
        } else {
          setError('Transaction not found.');
        }
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || 'Unable to load transaction.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [id]);

  const handleStatusSave = async (event) => {
    event.preventDefault();
    if (!transaction || saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const updated = await updateTransactionStatus(transaction.id, {
        status: statusDraft,
        note: noteDraft,
      });
      setTransaction(updated);
      setNoteDraft('');
      setNotice({ tone: 'success', text: `Transaction status updated to ${transactionStatusLabel(updated.status)}.` });
    } catch (saveError) {
      setNotice({ tone: 'error', text: saveError.message || 'Unable to update status.' });
    } finally {
      setSaving(false);
    }
  };

  const handleRefundSubmit = async ({ amount, reason }) => {
    if (!transaction || saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const updated = await refundTransaction(transaction.id, { amount, reason });
      setTransaction(updated);
      setStatusDraft(updated.status);
      setShowRefund(false);
      setNotice({ tone: 'success', text: `Refund of ${formatMoney(amount)} recorded.` });
    } catch (refundError) {
      setNotice({ tone: 'error', text: refundError.message || 'Unable to issue refund.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!transaction || saving) return;
    setSaving(true);
    try {
      await deleteTransaction(transaction.id);
      navigate('/ecommerce/payments/transactions', { replace: true });
    } catch (deleteError) {
      setNotice({ tone: 'error', text: deleteError.message || 'Unable to delete transaction.' });
      setShowDelete(false);
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <div role="status" aria-label="Loading transaction" className="tw-h-56 tw-animate-pulse tw-rounded tw-bg-page" />
      </Card>
    );
  }

  if (error || !transaction) {
    return (
      <Card className="tw-space-y-3">
        <p role="alert" className="tw-text-[var(--c-danger-ink)]">{error || 'Transaction not found.'}</p>
        <Link className="link-brand tw-inline-block" to="/ecommerce/payments/transactions">
          Back to transactions
        </Link>
      </Card>
    );
  }

  const refundable = canRefundTransaction(transaction);
  const txnLabel = transaction.code || transaction.id;

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-start tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb items={[
            { label: 'Dashboard', to: '/ecommerce' },
            { label: 'Payments' },
            { label: 'Transactions', to: '/ecommerce/payments/transactions' },
            { label: txnLabel },
          ]} />
          <div className="tw-mt-2 tw-flex tw-flex-wrap tw-items-center tw-gap-3">
            <h1 className="tw-text-2xl tw-font-semibold">{txnLabel}</h1>
            <Pill tone={transactionStatusTone(transaction.status)}>
              {transactionStatusLabel(transaction.status)}
            </Pill>
          </div>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Charge ID <span className="tw-font-mono">{transaction.chargeId}</span> · Created {paymentDateTimeLabel(transaction.createdAt, settings.locale)}
          </p>
        </div>

        <div className="tw-flex tw-flex-wrap tw-gap-2">
          {refundable && (
            <Button variant="primary" onClick={() => setShowRefund(true)}>
              <Icon name="refresh" size={16} /> Issue refund
            </Button>
          )}
          <Button variant="brandOutline" onClick={() => setShowDelete(true)}>
            <Icon name="trash" size={16} /> Delete
          </Button>
        </div>
      </header>

      {notice && (
        <div
          role={notice.tone === 'success' ? 'status' : 'alert'}
          className={`tw-flex tw-items-start tw-justify-between tw-gap-3 tw-rounded-lg tw-p-3 tw-text-sm ${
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

      <div className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-3">
        <div className="tw-flex tw-flex-col tw-gap-5 lg:tw-col-span-2">
          <Card title="Payment breakdown">
            <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
              <div className="tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-4">
                <div className="tw-text-xs tw-uppercase tw-text-muted">Payment method</div>
                <div className="tw-mt-1 tw-font-semibold">{transaction.paymentMethod.label}</div>
                <div className="tw-mt-1 tw-text-xs tw-text-muted">Currency: {transaction.currency}</div>
              </div>
              <div className="tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-4">
                <div className="tw-text-xs tw-uppercase tw-text-muted">Linked order</div>
                <div className="tw-mt-1">
                  {transaction.orderId ? (
                    <Link to={`/ecommerce/orders/${transaction.orderId}`} className="link-brand tw-font-semibold">
                      {transaction.orderNumber || 'View order'}
                    </Link>
                  ) : (
                    <span className="tw-font-semibold">{transaction.orderNumber || 'Standalone payment'}</span>
                  )}
                </div>
                <div className="tw-mt-1 tw-text-xs tw-text-muted">{transaction.gatewayMessage}</div>
              </div>
            </div>

            <div className="tw-mt-5 tw-space-y-3 tw-border-0 tw-border-t tw-border-solid tw-border-hair tw-pt-4">
              <div className="tw-flex tw-justify-between tw-text-sm">
                <span className="tw-text-muted">Gross amount</span>
                <span className="tw-font-medium">{formatMoney(transaction.amount)}</span>
              </div>
              <div className="tw-flex tw-justify-between tw-text-sm">
                <span className="tw-text-muted">Gateway processing fee</span>
                <span>- {formatMoney(transaction.fee)}</span>
              </div>
              <div className="tw-flex tw-justify-between tw-text-sm">
                <span className="tw-text-muted">Total refunded</span>
                <span className={transaction.refundedAmount > 0 ? 'tw-text-[var(--c-danger-ink)]' : ''}>
                  - {formatMoney(transaction.refundedAmount)}
                </span>
              </div>
              <div className="tw-flex tw-justify-between tw-border-0 tw-border-t tw-border-solid tw-border-hair tw-pt-3 tw-text-base tw-font-semibold">
                <span>Net settled amount</span>
                <span className="tw-text-brand">{formatMoney(transaction.netAmount)}</span>
              </div>
            </div>
          </Card>

          <Card title="Refund history">
            {!transaction.refunds.length ? (
              <p className="tw-text-sm tw-text-muted">No refunds have been issued for this transaction.</p>
            ) : (
              <div className="tw-overflow-x-auto">
                <table className="admin-table tw-w-full">
                  <thead>
                    <tr>
                      <th scope="col" className="tw-text-xs tw-uppercase tw-text-muted">Refund ID</th>
                      <th scope="col" className="tw-text-xs tw-uppercase tw-text-muted">Amount</th>
                      <th scope="col" className="tw-text-xs tw-uppercase tw-text-muted">Reason</th>
                      <th scope="col" className="tw-text-xs tw-uppercase tw-text-muted">Processed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transaction.refunds.map((entry) => (
                      <tr key={entry.id}>
                        <td className="tw-font-mono tw-text-xs">{entry.id}</td>
                        <td className="tw-font-medium tw-text-[var(--c-danger-ink)]">{formatMoney(entry.amount)}</td>
                        <td>{entry.reason}</td>
                        <td className="tw-whitespace-nowrap tw-text-xs tw-text-muted">
                          {paymentDateTimeLabel(entry.at, settings.locale)} · {entry.by}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Activity timeline">
            <ol className="tw-m-0 tw-list-none tw-space-y-4 tw-p-0">
              {[...transaction.history].reverse().map((event, idx) => (
                <li key={`${event.at}-${idx}`} className="tw-flex tw-items-start tw-justify-between tw-gap-4 tw-border-0 tw-border-b tw-border-solid tw-border-hair tw-pb-3 last:tw-border-b-0 last:tw-pb-0">
                  <div>
                    <div className="tw-flex tw-items-center tw-gap-2">
                      <Pill tone={transactionStatusTone(event.status)}>
                        {transactionStatusLabel(event.status)}
                      </Pill>
                      <span className="tw-text-xs tw-text-muted">by {event.by}</span>
                    </div>
                    <p className="tw-mt-1.5 tw-text-sm">{event.note}</p>
                  </div>
                  <span className="tw-whitespace-nowrap tw-text-xs tw-text-muted">
                    {paymentDateTimeLabel(event.at, settings.locale)}
                  </span>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="tw-flex tw-flex-col tw-gap-5">
          <Card title="Customer">
            <div className="tw-space-y-1.5 tw-text-sm">
              <div className="tw-font-semibold">{transaction.customer.name || 'Guest customer'}</div>
              {transaction.customer.email && (
                <div>
                  <a className="link-brand" href={`mailto:${transaction.customer.email}`}>
                    {transaction.customer.email}
                  </a>
                </div>
              )}
              {transaction.customer.phone && (
                <div className="tw-text-muted">{transaction.customer.phone}</div>
              )}
            </div>
          </Card>

          <Card title="Update payment status">
            <Form onSubmit={handleStatusSave} className="tw-space-y-3">
              <Form.Group controlId="txn-status-select">
                <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Status</Form.Label>
                <Form.Select
                  value={statusDraft}
                  onChange={(event) => setStatusDraft(event.target.value)}
                  className="tw-h-11 tw-bg-card tw-text-ink tw-border-field"
                >
                  {Object.entries(TRANSACTION_STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </Form.Select>
              </Form.Group>

              <Form.Group controlId="txn-status-note">
                <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Audit note (optional)</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={3}
                  placeholder="Add reconciliation reference or note..."
                  value={noteDraft}
                  onChange={(event) => setNoteDraft(event.target.value)}
                  className="tw-bg-card tw-text-ink tw-border-field"
                />
              </Form.Group>

              <Button type="submit" variant="primary" loading={saving} className="tw-w-full">
                Save status
              </Button>
            </Form>
          </Card>
        </div>
      </div>

      <TransactionRefundModal
        key={showRefund ? transaction.id : 'closed'}
        transaction={showRefund ? transaction : null}
        busy={saving}
        onSubmit={handleRefundSubmit}
        onClose={() => setShowRefund(false)}
      />

      <ConfirmActionModal
        show={showDelete}
        title={`Delete ${txnLabel}?`}
        message={`This will permanently remove transaction ${txnLabel}${transaction.orderNumber ? ` (${transaction.orderNumber})` : ''} from the ledger.`}
        confirmLabel="Delete transaction"
        danger
        busy={saving}
        onConfirm={handleDelete}
        onCancel={() => setShowDelete(false)}
      />
    </div>
  );
}
