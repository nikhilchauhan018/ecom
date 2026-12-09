import { useState } from 'react';
import Form from 'react-bootstrap/Form';
import Modal from 'react-bootstrap/Modal';
import Button from '../../../components/ui/Button';
import { formatMoney } from '../../../utils/formatMoney';
import { validateRefundAmount } from '../paymentUtils';

export default function TransactionRefundModal({ transaction, busy = false, onSubmit, onClose }) {
  const remaining = transaction ? Math.max(0, transaction.amount - (transaction.refundedAmount || 0)) : 0;
  const [amount, setAmount] = useState(remaining ? String(remaining) : '');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!transaction) return;
    const validationError = validateRefundAmount(amount, transaction.amount, transaction.refundedAmount);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError('');
    await onSubmit({ amount: Number(amount), reason });
  };

  return (
    <Modal show={Boolean(transaction)} onHide={busy ? undefined : onClose} centered contentClassName="tw-bg-card tw-text-ink tw-border tw-border-solid tw-border-line">
      <Form onSubmit={handleSubmit}>
        <Modal.Header closeButton={!busy} className="tw-border-hair">
          <Modal.Title className="tw-text-base tw-font-semibold">
            Issue refund {transaction ? `· ${transaction.code || transaction.id}` : ''}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="tw-space-y-4">
          {transaction && (
            <div className="tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-3 tw-text-sm">
              <div className="tw-flex tw-justify-between">
                <span className="tw-text-muted">Order</span>
                <span className="tw-font-medium">{transaction.orderNumber}</span>
              </div>
              <div className="tw-mt-1 tw-flex tw-justify-between">
                <span className="tw-text-muted">Original amount</span>
                <span>{formatMoney(transaction.amount)}</span>
              </div>
              <div className="tw-mt-1 tw-flex tw-justify-between">
                <span className="tw-text-muted">Already refunded</span>
                <span>{formatMoney(transaction.refundedAmount)}</span>
              </div>
              <div className="tw-mt-2 tw-flex tw-justify-between tw-border-0 tw-border-t tw-border-solid tw-border-hair tw-pt-2 tw-font-semibold">
                <span>Refundable balance</span>
                <span>{formatMoney(remaining)}</span>
              </div>
            </div>
          )}

          <Form.Group controlId="refund-amount-input">
            <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Refund amount</Form.Label>
            <Form.Control
              type="number"
              min="1"
              max={remaining}
              step="1"
              required
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value);
                if (error) setError('');
              }}
              className="tw-h-11 tw-bg-card tw-text-ink tw-border-field"
            />
            <div className="tw-mt-1 tw-flex tw-gap-2">
              <button
                type="button"
                className="tw-border-0 tw-bg-transparent tw-p-0 tw-text-xs tw-text-brand tw-underline"
                onClick={() => setAmount(String(remaining))}
              >
                Full balance ({formatMoney(remaining)})
              </button>
              {remaining >= 2 && (
                <button
                  type="button"
                  className="tw-border-0 tw-bg-transparent tw-p-0 tw-text-xs tw-text-muted tw-underline"
                  onClick={() => setAmount(String(Math.round(remaining / 2)))}
                >
                  50% ({formatMoney(Math.round(remaining / 2))})
                </button>
              )}
            </div>
          </Form.Group>

          <Form.Group controlId="refund-reason-input">
            <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Reason (optional)</Form.Label>
            <Form.Control
              as="textarea"
              rows={3}
              placeholder="e.g. Customer returned item, duplicate charge, shipping delay..."
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="tw-bg-card tw-text-ink tw-border-field"
            />
          </Form.Group>

          {error && (
            <div role="alert" className="tw-rounded-lg tw-bg-[var(--c-danger-bg)] tw-p-3 tw-text-sm tw-text-[var(--c-danger-ink)]">
              {error}
            </div>
          )}
        </Modal.Body>
        <Modal.Footer className="tw-border-hair">
          <Button variant="brandOutline" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy}>Process refund</Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
}
