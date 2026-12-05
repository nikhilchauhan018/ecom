import { useState } from 'react';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import Pill from '../../components/ui/Pill';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useResource } from '../../hooks/useResource';
import { getStoreSettings } from '../../config/settings';
import {
  deleteWaitlistEntry,
  getLocationRulesAndWaitlist,
  launchCityFromWaitlist,
  updateLocationSettings,
} from '../../services/api/locations';
import {
  formatLocationDate,
  interpolateComingSoon,
  validateLocationSettings,
} from './locationUtils';
import ConfirmLocationModal from './components/ConfirmLocationModal';

const storeSettings = getStoreSettings();
const NO_PARAMS = {};

function RulesForm({ initialSettings, onSaved }) {
  const [enforceServiceability, setEnforceServiceability] = useState(
    initialSettings.enforceServiceability !== false,
  );
  const [showProductChecker, setShowProductChecker] = useState(
    initialSettings.showProductChecker !== false,
  );
  const [blockCheckoutOutsideArea, setBlockCheckoutOutsideArea] = useState(
    initialSettings.blockCheckoutOutsideArea !== false,
  );
  const [enforceCityCodRule, setEnforceCityCodRule] = useState(
    initialSettings.enforceCityCodRule !== false,
  );
  const [comingSoonTitle, setComingSoonTitle] = useState(initialSettings.comingSoonTitle ?? '');
  const [comingSoonMessage, setComingSoonMessage] = useState(
    initialSettings.comingSoonMessage ?? '',
  );
  const [collectWaitlist, setCollectWaitlist] = useState(
    initialSettings.collectWaitlist !== false,
  );
  const [waitlistCtaLabel, setWaitlistCtaLabel] = useState(
    initialSettings.waitlistCtaLabel ?? 'Notify Me When Available',
  );

  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  const previewTitle = interpolateComingSoon(comingSoonTitle, {
    city: 'Jaipur',
    state: 'Rajasthan',
    country: 'India',
    postalCode: '302001',
  });
  const previewMessage = interpolateComingSoon(comingSoonMessage, {
    city: 'Jaipur',
    state: 'Rajasthan',
    country: 'India',
    postalCode: '302001',
  });

  const handleSubmit = async (event) => {
    event.preventDefault();
    setNotice(null);
    const payload = {
      enforceServiceability,
      showProductChecker,
      blockCheckoutOutsideArea,
      enforceCityCodRule,
      comingSoonTitle,
      comingSoonMessage,
      collectWaitlist,
      waitlistCtaLabel,
    };
    const nextErrors = validateLocationSettings(payload);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    try {
      await updateLocationSettings(payload);
      setNotice({
        tone: 'success',
        text: 'Storefront serviceability rules updated and applied live.',
      });
      onSaved?.();
    } catch (saveError) {
      setNotice({ tone: 'error', text: saveError.message || 'Unable to save rules.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-12"
    >
      <Card className="tw-flex tw-flex-col tw-gap-4 lg:tw-col-span-7">
        <div>
          <h2 className="tw-m-0 tw-text-base tw-font-semibold">
            Storefront Serviceability &amp; Coming Soon Rules
          </h2>
          <p className="tw-mt-1 tw-mb-0 tw-text-xs tw-text-muted">
            Everything shown to shoppers outside active countries or cities is configured here — nothing is hardcoded.
          </p>
        </div>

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

        <div className="tw-flex tw-flex-col tw-gap-3 tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-4">
          <div className="form-check form-switch tw-m-0">
            <input
              id="loc-rule-enforce"
              type="checkbox"
              className="form-check-input"
              checked={enforceServiceability}
              onChange={(event) => setEnforceServiceability(event.target.checked)}
            />
            <label htmlFor="loc-rule-enforce" className="form-check-label tw-text-sm tw-font-medium">
              Restrict purchases to active Countries &amp; Cities only
            </label>
          </div>

          <div className="form-check form-switch tw-m-0">
            <input
              id="loc-rule-product"
              type="checkbox"
              className="form-check-input"
              checked={showProductChecker}
              onChange={(event) => setShowProductChecker(event.target.checked)}
            />
            <label htmlFor="loc-rule-product" className="form-check-label tw-text-sm">
              Show delivery availability checker on Product pages
            </label>
          </div>

          <div className="form-check form-switch tw-m-0">
            <input
              id="loc-rule-checkout"
              type="checkbox"
              className="form-check-input"
              checked={blockCheckoutOutsideArea}
              onChange={(event) => setBlockCheckoutOutsideArea(event.target.checked)}
            />
            <label htmlFor="loc-rule-checkout" className="form-check-label tw-text-sm">
              Block Checkout when shipping address is outside serviceable cities
            </label>
          </div>

          <div className="form-check form-switch tw-m-0">
            <input
              id="loc-rule-cod"
              type="checkbox"
              className="form-check-input"
              checked={enforceCityCodRule}
              onChange={(event) => setEnforceCityCodRule(event.target.checked)}
            />
            <label htmlFor="loc-rule-cod" className="form-check-label tw-text-sm">
              Automatically disable Cash on Delivery (COD) for prepaid-only cities
            </label>
          </div>
        </div>

        <div>
          <label htmlFor="loc-cs-title" className="form-label tw-text-sm tw-font-medium">
            Coming Soon headline <span className="tw-text-[var(--c-danger-ink)]">*</span>
          </label>
          <input
            id="loc-cs-title"
            className={`form-control tw-h-11 ${errors.comingSoonTitle ? 'is-invalid' : ''}`}
            value={comingSoonTitle}
            onChange={(event) => {
              setComingSoonTitle(event.target.value);
              if (errors.comingSoonTitle) {
                setErrors((prev) => ({ ...prev, comingSoonTitle: undefined }));
              }
            }}
            placeholder="We're Coming Soon to {city}!"
          />
          {errors.comingSoonTitle && (
            <div className="invalid-feedback">{errors.comingSoonTitle}</div>
          )}
        </div>

        <div>
          <label htmlFor="loc-cs-msg" className="form-label tw-text-sm tw-font-medium">
            Coming Soon customer message <span className="tw-text-[var(--c-danger-ink)]">*</span>
          </label>
          <textarea
            id="loc-cs-msg"
            rows={3}
            className={`form-control ${errors.comingSoonMessage ? 'is-invalid' : ''}`}
            value={comingSoonMessage}
            onChange={(event) => {
              setComingSoonMessage(event.target.value);
              if (errors.comingSoonMessage) {
                setErrors((prev) => ({ ...prev, comingSoonMessage: undefined }));
              }
            }}
          />
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            Dynamic variables: <span className="tw-font-mono">{'{city}'}</span>,{' '}
            <span className="tw-font-mono">{'{state}'}</span>,{' '}
            <span className="tw-font-mono">{'{country}'}</span>,{' '}
            <span className="tw-font-mono">{'{location}'}</span>,{' '}
            <span className="tw-font-mono">{'{pin}'}</span>.
          </div>
          {errors.comingSoonMessage && (
            <div className="invalid-feedback tw-block">{errors.comingSoonMessage}</div>
          )}
        </div>

        <div className="tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2">
          <div className="form-check form-switch tw-flex tw-items-center tw-gap-2 tw-m-0">
            <input
              id="loc-rule-waitlist"
              type="checkbox"
              className="form-check-input"
              checked={collectWaitlist}
              onChange={(event) => setCollectWaitlist(event.target.checked)}
            />
            <label htmlFor="loc-rule-waitlist" className="form-check-label tw-text-sm">
              Show &ldquo;Notify Me&rdquo; waitlist form
            </label>
          </div>

          <div>
            <label htmlFor="loc-wl-cta" className="form-label tw-text-xs tw-font-medium">
              Waitlist button label
            </label>
            <input
              id="loc-wl-cta"
              className="form-control tw-h-10"
              value={waitlistCtaLabel}
              onChange={(event) => setWaitlistCtaLabel(event.target.value)}
            />
          </div>
        </div>

        <div>
          <Button variant="primary" type="submit" disabled={saving}>
            <Icon name="check" size={16} /> {saving ? 'Saving…' : 'Save Rules'}
          </Button>
        </div>
      </Card>

      <Card className="tw-flex tw-flex-col tw-gap-3 lg:tw-col-span-5">
        <div className="tw-text-xs tw-font-medium tw-text-muted">
          Live Storefront Coming Soon Preview (Example: Jaipur, India)
        </div>
        <div className="tw-rounded-xl tw-border tw-border-solid tw-border-[var(--c-warning-ink)]/30 tw-bg-[var(--c-warning-bg)] tw-p-5 tw-text-[var(--c-warning-ink)]">
          <div className="tw-text-base tw-font-semibold">{previewTitle}</div>
          <p className="tw-mt-2 tw-mb-0 tw-text-sm tw-leading-relaxed">{previewMessage}</p>
          {collectWaitlist && (
            <div className="tw-mt-4 tw-flex tw-gap-2">
              <input
                readOnly
                value=""
                placeholder="Email or WhatsApp number"
                aria-label="Preview waitlist input"
                className="form-control tw-h-10 tw-bg-card"
              />
              <span className="tw-inline-flex tw-h-10 tw-shrink-0 tw-items-center tw-rounded-md tw-bg-[var(--c-brand)] tw-px-3.5 tw-text-xs tw-font-medium tw-text-[var(--c-brand-contrast)]">
                {waitlistCtaLabel || 'Notify Me'}
              </span>
            </div>
          )}
        </div>
        <p className="tw-m-0 tw-text-xs tw-text-muted">
          When a shopper submits this waitlist form on a Product page or Checkout, their requested city appears in the table below so you can launch delivery there with one click.
        </p>
      </Card>
    </form>
  );
}

export default function LocationRulesPage() {
  const { data: result, error, reload } = useResource(
    getLocationRulesAndWaitlist,
    NO_PARAMS,
  );

  const waitlist = result?.waitlist ?? [];
  const rulesSettings = result?.settings;

  const [launchTarget, setLaunchTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const handleConfirmLaunch = async () => {
    if (!launchTarget || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await launchCityFromWaitlist(launchTarget.id);
      setNotice({
        tone: 'success',
        text: `Delivery is now LIVE in ${res.city.name}, ${res.country.name}! Shoppers there can place orders immediately.`,
      });
      setLaunchTarget(null);
      reload();
    } catch (launchError) {
      setNotice({ tone: 'error', text: launchError.message || 'Unable to launch city.' });
      setLaunchTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await deleteWaitlistEntry(deleteTarget.id);
      setNotice({ tone: 'success', text: 'Waitlist entry removed.' });
      setDeleteTarget(null);
      reload();
    } catch (delError) {
      setNotice({ tone: 'error', text: delError.message || 'Unable to remove entry.' });
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <header>
        <Breadcrumb
          items={[
            { label: 'Dashboard', to: '/ecommerce' },
            { label: 'Locations', to: '/ecommerce/locations/countries' },
            { label: 'Rules & Waitlist' },
          ]}
        />
        <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Serviceability Rules &amp; Waitlist</h1>
        <p className="tw-mt-1 tw-text-sm tw-text-muted">
          Customize your Coming Soon experience and launch delivery in cities requested by shoppers.
        </p>
      </header>

      {error ? (
        <LoadError message="Unable to load location rules." onRetry={reload} />
      ) : !rulesSettings ? (
        <LoadingBlock label="Loading location rules" className="tw-h-64" />
      ) : (
        <>
          <RulesForm
            key="location-rules-form"
            initialSettings={rulesSettings}
            onSaved={reload}
          />

          <Card>
            <div className="tw-mb-4 tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2">
              <div>
                <h2 className="tw-m-0 tw-text-base tw-font-semibold">
                  Customer Expansion Waitlist ({waitlist.length})
                </h2>
                <p className="tw-mt-1 tw-mb-0 tw-text-xs tw-text-muted">
                  Shoppers who tried ordering from an unserviceable location and asked to be notified.
                </p>
              </div>
            </div>

            {notice && (
              <div
                role={notice.tone === 'success' ? 'status' : 'alert'}
                className={`tw-mb-4 tw-flex tw-items-start tw-justify-between tw-gap-3 tw-rounded-lg tw-p-3 tw-text-sm ${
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

            {!waitlist.length ? (
              <div className="tw-py-10 tw-text-center tw-text-sm tw-text-muted">
                No location waitlist requests yet.
              </div>
            ) : (
              <div className="tw-overflow-x-auto">
                <table className="admin-table tw-w-full tw-min-w-[660px]">
                  <caption className="visually-hidden">Location waitlist requests</caption>
                  <thead>
                    <tr>
                      {['Requested Location', 'Customer Contact', 'Product Viewed', 'Status', 'Date', 'Operations'].map(
                        (heading) => (
                          <th
                            key={heading}
                            scope="col"
                            className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted"
                          >
                            {heading}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {waitlist.map((entry) => (
                      <tr key={entry.id}>
                        <td>
                          <div className="tw-font-medium">
                            {entry.city || entry.postalCode || 'Unknown area'}
                          </div>
                          <div className="tw-text-xs tw-text-muted">
                            {[entry.state, entry.country, entry.postalCode]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </td>
                        <td className="tw-text-sm">{entry.contact}</td>
                        <td className="tw-text-xs tw-text-muted">{entry.productName || 'Checkout'}</td>
                        <td>
                          <Pill tone={entry.status === 'launched' ? 'success' : 'warning'}>
                            {entry.status === 'launched' ? 'Launched' : 'Waiting'}
                          </Pill>
                        </td>
                        <td className="tw-whitespace-nowrap tw-text-xs tw-tabular-nums tw-text-muted">
                          {formatLocationDate(entry.requestedAt, storeSettings.locale)}
                        </td>
                        <td>
                          <div className="tw-flex tw-items-center tw-gap-2">
                            {entry.status !== 'launched' && (
                              <Button
                                variant="primary"
                                onClick={() => setLaunchTarget(entry)}
                              >
                                Launch City
                              </Button>
                            )}
                            <button
                              type="button"
                              aria-label="Delete waitlist request"
                              title="Remove request"
                              onClick={() => setDeleteTarget(entry)}
                              className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid tw-border-[var(--c-danger-ink)] tw-bg-transparent tw-text-[var(--c-danger-ink)] hover:tw-bg-[var(--c-danger-bg)]"
                            >
                              <Icon name="trash" size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      <ConfirmLocationModal
        show={Boolean(launchTarget)}
        title={launchTarget ? `Launch delivery in ${launchTarget.city}?` : 'Launch delivery?'}
        message={
          launchTarget
            ? `This will activate ${launchTarget.country}${launchTarget.state ? `, ${launchTarget.state}` : ''} and enable ${launchTarget.city} so shoppers there can immediately buy clothes.`
            : ''
        }
        confirmLabel="Enable Delivery Now"
        busy={busy}
        onConfirm={handleConfirmLaunch}
        onCancel={() => setLaunchTarget(null)}
      />

      <ConfirmLocationModal
        show={Boolean(deleteTarget)}
        title="Remove waitlist request?"
        message="Delete this customer location request from the waitlist log?"
        confirmLabel="Remove"
        danger
        busy={busy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
