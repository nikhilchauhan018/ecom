import React, { useEffect, useMemo, useState } from 'react';
import { useCustomerDeliveryLocation } from '../../hooks/useLocationServiceability';
import { ComingSoonNoticeCard } from './DeliveryAvailabilityBox';
import { useGeolocationDetect } from './useGeolocationDetect';

function MapPinIcon({ size = 15, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function LocateIcon({ size = 15, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
      <circle cx="12" cy="12" r="7" strokeOpacity="0.45" />
    </svg>
  );
}

function ChevronRightIcon({ size = 14, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

function CloseIcon({ size = 18 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

/**
 * Flipkart-style Storefront Delivery Location Bar & Picker Modal.
 * Visible across both mobile and desktop at the top of the storefront,
 * supporting real GPS detection ("Use my current location") and manual City/PIN selection.
 */
export function StorefrontLocationBar() {
  const { config, hasConfiguredLocations, savedLocation, verdict, setLocation } =
    useCustomerDeliveryLocation();
  const {
    detecting,
    error: gpsError,
    clearError: clearGpsError,
    detectCurrentLocation,
  } = useGeolocationDetect();

  const [modalOpen, setModalOpen] = useState(false);

  const countries = useMemo(() => config.countries || [], [config.countries]);
  const defaultCountryCode =
    savedLocation?.country ||
    countries.find((c) => c.status === 'active')?.code ||
    countries[0]?.code ||
    '';

  const [country, setCountry] = useState('');
  const [cityOrPin, setCityOrPin] = useState(
    savedLocation?.city || savedLocation?.postalCode || '',
  );
  const [formError, setFormError] = useState('');
  const effectiveCountry = country || defaultCountryCode;

  useEffect(() => {
    if (!modalOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const activeCities = useMemo(() => {
    const activeCountryIds = new Set(
      countries.filter((c) => c.status === 'active').map((c) => c.id),
    );
    const activeStateIds = new Set(
      (config.states || [])
        .filter((s) => s.status === 'active' && activeCountryIds.has(s.countryId))
        .map((s) => s.id),
    );
    const countryById = new Map(countries.map((c) => [c.id, c]));
    return (config.cities || [])
      .filter(
        (ct) =>
          ct.status === 'active' &&
          activeCountryIds.has(ct.countryId) &&
          activeStateIds.has(ct.stateId),
      )
      .slice(0, 8)
      .map((ct) => {
        const co = countryById.get(ct.countryId);
        return {
          id: ct.id,
          name: ct.name,
          countryCode: co?.code || '',
          countryName: co?.name || '',
        };
      });
  }, [config.cities, config.states, countries]);

  const openModal = () => {
    setFormError('');
    clearGpsError();
    if (savedLocation) {
      if (savedLocation.country) setCountry(savedLocation.country);
      setCityOrPin(savedLocation.city || savedLocation.postalCode || '');
    } else if (defaultCountryCode) {
      setCountry(defaultCountryCode);
    }
    setModalOpen(true);
  };

  const handleUseCurrentLocation = async ({ keepModalOpen = true } = {}) => {
    setFormError('');
    const result = await detectCurrentLocation();
    if (result?.location) {
      if (result.location.country) setCountry(result.location.country);
      setCityOrPin(result.location.city || result.location.postalCode || '');
      if (keepModalOpen && !modalOpen) {
        setModalOpen(true);
      }
    } else if (!modalOpen) {
      setModalOpen(true);
    }
  };

  const handleManualSubmit = (event) => {
    event.preventDefault();
    clearGpsError();
    const trimmed = cityOrPin.trim();
    if (!trimmed) {
      setFormError('Please enter your city name or PIN / ZIP code.');
      return;
    }
    setFormError('');
    const looksLikePostal = /^\d{4,10}$/.test(trimmed.replace(/\s+/g, ''));
    const countryObj = countries.find((c) => c.code === effectiveCountry);
    setLocation({
      country: effectiveCountry || countryObj?.code || '',
      countryName: countryObj?.name || '',
      state: '',
      city: looksLikePostal ? '' : trimmed,
      postalCode: looksLikePostal ? trimmed : '',
      source: 'manual',
    });
  };

  const handlePickCity = (cityObj) => {
    clearGpsError();
    setFormError('');
    const nextCode = cityObj.countryCode || effectiveCountry;
    setCountry(nextCode);
    setCityOrPin(cityObj.name);
    setLocation({
      country: nextCode,
      countryName: cityObj.countryName || '',
      state: '',
      city: cityObj.name,
      postalCode: '',
      source: 'manual',
    });
  };

  const shortLocationLabel = savedLocation
    ? [
        verdict?.city?.name || savedLocation.city,
        savedLocation.postalCode,
      ]
        .filter(Boolean)
        .join(' - ') ||
      savedLocation.countryName ||
      savedLocation.country
    : '';

  return (
    <>
      <div className="tw-w-full tw-border-b tw-border-solid tw-border-[var(--c-hair)] tw-bg-[var(--c-card)]">
        <div className="tw-mx-auto tw-flex tw-max-w-7xl tw-items-center tw-justify-between tw-gap-3 tw-px-4 tw-py-2 lg:tw-px-8">
          <button
            type="button"
            onClick={openModal}
            className="tw-flex tw-min-w-0 tw-items-center tw-gap-2 tw-border-0 tw-bg-transparent tw-p-0 tw-text-left focus:tw-outline-none"
            aria-label="Select delivery location"
          >
            <span
              className={`tw-flex tw-h-6 tw-w-6 tw-shrink-0 tw-items-center tw-justify-center tw-rounded-full ${
                verdict?.serviceable
                  ? 'tw-bg-[#e6f6ec] tw-text-[#157347]'
                  : verdict && !verdict.serviceable
                    ? 'tw-bg-[#fff3db] tw-text-[#9a5b00]'
                    : 'tw-bg-[var(--c-page)] tw-text-[var(--c-ink)]'
              }`}
            >
              <MapPinIcon size={13} />
            </span>

            {!savedLocation ? (
              <span className="tw-flex tw-min-w-0 tw-flex-wrap tw-items-center tw-gap-x-1.5 tw-text-xs">
                <span className="tw-font-semibold tw-text-[var(--c-ink)]">Location not set</span>
                <span className="tw-inline-flex tw-items-center tw-gap-0.5 tw-font-semibold tw-text-[var(--brand)] hover:tw-underline">
                  Select delivery location
                  <ChevronRightIcon size={13} />
                </span>
              </span>
            ) : verdict?.serviceable ? (
              <span className="tw-flex tw-min-w-0 tw-flex-wrap tw-items-center tw-gap-x-1.5 tw-text-xs">
                <span className="tw-text-[var(--c-muted)]">Deliver to</span>
                <span className="tw-truncate tw-font-semibold tw-text-[var(--c-ink)]">
                  {shortLocationLabel}
                </span>
                {verdict.deliveryDays && (
                  <span className="tw-hidden sm:tw-inline tw-text-[var(--c-muted)]">
                    · {verdict.deliveryDays}
                  </span>
                )}
                <span className="tw-inline-flex tw-items-center tw-gap-0.5 tw-font-semibold tw-text-[var(--brand)] hover:tw-underline">
                  Change
                  <ChevronRightIcon size={13} />
                </span>
              </span>
            ) : verdict && !verdict.serviceable ? (
              <span className="tw-flex tw-min-w-0 tw-flex-wrap tw-items-center tw-gap-x-1.5 tw-text-xs">
                <span className="tw-font-semibold tw-text-[#9a5b00]">
                  Coming soon to {shortLocationLabel}
                </span>
                <span className="tw-inline-flex tw-items-center tw-gap-0.5 tw-font-semibold tw-text-[var(--brand)] hover:tw-underline">
                  Change
                  <ChevronRightIcon size={13} />
                </span>
              </span>
            ) : (
              <span className="tw-flex tw-min-w-0 tw-flex-wrap tw-items-center tw-gap-x-1.5 tw-text-xs">
                <span className="tw-text-[var(--c-muted)]">Deliver to</span>
                <span className="tw-truncate tw-font-semibold tw-text-[var(--c-ink)]">
                  {shortLocationLabel}
                </span>
                <span className="tw-inline-flex tw-items-center tw-gap-0.5 tw-font-semibold tw-text-[var(--brand)] hover:tw-underline">
                  Change
                  <ChevronRightIcon size={13} />
                </span>
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleUseCurrentLocation({ keepModalOpen: true })}
            disabled={detecting}
            className="tw-hidden sm:tw-inline-flex tw-shrink-0 tw-items-center tw-gap-1.5 tw-rounded-md tw-border tw-border-solid tw-border-[var(--c-hair)] tw-bg-[var(--c-page)] tw-px-2.5 tw-py-1 tw-text-[11px] tw-font-medium tw-text-[var(--c-ink)] hover:tw-border-[var(--brand)] hover:tw-text-[var(--brand)] disabled:tw-opacity-60"
          >
            <LocateIcon size={13} />
            {detecting ? 'Locating...' : 'Use current location'}
          </button>
        </div>
      </div>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sf-location-picker-title"
          className="tw-fixed tw-inset-0 tw-z-50 tw-flex tw-items-end sm:tw-items-center tw-justify-center tw-bg-black/50 tw-p-0 sm:tw-p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) setModalOpen(false);
          }}
        >
          <div className="tw-w-full sm:tw-max-w-md tw-rounded-t-2xl sm:tw-rounded-2xl tw-bg-[var(--c-page)] tw-p-5 tw-shadow-2xl tw-max-h-[90vh] tw-overflow-y-auto">
            <div className="tw-flex tw-items-start tw-justify-between tw-gap-3">
              <div>
                <h2
                  id="sf-location-picker-title"
                  className="tw-m-0 tw-text-base tw-font-semibold tw-text-[var(--c-ink)]"
                >
                  Select Delivery Location
                </h2>
                <p className="tw-mt-1 tw-mb-0 tw-text-xs tw-text-[var(--c-muted)]">
                  See accurate delivery timelines and Cash on Delivery availability for your area.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close delivery location picker"
                className="tw-flex tw-h-8 tw-w-8 tw-shrink-0 tw-items-center tw-justify-center tw-rounded-full tw-border-0 tw-bg-[var(--c-card)] tw-text-[var(--c-ink)] hover:tw-opacity-80"
              >
                <CloseIcon size={16} />
              </button>
            </div>

            {/* Real GPS Current Location Button */}
            <button
              type="button"
              onClick={() => handleUseCurrentLocation({ keepModalOpen: true })}
              disabled={detecting}
              className="tw-mt-4 tw-flex tw-w-full tw-items-center tw-gap-3 tw-rounded-xl tw-border tw-border-solid tw-border-[var(--brand)] tw-bg-[var(--c-card)] tw-px-3.5 tw-py-3 tw-text-left tw-transition-colors hover:tw-opacity-95 disabled:tw-opacity-60"
            >
              <span className="tw-flex tw-h-9 tw-w-9 tw-shrink-0 tw-items-center tw-justify-center tw-rounded-full tw-bg-[var(--brand)] tw-text-[var(--brand-contrast)]">
                <LocateIcon size={17} />
              </span>
              <span className="tw-min-w-0 tw-flex-1">
                <span className="tw-block tw-text-xs tw-font-semibold tw-text-[var(--c-ink)]">
                  {detecting ? 'Detecting your current location...' : 'Use my current location'}
                </span>
                <span className="tw-mt-0.5 tw-block tw-text-[11px] tw-text-[var(--c-muted)]">
                  Uses browser GPS to detect your exact city &amp; PIN code
                </span>
              </span>
            </button>

            {gpsError && (
              <div
                role="alert"
                className="tw-mt-2.5 tw-rounded-lg tw-bg-[#fef3f2] tw-px-3 tw-py-2 tw-text-xs tw-text-[#b42318]"
              >
                {gpsError}
              </div>
            )}

            {/* Divider */}
            <div className="tw-my-4 tw-flex tw-items-center tw-gap-3">
              <div className="tw-h-px tw-flex-1 tw-bg-[var(--c-hair)]" />
              <span className="tw-text-[11px] tw-font-medium tw-uppercase tw-tracking-wide tw-text-[var(--c-muted)]">
                or enter manually
              </span>
              <div className="tw-h-px tw-flex-1 tw-bg-[var(--c-hair)]" />
            </div>

            {/* Manual Country + City / PIN Form */}
            <form onSubmit={handleManualSubmit} className="tw-space-y-2.5" noValidate>
              {countries.length > 0 && (
                <div>
                  <label
                    htmlFor="sf-loc-country"
                    className="tw-mb-1 tw-block tw-text-[11px] tw-font-medium tw-text-[var(--c-muted)]"
                  >
                    Country
                  </label>
                  <select
                    id="sf-loc-country"
                    value={effectiveCountry}
                    onChange={(event) => {
                      setCountry(event.target.value);
                      setFormError('');
                    }}
                    className="tw-h-10 tw-w-full tw-rounded-lg tw-border tw-border-solid tw-border-[var(--c-hair)] tw-bg-white tw-px-3 tw-text-xs tw-text-[var(--c-ink)]"
                  >
                    {countries.map((c) => (
                      <option key={c.id} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label
                  htmlFor="sf-loc-city-pin"
                  className="tw-mb-1 tw-block tw-text-[11px] tw-font-medium tw-text-[var(--c-muted)]"
                >
                  City or PIN / ZIP Code
                </label>
                <div className="tw-flex tw-gap-2">
                  <input
                    id="sf-loc-city-pin"
                    type="text"
                    value={cityOrPin}
                    onChange={(event) => {
                      setCityOrPin(event.target.value);
                      if (formError) setFormError('');
                    }}
                    placeholder="e.g., 400001 or Mumbai"
                    className="tw-h-10 tw-min-w-0 tw-flex-1 tw-rounded-lg tw-border tw-border-solid tw-border-[var(--c-hair)] tw-bg-white tw-px-3 tw-text-xs tw-text-[var(--c-ink)]"
                  />
                  <button
                    type="submit"
                    className="tw-h-10 tw-shrink-0 tw-rounded-lg tw-border-0 tw-bg-[var(--brand)] tw-px-4 tw-text-xs tw-font-semibold tw-text-[var(--brand-contrast)]"
                  >
                    Apply
                  </button>
                </div>
              </div>

              {formError && (
                <p role="alert" className="tw-m-0 tw-text-xs tw-text-[#b42318]">
                  {formError}
                </p>
              )}
            </form>

            {/* Quick-pick currently deliverable cities */}
            {activeCities.length > 0 && (
              <div className="tw-mt-4">
                <div className="tw-text-[11px] tw-font-medium tw-text-[var(--c-muted)]">
                  Popular serviceable cities
                </div>
                <div className="tw-mt-1.5 tw-flex tw-flex-wrap tw-gap-1.5">
                  {activeCities.map((ct) => (
                    <button
                      key={ct.id}
                      type="button"
                      onClick={() => handlePickCity(ct)}
                      className="tw-rounded-md tw-border tw-border-solid tw-border-[var(--c-hair)] tw-bg-[var(--c-card)] tw-px-2.5 tw-py-1 tw-text-[11px] tw-font-medium tw-text-[var(--c-ink)] hover:tw-border-[var(--brand)] hover:tw-text-[var(--brand)]"
                    >
                      {ct.name}
                      {ct.countryCode ? `, ${ct.countryCode}` : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Live Verdict Display */}
            {verdict && verdict.serviceable && (
              <div
                role="status"
                className="tw-mt-4 tw-rounded-xl tw-border tw-border-solid tw-border-[#b7e4c7] tw-bg-[#eef9f1] tw-p-3.5 tw-text-xs tw-text-[#176335]"
              >
                <div className="tw-font-semibold">
                  Deliverable to {verdict.city?.name || savedLocation?.city}
                  {savedLocation?.postalCode ? ` (${savedLocation.postalCode})` : ''}
                  {verdict.country ? `, ${verdict.country.name}` : ''}
                </div>
                <div className="tw-mt-1">
                  Estimated delivery: {verdict.deliveryDays} ·{' '}
                  {verdict.codAvailable ? 'Cash on Delivery available' : 'Prepaid orders only'}
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="tw-mt-3 tw-w-full tw-rounded-lg tw-border-0 tw-bg-[#176335] tw-py-2 tw-text-xs tw-font-semibold tw-text-white hover:tw-opacity-95"
                >
                  Continue Shopping
                </button>
              </div>
            )}

            {verdict && !verdict.serviceable && (
              <div className="tw-mt-4">
                <ComingSoonNoticeCard
                  verdict={verdict}
                  locationInput={savedLocation || { country: effectiveCountry, city: cityOrPin }}
                  onPickAvailableCity={handlePickCity}
                />
              </div>
            )}

            {!verdict && savedLocation && !hasConfiguredLocations && (
              <div
                role="status"
                className="tw-mt-4 tw-rounded-xl tw-border tw-border-solid tw-border-[#b7e4c7] tw-bg-[#eef9f1] tw-p-3.5 tw-text-xs tw-text-[#176335]"
              >
                <div className="tw-font-semibold">
                  Location set to {shortLocationLabel}
                </div>
                {savedLocation.displayName && (
                  <div className="tw-mt-1 tw-text-[11px] tw-opacity-90">
                    {savedLocation.displayName}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="tw-mt-3 tw-w-full tw-rounded-lg tw-border-0 tw-bg-[#176335] tw-py-2 tw-text-xs tw-font-semibold tw-text-white"
                >
                  Continue Shopping
                </button>
              </div>
            )}

            {savedLocation && (
              <div className="tw-mt-3 tw-text-right">
                <button
                  type="button"
                  onClick={() => {
                    setLocation(null);
                    setCityOrPin('');
                    clearGpsError();
                    setFormError('');
                  }}
                  className="tw-border-0 tw-bg-transparent tw-p-0 tw-text-[11px] tw-text-[var(--c-muted)] tw-underline"
                >
                  Clear saved location
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default StorefrontLocationBar;
