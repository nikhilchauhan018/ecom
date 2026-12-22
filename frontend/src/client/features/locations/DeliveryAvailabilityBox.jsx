import React, { useState } from 'react';
import { addLocationWaitlistRequest } from '../../../admin/services/api/locations';
import { useCustomerDeliveryLocation } from '../../hooks/useLocationServiceability';
import { useGeolocationDetect } from './useGeolocationDetect';

export function ComingSoonNoticeCard({
  verdict,
  locationInput = {},
  productName = '',
  onPickAvailableCity,
}) {
  const [contact, setContact] = useState('');
  const [website, setWebsite] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  if (!verdict || verdict.serviceable) return null;

  const handleWaitlistSubmit = async (event) => {
    event.preventDefault();
    const clean = contact.trim();
    if (clean.length < 5) {
      setError('Enter a valid email address or phone number.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await addLocationWaitlistRequest({
        contact: clean,
        country: verdict.country?.name || locationInput.countryName || locationInput.country || '',
        countryCode: verdict.country?.code || locationInput.country || '',
        state: verdict.state?.name || locationInput.state || '',
        city: verdict.city?.name || locationInput.city || '',
        postalCode: locationInput.postalCode || '',
        productName,
        website,
      });
      setSubmitted(true);
      setContact('');
    } catch (err) {
      setError(err?.message || 'Unable to save your request right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="status"
      className="tw-rounded-xl tw-border tw-border-solid tw-border-[#f0c78a] tw-bg-[#fff9ef] tw-p-4 tw-text-[#6b4200]"
    >
      <div className="tw-text-sm tw-font-semibold">{verdict.comingSoonTitle}</div>
      <p className="tw-mt-1.5 tw-mb-0 tw-text-xs tw-leading-relaxed">
        {verdict.comingSoonMessage}
      </p>

      {verdict.collectWaitlist && (
        <div className="tw-mt-3">
          {submitted ? (
            <div className="tw-rounded-lg tw-bg-[#eef9f1] tw-px-3 tw-py-2 tw-text-xs tw-font-medium tw-text-[#176335]">
              Thanks! You&apos;re on our priority list — we&apos;ll notify you as soon as delivery
              opens here.
            </div>
          ) : (
            <form
              onSubmit={handleWaitlistSubmit}
              className="tw-flex tw-flex-wrap tw-gap-2"
              noValidate
            >
              {/* Hidden honeypot field */}
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
                aria-hidden="true"
                className="tw-hidden"
              />
              <input
                type="text"
                value={contact}
                onChange={(event) => {
                  setContact(event.target.value);
                  if (error) setError('');
                }}
                placeholder="Your email or phone number"
                aria-label="Email or phone for launch notification"
                disabled={submitting}
                className="tw-h-9 tw-min-w-[180px] tw-flex-1 tw-rounded-lg tw-border tw-border-solid tw-border-[#e0c79f] tw-bg-white tw-px-3 tw-text-xs tw-text-[#1f2937] focus:tw-outline-none"
              />
              <button
                type="submit"
                disabled={submitting}
                className="tw-h-9 tw-shrink-0 tw-rounded-lg tw-border-0 tw-bg-[#1f2937] tw-px-3.5 tw-text-xs tw-font-medium tw-text-white hover:tw-opacity-90 disabled:tw-opacity-60"
              >
                {submitting ? 'Saving...' : verdict.waitlistCtaLabel || 'Notify Me'}
              </button>
              {error && (
                <div className="tw-w-full tw-text-[11px] tw-font-medium tw-text-[#b42318]">
                  {error}
                </div>
              )}
            </form>
          )}
        </div>
      )}

      {verdict.availableCities?.length > 0 && (
        <div className="tw-mt-3 tw-border-t tw-border-solid tw-border-[#f0d8b2] tw-pt-2.5">
          <div className="tw-text-[11px] tw-font-medium">Currently delivering to:</div>
          <div className="tw-mt-1.5 tw-flex tw-flex-wrap tw-gap-1.5">
            {verdict.availableCities.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onPickAvailableCity?.(item)}
                className="tw-rounded-md tw-border tw-border-solid tw-border-[#e5cfa9] tw-bg-white tw-px-2.5 tw-py-1 tw-text-[11px] tw-font-medium tw-text-[#4b3106] hover:tw-bg-[#fdf3e1]"
              >
                {item.name}
                {item.countryCode ? `, ${item.countryCode}` : ''}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function DeliveryAvailabilityBox({ productName = '' }) {
  const { config, hasConfiguredLocations, savedLocation, verdict, setLocation } =
    useCustomerDeliveryLocation();
  const {
    detecting,
    error: gpsError,
    clearError: clearGpsError,
    detectCurrentLocation,
  } = useGeolocationDetect();

  const countries = config.countries || [];
  const defaultCountryCode =
    savedLocation?.country ||
    countries.find((c) => c.status === 'active')?.code ||
    countries[0]?.code ||
    '';

  const [country, setCountry] = useState('');
  const [cityOrPin, setCityOrPin] = useState(null);
  const [inputError, setInputError] = useState('');

  const effectiveCountry = country || defaultCountryCode;
  const effectiveCityOrPin =
    cityOrPin !== null ? cityOrPin : savedLocation?.city || savedLocation?.postalCode || '';

  if (config.settings?.showProductChecker === false) {
    return null;
  }

  const selectedCountryObj = countries.find((c) => c.code === effectiveCountry);
  const suggestedCities = selectedCountryObj
    ? (config.cities || []).filter(
        (c) => c.countryId === selectedCountryObj.id && c.status === 'active',
      )
    : [];

  const handleCheck = (event) => {
    event.preventDefault();
    clearGpsError();
    const trimmed = effectiveCityOrPin.trim();
    if (!trimmed && !effectiveCountry) {
      setInputError('Enter your city or PIN / ZIP code to check delivery.');
      return;
    }
    setInputError('');
    const looksLikePostal = /^\d{4,10}$/.test(trimmed.replace(/\s+/g, ''));
    setLocation({
      country: effectiveCountry,
      countryName: selectedCountryObj?.name || '',
      state: '',
      city: looksLikePostal ? '' : trimmed,
      postalCode: looksLikePostal ? trimmed : '',
      source: 'manual',
    });
  };

  const handleUseCurrentLocation = async () => {
    setInputError('');
    const res = await detectCurrentLocation();
    if (res?.location) {
      if (res.location.country) setCountry(res.location.country);
      setCityOrPin(res.location.city || res.location.postalCode || '');
    }
  };

  const handlePickCity = (cityObj) => {
    clearGpsError();
    const nextCode = cityObj.countryCode || effectiveCountry;
    setCountry(nextCode);
    setCityOrPin(cityObj.name);
    setInputError('');
    setLocation({
      country: nextCode,
      countryName: cityObj.countryName || '',
      state: '',
      city: cityObj.name,
      postalCode: '',
      source: 'manual',
    });
  };

  const savedLabel = savedLocation
    ? [savedLocation.city, savedLocation.postalCode, savedLocation.countryName || savedLocation.country]
        .filter(Boolean)
        .join(', ')
    : '';

  return (
    <div className="tw-my-4 tw-rounded-xl tw-border tw-border-solid tw-border-[var(--c-hair)] tw-bg-[var(--c-card)] tw-p-3.5">
      <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2">
        <strong className="tw-text-xs tw-font-semibold tw-text-[var(--c-ink)]">
          Check Delivery Availability
        </strong>
        <div className="tw-flex tw-items-center tw-gap-3">
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={detecting}
            className="tw-inline-flex tw-items-center tw-gap-1 tw-border-0 tw-bg-transparent tw-p-0 tw-text-[11px] tw-font-semibold tw-text-[var(--brand)] hover:tw-underline disabled:tw-opacity-60"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
            </svg>
            {detecting ? 'Detecting location...' : 'Use current location'}
          </button>
          {savedLocation && (
            <button
              type="button"
              onClick={() => {
                setCityOrPin('');
                clearGpsError();
                setLocation(null);
              }}
              className="tw-border-0 tw-bg-transparent tw-p-0 tw-text-[11px] tw-text-[var(--c-muted)] tw-underline"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <form onSubmit={handleCheck} className="tw-mt-2.5 tw-flex tw-flex-wrap tw-gap-2" noValidate>
        {countries.length > 0 && (
          <select
            aria-label="Delivery country"
            value={effectiveCountry}
            onChange={(event) => {
              setCountry(event.target.value);
              setInputError('');
            }}
            className="tw-h-9 tw-rounded-lg tw-border tw-border-solid tw-border-[var(--c-hair)] tw-bg-white tw-px-2.5 tw-text-xs tw-text-[var(--c-ink)]"
          >
            {countries.map((c) => (
              <option key={c.id} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        )}

        <input
          type="text"
          list="sf-delivery-city-suggestions"
          value={effectiveCityOrPin}
          onChange={(event) => {
            setCityOrPin(event.target.value);
            if (inputError) setInputError('');
          }}
          placeholder="Enter city or PIN / ZIP code"
          aria-label="Delivery city or postal code"
          className="tw-h-9 tw-min-w-[160px] tw-flex-1 tw-rounded-lg tw-border tw-border-solid tw-border-[var(--c-hair)] tw-bg-white tw-px-3 tw-text-xs tw-text-[var(--c-ink)]"
        />
        <datalist id="sf-delivery-city-suggestions">
          {suggestedCities.map((c) => (
            <option key={c.id} value={c.name} />
          ))}
        </datalist>

        <button
          type="submit"
          className="tw-h-9 tw-shrink-0 tw-rounded-lg tw-border-0 tw-bg-[var(--brand)] tw-px-3.5 tw-text-xs tw-font-medium tw-text-[var(--brand-contrast)]"
        >
          Check
        </button>
      </form>

      {(inputError || gpsError) && (
        <p role="alert" className="tw-mt-2 tw-mb-0 tw-text-xs tw-text-[#b42318]">
          {inputError || gpsError}
        </p>
      )}

      {verdict && verdict.serviceable && (
        <div
          role="status"
          className="tw-mt-3 tw-rounded-lg tw-bg-[#eef9f1] tw-px-3 tw-py-2 tw-text-xs tw-text-[#176335]"
        >
          <strong>
            Deliverable{verdict.city ? ` to ${verdict.city.name}` : ''}
            {savedLocation?.postalCode ? ` (${savedLocation.postalCode})` : ''}
            {verdict.country ? `, ${verdict.country.name}` : ''}
          </strong>
          <div className="tw-mt-0.5">
            Estimated delivery: {verdict.deliveryDays} ·{' '}
            {verdict.codAvailable ? 'Cash on Delivery available' : 'Prepaid orders only'}
          </div>
        </div>
      )}

      {verdict && !verdict.serviceable && (
        <div className="tw-mt-3">
          <ComingSoonNoticeCard
            verdict={verdict}
            locationInput={savedLocation || { country: effectiveCountry, city: effectiveCityOrPin }}
            productName={productName}
            onPickAvailableCity={handlePickCity}
          />
        </div>
      )}

      {!verdict && savedLocation && !hasConfiguredLocations && savedLabel && (
        <div
          role="status"
          className="tw-mt-3 tw-rounded-lg tw-bg-[#eef9f1] tw-px-3 tw-py-2 tw-text-xs tw-text-[#176335]"
        >
          <strong>Delivering to {savedLabel}</strong>
          <div className="tw-mt-0.5">Standard shipping · 3–5 business days</div>
        </div>
      )}
    </div>
  );
}

export default DeliveryAvailabilityBox;
