import { useState } from 'react';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useQueryState } from '../../hooks/useQueryState';
import { useResource } from '../../hooks/useResource';
import { useSearchInput } from '../../hooks/useSearchInput';
import {
  createPaymentMethod,
  deletePaymentMethod,
  listPaymentMethodsConfig,
  setDefaultPaymentMethod,
  togglePaymentMethod,
  updatePaymentMethod,
} from '../../services/api/payments';
import {
  PAYMENT_METHOD_STATUSES,
  PAYMENT_METHOD_TYPES,
} from './paymentUtils';
import PaymentMethodCard from './components/PaymentMethodCard';
import PaymentMethodModal from './components/PaymentMethodModal';
import ConfirmActionModal from './components/ConfirmActionModal';

const QUERY = { search: '', type: '', status: '' };
const NO_METHODS = [];

export default function PaymentMethodsPage() {
  const [query, setQuery] = useQueryState(QUERY);
  const [searchInput, setSearchInput] = useSearchInput(
    query.search,
    (search) => setQuery({ search }, { replace: true }),
  );
  const { data: result, error, loading, reload } = useResource(listPaymentMethodsConfig, query);

  const methods = result?.data ?? NO_METHODS;
  const meta = result?.meta ?? {
    total: 0,
    filteredTotal: 0,
    activeCount: 0,
    defaultMethodId: '',
    defaultMethodName: 'None',
  };

  // Keep Razorpay expanded on first open so credentials & Update/Deactivate controls are immediately accessible
  const [expandedId, setExpandedId] = useState('pm-razorpay');
  const [showAddModal, setShowAddModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [busyId, setBusyId] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  const hasFilters = Boolean(query.search || query.type || query.status);

  const clearFilters = () => {
    setSearchInput('');
    setQuery(QUERY);
  };

  const handleToggle = async (method) => {
    setBusyId(method.id);
    setNotice(null);
    try {
      const updated = await togglePaymentMethod(method.id);
      setNotice({
        tone: 'success',
        text: `${updated.name} has been ${updated.enabled ? 'activated' : 'deactivated'}.`,
      });
      reload();
    } catch (toggleError) {
      setNotice({ tone: 'error', text: toggleError.message || 'Unable to update payment method.' });
    } finally {
      setBusyId('');
    }
  };

  const handleSetDefault = async (method) => {
    setBusyId(method.id);
    setNotice(null);
    try {
      const updated = await setDefaultPaymentMethod(method.id);
      setNotice({ tone: 'success', text: `${updated.name} set as the default payment method.` });
      reload();
    } catch (defaultError) {
      setNotice({ tone: 'error', text: defaultError.message || 'Unable to set default method.' });
    } finally {
      setBusyId('');
    }
  };

  const handleInlineUpdate = async (id, patch) => {
    setBusyId(id);
    setNotice(null);
    try {
      const updated = await updatePaymentMethod(id, patch);
      setNotice({ tone: 'success', text: `${updated.name} settings updated successfully.` });
      reload();
    } catch (saveError) {
      setNotice({ tone: 'error', text: saveError.message || 'Unable to save payment method settings.' });
    } finally {
      setBusyId('');
    }
  };

  const handleCreateMethod = async (payload) => {
    setSaving(true);
    setNotice(null);
    try {
      const created = await createPaymentMethod(payload);
      setShowAddModal(false);
      setExpandedId(created.id);
      setNotice({ tone: 'success', text: `${created.name} added to payment methods.` });
      reload();
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || saving) return;
    setSaving(true);
    setNotice(null);
    try {
      await deletePaymentMethod(deleteTarget.id);
      if (expandedId === deleteTarget.id) setExpandedId('');
      setNotice({ tone: 'success', text: `${deleteTarget.name} removed.` });
      setDeleteTarget(null);
      reload();
    } catch (deleteError) {
      setNotice({ tone: 'error', text: deleteError.message || 'Unable to delete payment method.' });
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb items={[
            { label: 'Dashboard', to: '/ecommerce' },
            { label: 'Payments' },
            { label: 'Payment Methods' },
          ]} />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Payment Methods</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Configure Razorpay, Stripe, PayPal, UPI, bank transfer, and COD credentials and settings.
          </p>
        </div>
        <Button variant="primary" onClick={() => setShowAddModal(true)}>
          <Icon name="plus" size={16} /> Add payment method
        </Button>
      </header>

      <section aria-label="Payment method overview" className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-3">
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">Configured methods</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold">{meta.total}</div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">Online gateways & manual options</div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">Active at checkout</div>
          <div className="tw-mt-2 tw-text-2xl tw-font-semibold tw-text-brand">{meta.activeCount}</div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">{meta.total - meta.activeCount} currently inactive</div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">Default method</div>
          <div className="tw-mt-2 tw-truncate tw-text-xl tw-font-semibold">{meta.defaultMethodName}</div>
          <div className="tw-mt-1 tw-text-xs tw-text-muted">Pre-selected for new checkouts</div>
        </Card>
      </section>

      <Card>
        <div className="tw-flex tw-flex-wrap tw-gap-3">
          <label className="tw-min-w-[220px] tw-flex-1">
            <span className="visually-hidden">Search payment methods</span>
            <input
              className="form-control tw-h-11"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search gateway, provider, or method code..."
            />
          </label>
          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[190px]"
            aria-label="Filter payment method type"
            value={query.type}
            onChange={(event) => setQuery({ type: event.target.value })}
          >
            <option value="">All types</option>
            {Object.entries(PAYMENT_METHOD_TYPES).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <select
            className="form-select tw-h-11 tw-w-full sm:tw-max-w-[170px]"
            aria-label="Filter payment method status"
            value={query.status}
            onChange={(event) => setQuery({ status: event.target.value })}
          >
            <option value="">All statuses</option>
            {Object.entries(PAYMENT_METHOD_STATUSES).map(([value, label]) => (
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
            <LoadError message="Unable to load payment methods." onRetry={reload} />
          </div>
        ) : loading ? (
          <LoadingBlock label="Loading payment methods" className="tw-mt-5 tw-h-48" />
        ) : !methods.length ? (
          <div className="tw-py-14 tw-text-center">
            <Icon name="card" size={32} className="tw-mb-3 tw-text-muted" />
            <h2 className="tw-text-lg tw-font-semibold">No payment methods match</h2>
            <p className="tw-mt-1 tw-text-sm tw-text-muted">
              {hasFilters ? 'Try clearing your search or filters.' : 'Add your first payment method to start accepting orders.'}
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
          <div className="tw-mt-5 tw-flex tw-flex-col tw-gap-4">
            {methods.map((method) => (
              <PaymentMethodCard
                key={`${method.id}-${method.updatedAt}`}
                method={method}
                expanded={expandedId === method.id}
                busy={busyId === method.id}
                onToggleExpand={() => setExpandedId((current) => (current === method.id ? '' : method.id))}
                onUpdate={handleInlineUpdate}
                onToggleActive={handleToggle}
                onSetDefault={handleSetDefault}
                onDelete={(item) => setDeleteTarget(item)}
              />
            ))}
          </div>
        )}
      </Card>

      <PaymentMethodModal
        key={showAddModal ? 'open' : 'closed'}
        show={showAddModal}
        method={null}
        busy={saving}
        onSave={handleCreateMethod}
        onClose={() => setShowAddModal(false)}
      />

      <ConfirmActionModal
        show={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete ${deleteTarget.name}?` : 'Delete payment method?'}
        message={deleteTarget ? `Remove "${deleteTarget.name}" from configured store payment methods? Existing transaction history will remain intact.` : ''}
        confirmLabel="Delete method"
        danger
        busy={saving}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
