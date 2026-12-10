import React, { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { getOrder } from '../../services/account';
import {
  verifyPayPalCheckout,
  verifyStripeCheckout,
} from '../../services/checkoutPayments';
import { cartStore } from '../../stores/cartStore';
import { getCheckoutReceipt, saveCheckoutReceipt } from './localOrders.js';
import { formatCheckoutAddress, formatCheckoutPhone } from './checkoutUtils.js';
import { useAuth } from '../../hooks/useAuth';
import { useSettings } from '../../hooks/useSettings';
import { formatMoney } from '../../utils/money.js';
import { ROUTES } from '../../config/constants';

function formatOrderDate(iso) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function CheckoutSuccessPage() {
  const { orderId } = useParams();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const settings = useSettings();
  const { isAuthenticated } = useAuth();

  const stripeSessionId = searchParams.get('stripe_session_id') || '';
  const paypalToken = searchParams.get('provider') === 'paypal' ? searchParams.get('token') || '' : '';
  const needsGatewayVerification = Boolean(orderId && (stripeSessionId || paypalToken));

  const initialOrder = location.state?.order || getCheckoutReceipt(orderId);
  const [verifiedState, setVerifiedState] = useState({
    done: !needsGatewayVerification,
    order: null,
    error: '',
  });
  const [fetched, setFetched] = useState({ id: null, order: null });

  useEffect(() => {
    if (!needsGatewayVerification) return undefined;
    let active = true;
    const verifyPromise = stripeSessionId
      ? verifyStripeCheckout({ orderId, sessionId: stripeSessionId })
      : verifyPayPalCheckout({ orderId, paypalOrderId: paypalToken });

    verifyPromise
      .then((res) => {
        if (!active) return;
        if (res?.order) {
          saveCheckoutReceipt(res.order);
          cartStore.clear();
        }
        setVerifiedState({ done: true, order: res?.order || null, error: '' });
      })
      .catch((err) => {
        if (!active) return;
        setVerifiedState({
          done: true,
          order: null,
          error: err?.message || 'Unable to verify payment status automatically.',
        });
      });
    return () => {
      active = false;
    };
  }, [needsGatewayVerification, orderId, stripeSessionId, paypalToken]);

  const needsAccountLookup = Boolean(
    !needsGatewayVerification && !initialOrder && isAuthenticated && orderId,
  );

  useEffect(() => {
    if (!needsAccountLookup) return undefined;
    let active = true;
    getOrder(orderId)
      .then((data) => {
        if (active) setFetched({ id: orderId, order: data });
      })
      .catch(() => {
        if (active) setFetched({ id: orderId, order: null });
      });
    return () => {
      active = false;
    };
  }, [needsAccountLookup, orderId]);

  const loading =
    (needsGatewayVerification && !verifiedState.done) ||
    (needsAccountLookup && fetched.id !== orderId);
  const order =
    verifiedState.order ||
    initialOrder ||
    (fetched.id === orderId ? fetched.order : null);

  if (loading) {
    return (
      <div className="tw-w-full tw-max-w-3xl tw-mx-auto tw-px-4 lg:tw-px-8 tw-py-12 tw-text-center">
        <div className="tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-8">
          <p role="status" className="tw-m-0 tw-text-sm tw-font-medium tw-text-[var(--c-ink)]">
            {needsGatewayVerification ? 'Verifying your payment with the gateway…' : 'Loading order receipt…'}
          </p>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="tw-w-full tw-max-w-2xl tw-mx-auto tw-px-4 lg:tw-px-8 tw-py-12 tw-text-center">
        <p className="tw-text-xs tw-font-semibold tw-uppercase tw-tracking-[0.12em] tw-text-[var(--c-muted)] tw-mb-2">
          Order Confirmation
        </p>
        <h1 className="tw-text-2xl tw-font-semibold tw-text-[var(--c-ink)] tw-mb-2">
          We couldn&apos;t find that order receipt
        </h1>
        {verifiedState.error && (
          <p role="alert" className="tw-text-sm tw-text-[var(--c-danger-ink)] tw-mb-4">
            {verifiedState.error}
          </p>
        )}
        <p className="tw-text-sm tw-text-[var(--c-muted)] tw-mb-6">
          Guest order receipts are kept for your current browser session. Sign in or open your Orders page to check past purchases.
        </p>
        <div className="tw-flex tw-flex-wrap tw-justify-center tw-gap-3">
          <Link
            to={ROUTES.SHOP}
            className="tw-px-5 tw-py-2.5 tw-rounded-full tw-bg-[var(--brand)] tw-text-[var(--brand-contrast)] tw-text-sm tw-font-medium tw-no-underline"
          >
            Continue Shopping
          </Link>
          <Link
            to={ROUTES.ORDERS}
            className="tw-px-5 tw-py-2.5 tw-rounded-full tw-border tw-border-[var(--c-line)] tw-text-[var(--c-ink)] tw-text-sm tw-font-medium tw-no-underline"
          >
            View My Orders
          </Link>
        </div>
      </div>
    );
  }

  const itemCount = (order.items || []).reduce((sum, item) => sum + (Number(item.qty) || 1), 0);
  const canOpenOrderDetail = isAuthenticated && !order.isGuest;
  const isPaid = order.paymentStatus === 'completed';
  const paymentBadgeLabel = isPaid
    ? 'Paid'
    : order.paymentMethodCode === 'cod'
      ? 'Pay on Delivery'
      : 'Payment Pending Verification';
  const details = order.paymentDetails || {};
  const hasBankOrUpiDetails =
    !isPaid &&
    (details.merchantVpa ||
      details.bankName ||
      details.accountNumber ||
      order.paymentInstructions);

  return (
    <div className="tw-w-full tw-max-w-3xl tw-mx-auto tw-px-4 lg:tw-px-8 tw-py-8 lg:tw-py-12">
      {verifiedState.error && (
        <div
          role="alert"
          className="tw-mb-5 tw-rounded-xl tw-bg-[var(--c-danger-bg)] tw-px-4 tw-py-3 tw-text-sm tw-text-[var(--c-danger-ink)]"
        >
          {verifiedState.error}
        </div>
      )}

      {/* Confirmation Header */}
      <section className="tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-6 sm:tw-p-8 tw-mb-6">
        <div className="tw-flex tw-items-start tw-gap-4">
          <div
            aria-hidden="true"
            className="tw-w-11 tw-h-11 tw-rounded-full tw-bg-[#eef9f1] tw-text-[#176335] tw-flex tw-items-center tw-justify-center tw-text-lg tw-font-bold tw-shrink-0"
          >
            ✓
          </div>
          <div className="tw-min-w-0">
            <p className="tw-m-0 tw-text-xs tw-font-semibold tw-uppercase tw-tracking-[0.12em] tw-text-[#176335]">
              {isPaid ? 'Payment Verified & Order Confirmed' : 'Order Placed'}
            </p>
            <h1 className="tw-mt-1 tw-mb-2 tw-text-2xl sm:tw-text-3xl tw-font-semibold tw-text-[var(--c-ink)]">
              Thank you{order.shippingAddress?.fullName ? `, ${order.shippingAddress.fullName.split(' ')[0]}` : ''}!
            </h1>
            <p className="tw-m-0 tw-text-sm tw-text-[var(--c-muted)] tw-leading-relaxed">
              Your order <strong className="tw-text-[var(--c-ink)] tw-tabular-nums">#{order.id}</strong> has been placed
              {order.placedAt ? ` on ${formatOrderDate(order.placedAt)}` : ''}. We&apos;ll send delivery updates as your parcel moves.
            </p>
          </div>
        </div>

        {/* Key Metadata Strip */}
        <dl className="tw-grid tw-grid-cols-1 sm:tw-grid-cols-4 tw-gap-4 tw-mt-6 tw-pt-6 tw-border-t tw-border-[var(--c-hair)]">
          <div>
            <dt className="tw-text-xs tw-text-[var(--c-muted)]">Order Reference</dt>
            <dd className="tw-m-0 tw-mt-1 tw-text-sm tw-font-semibold tw-text-[var(--c-ink)] tw-tabular-nums">
              #{order.id}
            </dd>
          </div>
          <div>
            <dt className="tw-text-xs tw-text-[var(--c-muted)]">Payment Method</dt>
            <dd className="tw-m-0 tw-mt-1 tw-text-sm tw-font-semibold tw-text-[var(--c-ink)]">
              {order.paymentMethod || 'Cash on delivery'}
            </dd>
          </div>
          <div>
            <dt className="tw-text-xs tw-text-[var(--c-muted)]">Payment Status</dt>
            <dd className="tw-m-0 tw-mt-1 tw-text-sm tw-font-semibold tw-text-[var(--c-ink)]">
              <span
                className={`tw-inline-block tw-rounded-md tw-px-2 tw-py-0.5 tw-text-xs ${
                  isPaid
                    ? 'tw-bg-[#eef9f1] tw-text-[#176335]'
                    : 'tw-bg-[var(--c-hair)] tw-text-[var(--c-ink)]'
                }`}
              >
                {paymentBadgeLabel}
              </span>
            </dd>
          </div>
          <div>
            <dt className="tw-text-xs tw-text-[var(--c-muted)]">Estimated Delivery</dt>
            <dd className="tw-m-0 tw-mt-1 tw-text-sm tw-font-semibold tw-text-[var(--c-ink)]">
              {order.deliveryEstimate || (order.eta ? `By ${formatOrderDate(order.eta)}` : '3-5 business days')}
            </dd>
          </div>
        </dl>

        {hasBankOrUpiDetails && (
          <div className="tw-mt-5 tw-rounded-xl tw-border tw-border-[var(--c-hair)] tw-bg-[var(--c-page)] tw-p-4 tw-text-xs tw-text-[var(--c-muted)] tw-space-y-1.5">
            <div className="tw-font-semibold tw-text-[var(--c-ink)]">Payment Instructions</div>
            {order.paymentInstructions && <p className="tw-m-0">{order.paymentInstructions}</p>}
            {details.merchantVpa && (
              <p className="tw-m-0">
                UPI ID: <strong className="tw-font-mono tw-text-[var(--c-ink)]">{details.merchantVpa}</strong>
              </p>
            )}
            {(details.bankName || details.accountNumber) && (
              <p className="tw-m-0">
                Bank: <strong className="tw-text-[var(--c-ink)]">{details.bankName}</strong>
                {details.accountName ? ` · ${details.accountName}` : ''}
                {details.accountNumber ? ` · A/C ${details.accountNumber}` : ''}
                {details.ifscCode ? ` · IFSC ${details.ifscCode}` : ''}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Shipping + Receipt */}
      <div className="tw-grid tw-grid-cols-1 md:tw-grid-cols-5 tw-gap-6 tw-mb-8">
        {/* Items Receipt */}
        <section className="md:tw-col-span-3 tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-5 sm:tw-p-6">
          <div className="tw-flex tw-items-baseline tw-justify-between tw-mb-4">
            <h2 className="tw-m-0 tw-text-base tw-font-semibold tw-text-[var(--c-ink)]">
              Items Ordered
            </h2>
            <span className="tw-text-xs tw-text-[var(--c-muted)] tw-tabular-nums">
              {itemCount} {itemCount === 1 ? 'item' : 'items'}
            </span>
          </div>

          <ul className="tw-list-none tw-p-0 tw-m-0 tw-divide-y tw-divide-[var(--c-hair)]">
            {(order.items || []).map((item) => (
              <li key={item.id} className="tw-py-3 tw-flex tw-items-center tw-justify-between tw-gap-3">
                <div className="tw-flex tw-items-center tw-gap-3 tw-min-w-0">
                  <span
                    aria-hidden="true"
                    className="tw-w-10 tw-h-10 tw-rounded-lg tw-border tw-border-[var(--c-hair)] tw-shrink-0"
                    style={{ backgroundColor: item.color || '#e5e7eb' }}
                  />
                  <div className="tw-min-w-0">
                    <p className="tw-m-0 tw-text-sm tw-font-medium tw-text-[var(--c-ink)] tw-truncate">
                      {item.name}
                    </p>
                    <p className="tw-m-0 tw-text-xs tw-text-[var(--c-muted)]">
                      Qty {item.qty}
                      {item.variant ? ` · ${item.variant}` : ''}
                    </p>
                  </div>
                </div>
                <span className="tw-text-sm tw-font-semibold tw-text-[var(--c-ink)] tw-tabular-nums tw-shrink-0">
                  {formatMoney((Number(item.price) || 0) * (Number(item.qty) || 1), settings)}
                </span>
              </li>
            ))}
          </ul>

          <div className="tw-mt-4 tw-pt-4 tw-border-t tw-border-[var(--c-hair)] tw-flex tw-flex-col tw-gap-1.5 tw-text-sm">
            <div className="tw-flex tw-justify-between tw-text-[var(--c-muted)]">
              <span>Subtotal</span>
              <span className="tw-tabular-nums">{formatMoney(order.subtotal, settings)}</span>
            </div>
            <div className="tw-flex tw-justify-between tw-text-[var(--c-muted)]">
              <span>Shipping</span>
              <span className="tw-tabular-nums">
                {order.shipping > 0 ? formatMoney(order.shipping, settings) : 'Free'}
              </span>
            </div>
            {order.discount > 0 && (
              <div className="tw-flex tw-justify-between tw-text-[#176335]">
                <span>Discount</span>
                <span className="tw-tabular-nums">−{formatMoney(order.discount, settings)}</span>
              </div>
            )}
            <div className="tw-flex tw-justify-between tw-pt-2 tw-mt-1 tw-border-t tw-border-[var(--c-hair)] tw-text-base tw-font-semibold tw-text-[var(--c-ink)]">
              <span>{isPaid ? 'Total Paid' : 'Order Total'}</span>
              <span className="tw-tabular-nums">{formatMoney(order.total, settings)}</span>
            </div>
          </div>
        </section>

        {/* Shipping Address & Tracking */}
        <section className="md:tw-col-span-2 tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-5 sm:tw-p-6 tw-flex tw-flex-col tw-justify-between tw-gap-5">
          <div>
            <h2 className="tw-m-0 tw-mb-3 tw-text-base tw-font-semibold tw-text-[var(--c-ink)]">
              Delivery Address
            </h2>
            {order.shippingAddress ? (
              <div className="tw-text-sm tw-text-[var(--c-muted)] tw-leading-relaxed">
                <p className="tw-m-0 tw-font-semibold tw-text-[var(--c-ink)]">
                  {order.shippingAddress.fullName}
                </p>
                <p className="tw-m-0 tw-mt-1">{formatCheckoutAddress(order.shippingAddress)}</p>
                {order.shippingAddress.country && (
                  <p className="tw-m-0">{order.shippingAddress.country}</p>
                )}
                {order.shippingAddress.phone && (
                  <p className="tw-m-0 tw-mt-1.5 tw-text-xs">
                    Mobile: {formatCheckoutPhone(order.shippingAddress.phone)}
                  </p>
                )}
              </div>
            ) : (
              <p className="tw-m-0 tw-text-sm tw-text-[var(--c-muted)]">Saved shipping address</p>
            )}
          </div>

          {(order.transactionCode || order.trackingId) && (
            <div className="tw-pt-4 tw-border-t tw-border-[var(--c-hair)] tw-space-y-2">
              {order.transactionCode && (
                <div>
                  <p className="tw-m-0 tw-text-xs tw-text-[var(--c-muted)]">Transaction ID</p>
                  <p className="tw-m-0 tw-mt-0.5 tw-text-xs tw-font-mono tw-font-medium tw-text-[var(--c-ink)]">
                    {order.transactionCode}
                  </p>
                </div>
              )}
              {order.trackingId && (
                <div>
                  <p className="tw-m-0 tw-text-xs tw-text-[var(--c-muted)]">Courier &amp; Tracking</p>
                  <p className="tw-m-0 tw-mt-0.5 tw-text-sm tw-font-medium tw-text-[var(--c-ink)]">
                    {order.carrier || 'Standard Courier'}
                  </p>
                  <p className="tw-m-0 tw-text-xs tw-text-[var(--c-muted)] tw-tabular-nums">
                    {order.trackingId}
                  </p>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Next Steps CTAs */}
      <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-3">
        <Link
          to={ROUTES.SHOP}
          className="tw-px-6 tw-py-2.5 tw-rounded-full tw-bg-[var(--brand)] tw-text-[var(--brand-contrast)] tw-text-sm tw-font-medium tw-no-underline hover:tw-opacity-90 tw-transition-opacity"
        >
          Continue Shopping
        </Link>

        {canOpenOrderDetail ? (
          <Link
            to={`${ROUTES.ORDERS}/${encodeURIComponent(order.id)}`}
            className="tw-px-5 tw-py-2.5 tw-rounded-full tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-text-[var(--c-ink)] tw-text-sm tw-font-medium tw-no-underline hover:tw-bg-[var(--c-hair)] tw-transition-colors"
          >
            Track This Order
          </Link>
        ) : (
          <Link
            to={ROUTES.ORDERS}
            className="tw-px-5 tw-py-2.5 tw-rounded-full tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-text-[var(--c-ink)] tw-text-sm tw-font-medium tw-no-underline hover:tw-bg-[var(--c-hair)] tw-transition-colors"
          >
            {isAuthenticated ? 'View All Orders' : 'Sign In to Track Orders'}
          </Link>
        )}

        <Link
          to={ROUTES.HOME}
          className="tw-px-4 tw-py-2.5 tw-text-sm tw-text-[var(--c-muted)] hover:tw-text-[var(--c-ink)] tw-no-underline"
        >
          Back to Home
        </Link>
      </div>
    </div>
  );
}

export default CheckoutSuccessPage;
