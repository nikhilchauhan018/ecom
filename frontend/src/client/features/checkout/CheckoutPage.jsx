import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { getProductsByIds } from '../../services/catalog.js';
import { listAddresses, saveAddress } from '../../services/account';
import {
  fetchCheckoutPaymentMethods,
  initiateStorefrontCheckout,
  loadRazorpayScript,
  verifyRazorpayCheckout,
} from '../../services/checkoutPayments';
import { cartStore } from '../../stores/cartStore';
import { useAuth } from '../../hooks/useAuth';
import { useSettings } from '../../hooks/useSettings';
import { useT } from '../../hooks/useT';
import { ROUTES } from '../../config/constants';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Notice } from '../../components/ui/Notice';
import { AddAddressDialog } from './components/AddAddressDialog';
import { ChoiceCard } from './components/ChoiceCard';
import { OrderSummary } from './components/OrderSummary';
import {
  buildLines,
  calculateTotals,
  formatCheckoutAddress,
  formatCheckoutPhone,
  mergeAddresses,
  resolveSelectedId,
} from './checkoutUtils.js';
import { addLocalAddress, readLocalAddresses, updateLocalAddress } from './localAddresses.js';
import { saveCheckoutReceipt } from './localOrders.js';
import {
  calculateCouponDiscount,
  validateDiscountCode,
} from '../../../admin/services/api/discounts';
import { useLocationConfig } from '../../hooks/useLocationServiceability';
import { checkLocationServiceability } from '../../../admin/features/locations/locationUtils';
import { ComingSoonNoticeCard } from '../locations/DeliveryAvailabilityBox';
import { formatMoney } from '../../utils/money.js';
import '../../styles/checkout.css';

function isMethodEligible(method, amount, codDisallowed) {
  if (!method) return { eligible: false, reason: 'Unavailable' };
  if (method.code === 'cod' && codDisallowed) {
    return { eligible: false, reason: 'Cash on Delivery is unavailable for this delivery area.' };
  }
  if (method.credentialsReady === false) {
    return {
      eligible: false,
      reason: `${method.name} keys are not configured yet in Admin → Payment Methods.`,
    };
  }
  if (method.minAmount > 0 && amount < method.minAmount) {
    return { eligible: false, reason: `Minimum order amount is ${method.minAmount}.` };
  }
  if (method.maxAmount > 0 && amount > method.maxAmount) {
    return { eligible: false, reason: `Maximum order amount is ${method.maxAmount}.` };
  }
  return { eligible: true, reason: '' };
}

/**
 * Live storefront checkout wired to Admin Payment Methods (COD, UPI, Bank Transfer,
 * Razorpay, Stripe, PayPal) and PostgreSQL order + transaction persistence.
 */
export function CheckoutPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const settings = useSettings();
  const { t } = useT();
  const { isAuthenticated, status: authStatus, user } = useAuth();

  const items = useSyncExternalStore(
    cartStore.subscribe,
    cartStore.getSnapshot,
    cartStore.getServerSnapshot,
  );
  const appliedCoupon = useSyncExternalStore(
    cartStore.subscribe,
    cartStore.getCouponSnapshot,
    cartStore.getCouponServerSnapshot,
  );

  const [couponInput, setCouponInput] = useState('');
  const [couponMessage, setCouponMessage] = useState('');
  const [catalog, setCatalog] = useState({ items: null, products: [], error: false });
  const [catalogRetry, setCatalogRetry] = useState(0);

  useEffect(() => {
    let active = true;
    getProductsByIds(items.map((item) => item.id))
      .then((products) => {
        if (active) setCatalog({ items, products, error: false });
      })
      .catch(() => {
        if (active) setCatalog({ items, products: [], error: true });
      });
    return () => {
      active = false;
    };
  }, [items, catalogRetry]);

  const productsReady = catalog.items === items;
  const lines = useMemo(() => buildLines(items, catalog.products), [items, catalog.products]);
  const totals = useMemo(() => calculateTotals(lines), [lines]);
  const couponDiscount = useMemo(
    () => (appliedCoupon ? calculateCouponDiscount(appliedCoupon, totals.subtotal) : 0),
    [appliedCoupon, totals.subtotal],
  );
  const payableTotal = Math.max(0, Number((totals.subtotal - couponDiscount).toFixed(2)));
  const hasUnavailableItems = productsReady && lines.length < items.length;

  // Load enabled payment methods live from Django backend (/api/payments/methods)
  const [methodsState, setMethodsState] = useState({
    loading: true,
    methods: [],
    error: '',
    retryKey: 0,
  });

  useEffect(() => {
    let active = true;
    fetchCheckoutPaymentMethods()
      .then((list) => {
        if (active) {
          setMethodsState((prev) => ({ ...prev, loading: false, methods: list, error: '' }));
        }
      })
      .catch((err) => {
        if (active) {
          setMethodsState((prev) => ({
            ...prev,
            loading: false,
            methods: [],
            error: err?.message || 'Unable to load payment methods from server.',
          }));
        }
      });
    return () => {
      active = false;
    };
  }, [methodsState.retryKey]);

  const [addresses, setAddresses] = useState([]);
  const [addressStatus, setAddressStatus] = useState('loading');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (authStatus === 'loading') return undefined;
    const local = readLocalAddresses();
    if (!isAuthenticated) {
      Promise.resolve().then(() => {
        setAddresses(local);
        setAddressStatus('ready');
      });
      return undefined;
    }

    let active = true;
    listAddresses()
      .then((account) => {
        if (active) {
          setAddresses(mergeAddresses(account, local));
          setAddressStatus('ready');
        }
      })
      .catch(() => {
        if (active) {
          setAddresses(local);
          setAddressStatus('error');
        }
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, authStatus, reloadKey]);

  const [selectedId, setSelectedId] = useState(null);
  const activeId = resolveSelectedId(addresses, selectedId);
  const selectedAddress = useMemo(
    () => addresses.find((address) => address.id === activeId) || null,
    [addresses, activeId],
  );

  const locationConfig = useLocationConfig();
  const hasConfiguredLocations =
    Boolean(locationConfig.loaded) && (locationConfig.countries || []).length > 0;
  const deliveryVerdict = useMemo(
    () =>
      selectedAddress && hasConfiguredLocations
        ? checkLocationServiceability(locationConfig, {
            country: selectedAddress.country,
            state: selectedAddress.state,
            city: selectedAddress.city,
            postalCode: selectedAddress.postalCode,
          })
        : null,
    [locationConfig, hasConfiguredLocations, selectedAddress],
  );
  const checkoutBlocked = Boolean(
    deliveryVerdict &&
      !deliveryVerdict.serviceable &&
      locationConfig.settings?.enforceServiceability !== false &&
      locationConfig.settings?.blockCheckoutOutsideArea !== false,
  );
  const codDisallowed = Boolean(
    deliveryVerdict?.serviceable &&
      !deliveryVerdict.codAvailable &&
      locationConfig.settings?.enforceCityCodRule !== false,
  );

  const [dialogOpen, setDialogOpen] = useState(false);
  const [addressDraft, setAddressDraft] = useState(null);
  const [selectedPaymentCode, setSelectedPaymentCode] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [notice, setNotice] = useState(() =>
    searchParams.get('payment_cancelled') === '1'
      ? {
          tone: 'warning',
          text: 'Your online payment was cancelled before completion. You can try again or choose another payment method.',
        }
      : null,
  );
  const [submitting, setSubmitting] = useState(false);

  const effectiveEmail = contactEmail || user?.email || '';

  const eligibleMethods = useMemo(
    () =>
      methodsState.methods.map((method) => ({
        method,
        ...isMethodEligible(method, payableTotal, codDisallowed),
      })),
    [methodsState.methods, payableTotal, codDisallowed],
  );

  const activePaymentMethod = useMemo(() => {
    const picked = eligibleMethods.find(
      (entry) => entry.method.code === selectedPaymentCode && entry.eligible,
    );
    if (picked) return picked.method;
    const defaultEligible = eligibleMethods.find(
      (entry) => entry.method.isDefault && entry.eligible,
    );
    if (defaultEligible) return defaultEligible.method;
    const firstEligible = eligibleMethods.find((entry) => entry.eligible);
    return firstEligible ? firstEligible.method : null;
  }, [eligibleMethods, selectedPaymentCode]);

  const chooseAddress = (id) => {
    setSelectedId(id);
    setNotice(null);
  };

  const choosePayment = (code) => {
    setSelectedPaymentCode(code);
    setPaymentReference('');
    setNotice(null);
  };

  const openAddressDialog = (address = null) => {
    setAddressDraft(address);
    setDialogOpen(true);
  };

  const closeAddressDialog = () => {
    setDialogOpen(false);
    setAddressDraft(null);
  };

  const handleSaveAddress = async (values) => {
    let savedAddress;
    if (isAuthenticated) {
      savedAddress = await saveAddress(values, addressDraft?.id);
      try {
        setAddresses(mergeAddresses(await listAddresses(), readLocalAddresses()));
      } catch {
        setAddresses((current) =>
          addressDraft
            ? current.map((address) => (address.id === savedAddress.id ? savedAddress : address))
            : [...current, savedAddress],
        );
      }
    } else if (addressDraft) {
      savedAddress = updateLocalAddress(addressDraft.id, values);
      setAddresses((current) =>
        current.map((address) => (address.id === savedAddress.id ? savedAddress : address)),
      );
    } else {
      savedAddress = addLocalAddress(values);
      setAddresses((current) => [
        ...(savedAddress.isDefault
          ? current.map((address) => ({ ...address, isDefault: false }))
          : current),
        savedAddress,
      ]);
    }
    setSelectedId(savedAddress.id);
    setNotice(null);
    closeAddressDialog();
  };

  const finishOrderNavigation = (placedOrder) => {
    saveCheckoutReceipt(placedOrder);
    cartStore.clear();
    navigate(`${ROUTES.CHECKOUT_SUCCESS}/${encodeURIComponent(placedOrder.id)}`, {
      replace: true,
      state: { order: placedOrder },
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting || !lines.length) return;
    if (!activeId || !selectedAddress) {
      setNotice({ tone: 'error', text: t('checkout.addressRequired') });
      return;
    }
    if (checkoutBlocked) {
      setNotice({
        tone: 'warning',
        text: deliveryVerdict?.comingSoonTitle || "We're coming soon to this location.",
      });
      return;
    }
    if (!activePaymentMethod) {
      setNotice({
        tone: 'error',
        text: 'No eligible payment method is configured yet. Enable a payment method in Admin → Payments → Payment Methods.',
      });
      return;
    }

    setSubmitting(true);
    setNotice(null);

    const deliveryEstimate = deliveryVerdict?.deliveryDays || '3-5 business days';
    const checkoutPayload = {
      paymentMethodCode: activePaymentMethod.code,
      items: lines.map((line) => ({
        productId: String(line.id || ''),
        name: String(line.name || 'Product'),
        variant: String(line.variant || ''),
        sku: String(line.sku || ''),
        image: String(line.image?.src || ''),
        qty: line.quantity,
        unitPrice: Math.round(Number(line.unitPrice) || 0),
      })),
      customer: {
        name: selectedAddress.fullName || user?.name || 'Customer',
        email: effectiveEmail.trim(),
        phone: selectedAddress.phone || '',
      },
      shippingAddress: selectedAddress,
      couponCode: appliedCoupon?.code || '',
      shipping: 0,
      currency: settings?.currency || activePaymentMethod.currencies?.[0] || 'INR',
      deliveryEstimate,
      paymentReference: paymentReference.trim(),
      returnOrigin: typeof window !== 'undefined' ? window.location.origin : '',
    };

    try {
      const response = await initiateStorefrontCheckout(checkoutPayload);

      if (response.flow === 'direct') {
        finishOrderNavigation(response.order);
        return;
      }

      if (response.flow === 'redirect' && response.redirectUrl?.startsWith('https://')) {
        saveCheckoutReceipt(response.order);
        window.location.assign(response.redirectUrl);
        return;
      }

      if (response.flow === 'razorpay' && response.gateway) {
        const RazorpayCtor = await loadRazorpayScript();
        const gw = response.gateway;
        const rzp = new RazorpayCtor({
          key: gw.keyId,
          amount: gw.amount,
          currency: gw.currency,
          name: gw.name || 'Store Checkout',
          description: gw.description || `Order ${response.order.number}`,
          order_id: gw.razorpayOrderId,
          prefill: gw.prefill || {},
          handler: async (rzpResponse) => {
            try {
              const verified = await verifyRazorpayCheckout({
                orderId: response.order.number,
                razorpay_order_id: rzpResponse.razorpay_order_id,
                razorpay_payment_id: rzpResponse.razorpay_payment_id,
                razorpay_signature: rzpResponse.razorpay_signature,
              });
              finishOrderNavigation(verified.order);
            } catch (verifyErr) {
              setNotice({
                tone: 'error',
                text:
                  verifyErr?.message ||
                  'Payment verification failed. Please contact support with your order number.',
              });
              setSubmitting(false);
            }
          },
          modal: {
            ondismiss: () => {
              setNotice({
                tone: 'warning',
                text: `Razorpay window closed before payment completed (Order ${response.order.number} is pending). You can try again.`,
              });
              setSubmitting(false);
            },
          },
        });
        rzp.on('payment.failed', (failure) => {
          setNotice({
            tone: 'error',
            text:
              failure?.error?.description ||
              'Razorpay payment failed. Please retry or select another payment method.',
          });
          setSubmitting(false);
        });
        rzp.open();
        return;
      }

      setNotice({
        tone: 'error',
        text: 'Unexpected payment response from server. Please try again.',
      });
      setSubmitting(false);
    } catch (err) {
      setNotice({
        tone: 'error',
        text: err?.message || 'We could not place your order right now. Please try again.',
      });
      setSubmitting(false);
    }
  };

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    try {
      const result = await validateDiscountCode(code, totals.subtotal);
      if (result.valid) {
        cartStore.setCoupon(result.coupon);
        setCouponMessage(result.message);
        setCouponInput('');
        return;
      }
      setCouponMessage(result.error || 'Invalid coupon code.');
    } catch (err) {
      setCouponMessage(err?.message || 'Unable to validate coupon code right now.');
    }
  };

  const updateQuantity = (id, quantity) => {
    if (quantity >= 1) cartStore.updateQuantity(id, quantity);
  };

  const submitButtonLabel = () => {
    if (checkoutBlocked) return 'Coming Soon to This Location';
    if (submitting) {
      return activePaymentMethod?.type === 'online'
        ? `Opening ${activePaymentMethod.name}…`
        : 'Placing order…';
    }
    if (!activePaymentMethod) return 'Select Payment Method';
    if (['razorpay', 'stripe', 'paypal'].includes(activePaymentMethod.code)) {
      return `Pay ${formatMoney(payableTotal, settings)} with ${activePaymentMethod.name}`;
    }
    return `${t('checkout.placeOrder')} (${activePaymentMethod.name})`;
  };

  if (!productsReady) {
    return (
      <div className="sf-checkout-page">
        <p role="status" className="sf-checkout-hint">
          {t('common.loading')}
        </p>
      </div>
    );
  }

  if (catalog.error) {
    return (
      <div className="sf-checkout-page">
        <h1 className="sf-checkout-title">{t('checkout.title')}</h1>
        <Notice tone="error" className="sf-checkout-notice">
          <span>{t('checkout.productsError')}</span>{' '}
          <Button variant="outline" size="sm" onClick={() => setCatalogRetry((key) => key + 1)}>
            {t('common.retry')}
          </Button>
        </Notice>
      </div>
    );
  }

  if (!lines.length) {
    return (
      <div className="sf-checkout-page">
        <h1 className="sf-checkout-title">{t('checkout.title')}</h1>
        <EmptyState
          icon="package"
          title={t('cart.emptyTitle')}
          body={hasUnavailableItems ? t('checkout.unavailableItems') : t('cart.emptyBody')}
          actionLabel={t('cart.continueShopping')}
          actionTo={ROUTES.SHOP}
        />
      </div>
    );
  }

  return (
    <div className="sf-checkout-page">
      <header className="sf-checkout-header">
        <div>
          <p className="sf-checkout-eyebrow">{t('checkout.eyebrow')}</p>
          <h1 className="sf-checkout-title">{t('checkout.title')}</h1>
        </div>
        <p className="sf-checkout-secure">
          <span aria-hidden="true">✓</span> Secure encrypted checkout
        </p>
      </header>

      <nav className="sf-checkout-progress" aria-label={t('checkout.progressLabel')}>
        <ol>
          <li className="is-complete">
            <Link to={ROUTES.CART}>
              <span className="sf-progress-dot">✓</span>
              <span>{t('checkout.stepCart')}</span>
            </Link>
          </li>
          <li
            className={activeId ? 'is-complete' : 'is-current'}
            aria-current={!activeId ? 'step' : undefined}
          >
            <span className="sf-progress-content">
              <span className="sf-progress-dot">{activeId ? '✓' : '2'}</span>
              <span>{t('checkout.stepAddress')}</span>
            </span>
          </li>
          <li className={activeId ? 'is-current' : ''} aria-current={activeId ? 'step' : undefined}>
            <span className="sf-progress-content">
              <span className="sf-progress-dot">3</span>
              <span>{t('checkout.stepPayment')}</span>
            </span>
          </li>
        </ol>
      </nav>

      <form className="sf-checkout-layout" onSubmit={handleSubmit} noValidate>
        <div className="sf-checkout-main">
          <fieldset className="sf-checkout-section">
            <legend>
              <span className="sf-section-step">1</span>
              {t('checkout.deliveryAddress')}
            </legend>
            <p className="sf-checkout-section-hint">{t('checkout.addressHint')}</p>
            {addressStatus === 'loading' && (
              <p role="status" className="sf-checkout-hint">
                {t('checkout.loadingAddresses')}
              </p>
            )}
            {addressStatus === 'error' && (
              <Notice tone="error" className="sf-checkout-notice">
                <span>{t('checkout.addressesError')}</span>{' '}
                <Button variant="outline" size="sm" onClick={() => setReloadKey((key) => key + 1)}>
                  {t('common.retry')}
                </Button>
              </Notice>
            )}
            <div className="sf-choice-list">
              {addresses.map((address) => (
                <ChoiceCard
                  key={address.id}
                  name="address"
                  value={address.id}
                  checked={activeId === address.id}
                  onChange={() => chooseAddress(address.id)}
                >
                  <span className="sf-choice-title">
                    {address.fullName}
                    <span className="sf-choice-tag">{t(`addresses.labels.${address.label}`)}</span>
                    {address.isDefault && (
                      <span className="sf-choice-tag is-faint">{t('addresses.defaultBadge')}</span>
                    )}
                  </span>
                  <span className="sf-choice-line">{formatCheckoutAddress(address)}</span>
                  <span className="sf-choice-line">
                    {t('checkout.mobile', { phone: formatCheckoutPhone(address.phone) })}
                  </span>
                </ChoiceCard>
              ))}
              <ChoiceCard
                dashed
                name="address"
                value="new"
                checked={dialogOpen && !addressDraft}
                onChange={() => openAddressDialog()}
              >
                <span className="sf-choice-title">{t('checkout.addNewAddress')}</span>
                <span className="sf-choice-line">{t('checkout.addNewAddressHint')}</span>
              </ChoiceCard>
            </div>
            {activeId && (
              <Button
                variant="ghost"
                size="sm"
                className="sf-checkout-edit-address"
                onClick={() => openAddressDialog(selectedAddress)}
              >
                {t('checkout.editSelectedAddress')}
              </Button>
            )}

            <div className="tw-mt-4">
              <label
                htmlFor="checkout-email"
                className="tw-block tw-text-xs tw-font-medium tw-text-[var(--c-muted)] tw-mb-1.5"
              >
                Receipt email address (optional)
              </label>
              <input
                id="checkout-email"
                type="email"
                value={effectiveEmail}
                onChange={(event) => setContactEmail(event.target.value)}
                placeholder="you@example.com"
                className="tw-w-full tw-h-10 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-page)] tw-px-3 tw-text-sm tw-text-[var(--c-ink)]"
              />
            </div>

            {deliveryVerdict && deliveryVerdict.serviceable && (
              <div
                role="status"
                className="tw-mt-3 tw-rounded-xl tw-bg-[#eef9f1] tw-px-4 tw-py-3 tw-text-xs tw-text-[#176335]"
              >
                <strong>
                  Delivery available to {deliveryVerdict.city?.name || selectedAddress?.city}
                  {deliveryVerdict.country ? `, ${deliveryVerdict.country.name}` : ''}
                </strong>
                <div className="tw-mt-0.5">
                  Estimated arrival: {deliveryVerdict.deliveryDays} ·{' '}
                  {deliveryVerdict.codAvailable
                    ? 'Cash on Delivery & Online Payment supported'
                    : 'Prepaid / Online Payment only'}
                </div>
              </div>
            )}
            {checkoutBlocked && deliveryVerdict && (
              <div className="tw-mt-3">
                <ComingSoonNoticeCard
                  verdict={deliveryVerdict}
                  locationInput={selectedAddress || {}}
                  productName={lines[0]?.name || 'Cart order'}
                />
              </div>
            )}
          </fieldset>

          <fieldset className="sf-checkout-section">
            <legend>
              <span className="sf-section-step">2</span>
              {t('checkout.payment')}
            </legend>
            <p className="sf-checkout-section-hint">
              Choose how you want to pay. Only active payment methods configured by the store are shown.
            </p>

            {methodsState.loading ? (
              <p role="status" className="sf-checkout-hint">
                Loading available payment methods…
              </p>
            ) : methodsState.error ? (
              <Notice tone="error" className="sf-checkout-notice">
                <span>{methodsState.error}</span>{' '}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setMethodsState((prev) => ({
                      ...prev,
                      loading: true,
                      error: '',
                      retryKey: prev.retryKey + 1,
                    }))
                  }
                >
                  {t('common.retry')}
                </Button>
              </Notice>
            ) : !eligibleMethods.length ? (
              <Notice tone="warning" className="sf-checkout-notice">
                No payment methods are enabled yet. Add and enable Razorpay, Stripe, UPI, Bank Transfer, or Cash on Delivery in Admin → Payments → Payment Methods.
              </Notice>
            ) : (
              <div className="sf-choice-list">
                {eligibleMethods.map(({ method, eligible, reason }) => {
                  const isSelected = activePaymentMethod?.code === method.code;
                  const cfg = method.config || {};
                  return (
                    <div key={method.id} className={eligible ? '' : 'tw-opacity-60'}>
                      <ChoiceCard
                        name="payment"
                        value={method.code}
                        checked={isSelected}
                        disabled={!eligible}
                        onChange={() => {
                          if (eligible) choosePayment(method.code);
                        }}
                      >
                        <span className="sf-choice-title tw-flex tw-flex-wrap tw-items-center tw-gap-2">
                          {method.logoUrl && (
                            <img
                              src={method.logoUrl}
                              alt=""
                              className="tw-h-5 tw-w-auto tw-object-contain"
                            />
                          )}
                          <span>{method.name}</span>
                          {method.isDefault && (
                            <span className="sf-choice-tag is-faint">Recommended</span>
                          )}
                          {method.type === 'online' && method.mode === 'sandbox' && (
                            <span className="sf-choice-tag">Test mode</span>
                          )}
                        </span>
                        {method.description && (
                          <span className="sf-choice-line">{method.description}</span>
                        )}
                        {!eligible && reason && (
                          <span className="sf-choice-line tw-text-[var(--c-danger-ink)]">
                            {reason}
                          </span>
                        )}
                      </ChoiceCard>

                      {isSelected && eligible && (
                        <div className="tw-mt-2 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-page)] tw-p-4 tw-text-xs tw-text-[var(--c-muted)] tw-space-y-2.5">
                          {method.instructions && (
                            <p className="tw-m-0 tw-text-[var(--c-ink)]">{method.instructions}</p>
                          )}

                          {method.code === 'upi' && (
                            <div className="tw-space-y-2">
                              {cfg.merchantVpa && (
                                <div className="tw-rounded-lg tw-bg-[var(--c-card)] tw-p-2.5 tw-border tw-border-[var(--c-hair)]">
                                  <div className="tw-text-[11px] tw-uppercase tw-text-[var(--c-muted)]">
                                    Pay to UPI ID (VPA)
                                  </div>
                                  <div className="tw-mt-0.5 tw-font-mono tw-text-sm tw-font-semibold tw-text-[var(--c-ink)]">
                                    {cfg.merchantVpa}
                                  </div>
                                  {cfg.merchantName && (
                                    <div className="tw-text-[11px] tw-text-[var(--c-muted)]">
                                      {cfg.merchantName}
                                    </div>
                                  )}
                                </div>
                              )}
                              <div>
                                <label
                                  htmlFor="checkout-upi-ref"
                                  className="tw-block tw-text-[11px] tw-font-medium tw-text-[var(--c-muted)] tw-mb-1"
                                >
                                  UPI UTR / Reference Number (optional)
                                </label>
                                <input
                                  id="checkout-upi-ref"
                                  type="text"
                                  value={paymentReference}
                                  onChange={(event) => setPaymentReference(event.target.value)}
                                  placeholder="e.g. 432198765432"
                                  className="tw-w-full tw-h-9 tw-rounded-lg tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-px-3 tw-font-mono tw-text-xs tw-text-[var(--c-ink)]"
                                />
                              </div>
                            </div>
                          )}

                          {method.code === 'bank_transfer' && (
                            <div className="tw-space-y-2">
                              {(cfg.bankName || cfg.accountName || cfg.accountNumber || cfg.ifscCode) && (
                                <dl className="tw-m-0 tw-grid tw-grid-cols-1 sm:tw-grid-cols-2 tw-gap-2 tw-rounded-lg tw-bg-[var(--c-card)] tw-p-3 tw-border tw-border-[var(--c-hair)]">
                                  {cfg.bankName && (
                                    <div>
                                      <dt className="tw-text-[11px] tw-text-[var(--c-muted)]">Bank</dt>
                                      <dd className="tw-m-0 tw-font-semibold tw-text-[var(--c-ink)]">
                                        {cfg.bankName}
                                      </dd>
                                    </div>
                                  )}
                                  {cfg.accountName && (
                                    <div>
                                      <dt className="tw-text-[11px] tw-text-[var(--c-muted)]">
                                        Account holder
                                      </dt>
                                      <dd className="tw-m-0 tw-font-semibold tw-text-[var(--c-ink)]">
                                        {cfg.accountName}
                                      </dd>
                                    </div>
                                  )}
                                  {cfg.accountNumber && (
                                    <div>
                                      <dt className="tw-text-[11px] tw-text-[var(--c-muted)]">
                                        Account number
                                      </dt>
                                      <dd className="tw-m-0 tw-font-mono tw-font-semibold tw-text-[var(--c-ink)]">
                                        {cfg.accountNumber}
                                      </dd>
                                    </div>
                                  )}
                                  {cfg.ifscCode && (
                                    <div>
                                      <dt className="tw-text-[11px] tw-text-[var(--c-muted)]">
                                        IFSC / SWIFT
                                      </dt>
                                      <dd className="tw-m-0 tw-font-mono tw-font-semibold tw-text-[var(--c-ink)]">
                                        {cfg.ifscCode}
                                      </dd>
                                    </div>
                                  )}
                                </dl>
                              )}
                              <div>
                                <label
                                  htmlFor="checkout-bank-ref"
                                  className="tw-block tw-text-[11px] tw-font-medium tw-text-[var(--c-muted)] tw-mb-1"
                                >
                                  NEFT / IMPS / RTGS Reference (optional)
                                </label>
                                <input
                                  id="checkout-bank-ref"
                                  type="text"
                                  value={paymentReference}
                                  onChange={(event) => setPaymentReference(event.target.value)}
                                  placeholder="Enter transfer reference if already paid"
                                  className="tw-w-full tw-h-9 tw-rounded-lg tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-px-3 tw-font-mono tw-text-xs tw-text-[var(--c-ink)]"
                                />
                              </div>
                            </div>
                          )}

                          {method.code === 'cod' && cfg.requirePhoneVerification && (
                            <p className="tw-m-0 tw-text-[11px] tw-text-[var(--c-muted)]">
                              Phone verification may be requested before dispatch for Cash on Delivery orders.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </fieldset>
        </div>

        <aside className="sf-checkout-side">
          {hasUnavailableItems && (
            <Notice tone="warning" className="sf-checkout-notice">
              {t('checkout.unavailableItems')}
            </Notice>
          )}
          <OrderSummary
            lines={lines}
            subtotal={totals.subtotal}
            discount={couponDiscount}
            couponCode={appliedCoupon?.code || ''}
            total={payableTotal}
            itemCount={totals.itemCount}
            settings={settings}
            onQuantityChange={updateQuantity}
            onRemove={(id) => cartStore.removeItem(id)}
            onRemoveCoupon={() => {
              cartStore.clearCoupon();
              setCouponMessage('');
            }}
          />
          {!appliedCoupon && (
            <div className="tw-mt-3 tw-flex tw-gap-2">
              <input
                type="text"
                value={couponInput}
                onChange={(event) => {
                  setCouponInput(event.target.value);
                  if (couponMessage) setCouponMessage('');
                }}
                placeholder="Have a promo code?"
                aria-label="Promo code"
                className="tw-flex-1 tw-h-10 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-page)] tw-px-3 tw-text-xs tw-text-[var(--c-ink)]"
              />
              <button
                type="button"
                onClick={handleApplyCoupon}
                className="tw-h-10 tw-px-4 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-text-xs tw-font-semibold tw-text-[var(--c-ink)] hover:tw-bg-[var(--c-hair)]"
              >
                Apply
              </button>
            </div>
          )}
          {couponMessage && (
            <p className="tw-m-0 tw-mt-1.5 tw-text-xs tw-text-[var(--c-muted)]" role="status">
              {couponMessage}
            </p>
          )}
          {notice && (
            <Notice tone={notice.tone} className="sf-checkout-notice">
              {notice.text}
            </Notice>
          )}
          <button
            type="submit"
            className="sf-place-order"
            disabled={checkoutBlocked || submitting || !activePaymentMethod}
          >
            {submitButtonLabel()}
          </button>
          <Link className="sf-checkout-back" to={ROUTES.CART}>
            {t('checkout.backToCart')}
          </Link>
        </aside>
      </form>

      <AddAddressDialog
        open={dialogOpen}
        onClose={closeAddressDialog}
        onSubmit={handleSaveAddress}
        initial={addressDraft || undefined}
        editing={Boolean(addressDraft)}
      />
    </div>
  );
}

export default CheckoutPage;
