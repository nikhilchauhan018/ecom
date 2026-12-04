import { useState } from 'react';
import Card from '../../../components/ui/Card';
import { checkLocationServiceability } from '../locationUtils';

export default function ServiceabilityTesterCard({ config }) {
  const countries = config?.countries || [];
  const [country, setCountry] = useState(countries[0]?.code || '');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');

  const hasInput = Boolean(city.trim() || postalCode.trim() || country);
  const verdict = hasInput
    ? checkLocationServiceability(config, { country, city, postalCode })
    : null;

  return (
    <Card className="tw-flex tw-flex-col tw-gap-4">
      <div>
        <h2 className="tw-m-0 tw-text-base tw-font-semibold">Live Storefront Serviceability Tester</h2>
        <p className="tw-mt-1 tw-mb-0 tw-text-xs tw-text-muted">
          Test any Country, City, or PIN/ZIP code to see whether shoppers can buy or see your Coming Soon notice.
        </p>
      </div>

      <div className="tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-3">
        <select
          className="form-select tw-h-11"
          aria-label="Test country"
          value={country}
          onChange={(event) => setCountry(event.target.value)}
        >
          <option value="">Any / Detect by PIN</option>
          {countries.map((c) => (
            <option key={c.id} value={c.code}>
              {c.name} ({c.code}) {c.status !== 'active' ? '— Coming Soon' : ''}
            </option>
          ))}
        </select>

        <input
          className="form-control tw-h-11"
          value={city}
          onChange={(event) => setCity(event.target.value)}
          placeholder="City name (e.g., Mumbai, Jaipur)"
          aria-label="Test city name"
        />

        <input
          className="form-control tw-h-11 tw-font-mono"
          value={postalCode}
          onChange={(event) => setPostalCode(event.target.value)}
          placeholder="PIN / ZIP (e.g., 400050)"
          aria-label="Test postal code"
        />
      </div>

      {verdict && (
        <div
          className={`tw-rounded-lg tw-border tw-border-solid tw-p-4 tw-text-sm ${
            verdict.serviceable
              ? 'tw-border-[var(--c-success-ink)]/25 tw-bg-[var(--c-success-bg)] tw-text-[var(--c-success-ink)]'
              : 'tw-border-[var(--c-warning-ink)]/30 tw-bg-[var(--c-warning-bg)] tw-text-[var(--c-warning-ink)]'
          }`}
        >
          {verdict.serviceable ? (
            <div>
              <div className="tw-font-semibold">
                Deliverable{verdict.city ? ` — ${verdict.city.name}` : ''}
                {verdict.country ? `, ${verdict.country.name}` : ''}
              </div>
              <div className="tw-mt-1 tw-text-xs">
                ETA: {verdict.deliveryDays} ·{' '}
                {verdict.codAvailable ? 'Cash on Delivery allowed' : 'Prepaid only (COD disabled)'}{' '}
                · Shipping fee: {verdict.shippingFee > 0 ? verdict.shippingFee : 'Free'}
              </div>
            </div>
          ) : (
            <div>
              <div className="tw-font-semibold">{verdict.comingSoonTitle}</div>
              <div className="tw-mt-1 tw-text-xs tw-leading-relaxed">{verdict.comingSoonMessage}</div>
              <div className="tw-mt-2 tw-text-[11px] tw-opacity-80">
                Purchase &amp; checkout blocked for this location · Waitlist form{' '}
                {verdict.collectWaitlist ? 'enabled' : 'hidden'}
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
