import Form from 'react-bootstrap/Form';
import Button from '../../../components/ui/Button';
import { TRANSACTION_STATUS_LABELS } from '../paymentUtils';

export default function TransactionFilters({ filters, methods, onChange, onApply, onReset }) {
  return (
    <section
      aria-label="Transaction filters"
      className="tw-mt-4 tw-rounded-xl tw-border tw-border-solid tw-border-line tw-bg-page tw-p-4"
    >
      <div className="tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2 lg:tw-grid-cols-3">
        <Form.Group controlId="txn-filter-status">
          <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Payment status</Form.Label>
          <Form.Select
            value={filters.status}
            onChange={(event) => onChange('status', event.target.value)}
            className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
          >
            <option value="">All statuses</option>
            {Object.entries(TRANSACTION_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </Form.Select>
        </Form.Group>

        <Form.Group controlId="txn-filter-method">
          <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Payment method</Form.Label>
          <Form.Select
            value={filters.method}
            onChange={(event) => onChange('method', event.target.value)}
            className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
          >
            <option value="">All methods</option>
            {methods.map((method) => (
              <option key={method.code} value={method.code}>{method.name}</option>
            ))}
          </Form.Select>
        </Form.Group>

        <Form.Group controlId="txn-filter-from">
          <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Date from</Form.Label>
          <Form.Control
            type="date"
            value={filters.dateFrom}
            onChange={(event) => onChange('dateFrom', event.target.value)}
            className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
          />
        </Form.Group>

        <Form.Group controlId="txn-filter-to">
          <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Date to</Form.Label>
          <Form.Control
            type="date"
            value={filters.dateTo}
            onChange={(event) => onChange('dateTo', event.target.value)}
            className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
          />
        </Form.Group>

        <Form.Group controlId="txn-filter-min">
          <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Min amount</Form.Label>
          <Form.Control
            type="number"
            min="0"
            placeholder="0"
            value={filters.amountMin}
            onChange={(event) => onChange('amountMin', event.target.value)}
            className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
          />
        </Form.Group>

        <Form.Group controlId="txn-filter-max">
          <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Max amount</Form.Label>
          <Form.Control
            type="number"
            min="0"
            placeholder="Any"
            value={filters.amountMax}
            onChange={(event) => onChange('amountMax', event.target.value)}
            className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
          />
        </Form.Group>
      </div>

      <div className="tw-mt-4 tw-flex tw-flex-wrap tw-justify-end tw-gap-2">
        <Button variant="brandOutline" onClick={onReset}>Reset</Button>
        <Button variant="primary" onClick={onApply}>Apply filters</Button>
      </div>
    </section>
  );
}
