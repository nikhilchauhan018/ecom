export const LOCATION_STATUS_LABELS = {
  active: 'Serviceable',
  coming_soon: 'Coming Soon',
};

export function locationStatusLabel(status) {
  return LOCATION_STATUS_LABELS[status] || 'Coming Soon';
}

export function locationStatusTone(status) {
  return status === 'active' ? 'success' : 'warning';
}

export function normalizeCode(value, maxLen = 6) {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, maxLen);
}

export function parsePinPatterns(raw) {
  const list = Array.isArray(raw) ? raw : String(raw || '').split(',');
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const clean = String(item || '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '');
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function matchesPinPattern(postalCode, patterns = []) {
  const input = String(postalCode || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!input || !patterns.length) return false;

  for (const rawPattern of patterns) {
    const pattern = String(rawPattern || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!pattern) continue;

    // Range pattern like 400001-400099
    if (pattern.includes('-')) {
      const [startStr, endStr] = pattern.split('-');
      const startNum = Number(startStr);
      const endNum = Number(endStr);
      const inputNum = Number(input);
      if (
        Number.isFinite(startNum) &&
        Number.isFinite(endNum) &&
        Number.isFinite(inputNum) &&
        /^\d+$/.test(input) &&
        inputNum >= startNum &&
        inputNum <= endNum
      ) {
        return true;
      }
    }

    // Wildcard suffix like 400* or direct prefix match (length >= 3)
    const cleanPrefix = pattern.endsWith('*') ? pattern.slice(0, -1) : pattern;
    if (cleanPrefix && input.startsWith(cleanPrefix)) {
      return true;
    }
  }
  return false;
}

export function interpolateComingSoon(template, vars = {}) {
  const fallbackPlace =
    [vars.city, vars.state, vars.country].filter(Boolean).join(', ') ||
    vars.postalCode ||
    'your location';
  return String(template || '')
    .replace(/\{city\}/gi, vars.city || vars.postalCode || vars.country || 'your area')
    .replace(/\{state\}/gi, vars.state || '')
    .replace(/\{country\}/gi, vars.country || 'your country')
    .replace(/\{postalCode\}|\{pin\}/gi, vars.postalCode || '')
    .replace(/\{location\}/gi, fallbackPlace)
    .replace(/\s+,/g, ',')
    .replace(/,\s*,/g, ',')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function normText(value) {
  return String(value || '').trim().toLowerCase();
}

/**
 * Evaluates whether a shopper's country/state/city/postalCode is currently deliverable
 * using dynamic admin-managed locations and rules. Zero hardcoded locations.
 */
export function checkLocationServiceability(config, query = {}) {
  const countries = config?.countries || [];
  const states = config?.states || [];
  const cities = config?.cities || [];
  const settings = config?.settings || {};

  const activeCountries = countries.filter((c) => c.status === 'active');
  const activeCountryIds = new Set(activeCountries.map((c) => c.id));
  const activeStates = states.filter(
    (s) => s.status === 'active' && activeCountryIds.has(s.countryId),
  );
  const activeStateIds = new Set(activeStates.map((s) => s.id));
  const activeCities = cities.filter(
    (city) =>
      city.status === 'active' &&
      activeCountryIds.has(city.countryId) &&
      activeStateIds.has(city.stateId),
  );

  const rawCountry = String(query.country || '').trim();
  const rawState = String(query.state || '').trim();
  const rawCity = String(query.city || '').trim();
  const rawPostal = String(query.postalCode || '').trim();

  const matchedCountry = countries.find(
    (c) =>
      normText(c.code) === normText(rawCountry) ||
      normText(c.name) === normText(rawCountry) ||
      c.id === rawCountry,
  );

  const countryLabel = matchedCountry?.name || rawCountry || '';

  const buildComingSoon = (reason, matchedStateObj = null, matchedCityObj = null) => {
    const vars = {
      city: matchedCityObj?.name || rawCity,
      state: matchedStateObj?.name || rawState,
      country: countryLabel,
      postalCode: rawPostal,
    };
    return {
      serviceable: false,
      reason,
      enforced: Boolean(settings.enforceServiceability),
      country: matchedCountry || null,
      state: matchedStateObj || null,
      city: matchedCityObj || null,
      codAvailable: false,
      deliveryDays: '',
      shippingFee: null,
      comingSoonTitle: interpolateComingSoon(
        settings.comingSoonTitle || "We're Coming Soon to {city}!",
        vars,
      ),
      comingSoonMessage: interpolateComingSoon(
        settings.comingSoonMessage ||
          "We currently don't deliver to {location} yet. Leave your email or phone and we'll notify you as soon as we launch in your area.",
        vars,
      ),
      collectWaitlist: settings.collectWaitlist !== false,
      waitlistCtaLabel: settings.waitlistCtaLabel || 'Notify Me When Available',
      availableCountries: activeCountries.map((c) => ({ id: c.id, code: c.code, name: c.name })),
      availableCities: activeCities.slice(0, 8).map((c) => {
        const cCountry = countries.find((co) => co.id === c.countryId);
        return { id: c.id, name: c.name, countryCode: cCountry?.code || '', countryName: cCountry?.name || '' };
      }),
    };
  };

  if (settings.enforceServiceability === false) {
    return {
      serviceable: true,
      reason: 'gate_disabled',
      enforced: false,
      country: matchedCountry || null,
      state: null,
      city: null,
      codAvailable: true,
      deliveryDays: '3-6 business days',
      shippingFee: 0,
      comingSoonTitle: '',
      comingSoonMessage: '',
      collectWaitlist: false,
      waitlistCtaLabel: '',
      availableCountries: activeCountries,
      availableCities: activeCities,
    };
  }

  // If user only typed a postal code without picking a country, try matching across active cities first
  if (!matchedCountry && rawPostal) {
    const pinMatchedCity = activeCities.find((city) =>
      matchesPinPattern(rawPostal, city.pinPatterns),
    );
    if (pinMatchedCity) {
      const cObj = countries.find((c) => c.id === pinMatchedCity.countryId) || null;
      const sObj = states.find((s) => s.id === pinMatchedCity.stateId) || null;
      return {
        serviceable: true,
        reason: 'pin_matched',
        enforced: true,
        country: cObj,
        state: sObj,
        city: pinMatchedCity,
        codAvailable: Boolean(pinMatchedCity.codAvailable),
        deliveryDays: pinMatchedCity.deliveryDays || '3-5 business days',
        shippingFee: Number(pinMatchedCity.shippingFee) || 0,
        comingSoonTitle: '',
        comingSoonMessage: '',
        collectWaitlist: false,
        waitlistCtaLabel: '',
        availableCountries: activeCountries,
        availableCities: activeCities,
      };
    }
    return buildComingSoon('postal_unavailable');
  }

  if (!matchedCountry || matchedCountry.status !== 'active') {
    return buildComingSoon('country_unavailable');
  }

  const countryStates = states.filter((s) => s.countryId === matchedCountry.id);
  const countryCities = cities.filter((c) => c.countryId === matchedCountry.id);

  // Try matching city by postal code first within this country
  let matchedCity = null;
  if (rawPostal) {
    matchedCity = countryCities.find((city) => matchesPinPattern(rawPostal, city.pinPatterns));
  }

  // Then try matching by city name
  if (!matchedCity && rawCity) {
    const qCity = normText(rawCity);
    matchedCity = countryCities.find((city) => normText(city.name) === qCity);
  }

  // Match state if provided or derived from matchedCity
  let matchedState = matchedCity
    ? countryStates.find((s) => s.id === matchedCity.stateId) || null
    : null;
  if (!matchedState && rawState) {
    const qState = normText(rawState);
    matchedState =
      countryStates.find((s) => normText(s.name) === qState || normText(s.code) === qState) || null;
  }

  if (matchedState && matchedState.status !== 'active') {
    return buildComingSoon('state_unavailable', matchedState, matchedCity);
  }

  if (!matchedCity) {
    return buildComingSoon('city_unavailable', matchedState, null);
  }

  if (matchedCity.status !== 'active') {
    return buildComingSoon('city_coming_soon', matchedState, matchedCity);
  }

  return {
    serviceable: true,
    reason: 'serviceable',
    enforced: true,
    country: matchedCountry,
    state: matchedState,
    city: matchedCity,
    codAvailable: Boolean(matchedCity.codAvailable),
    deliveryDays: matchedCity.deliveryDays || '3-5 business days',
    shippingFee: Number(matchedCity.shippingFee) || 0,
    comingSoonTitle: '',
    comingSoonMessage: '',
    collectWaitlist: false,
    waitlistCtaLabel: '',
    availableCountries: activeCountries,
    availableCities: activeCities,
  };
}

export function summarizeLocations(config) {
  const countries = config?.countries || [];
  const states = config?.states || [];
  const cities = config?.cities || [];
  const waitlist = config?.waitlist || [];

  const activeCountries = countries.filter((c) => c.status === 'active').length;
  const activeCountryIds = new Set(countries.filter((c) => c.status === 'active').map((c) => c.id));
  const activeStates = states.filter(
    (s) => s.status === 'active' && activeCountryIds.has(s.countryId),
  ).length;
  const activeStateIds = new Set(
    states
      .filter((s) => s.status === 'active' && activeCountryIds.has(s.countryId))
      .map((s) => s.id),
  );
  const activeCities = cities.filter(
    (c) =>
      c.status === 'active' && activeCountryIds.has(c.countryId) && activeStateIds.has(c.stateId),
  ).length;
  const codCities = cities.filter(
    (c) =>
      c.status === 'active' &&
      c.codAvailable &&
      activeCountryIds.has(c.countryId) &&
      activeStateIds.has(c.stateId),
  ).length;
  const pendingWaitlist = waitlist.filter((w) => w.status === 'waiting').length;

  return {
    totalCountries: countries.length,
    activeCountries,
    totalStates: states.length,
    activeStates,
    totalCities: cities.length,
    activeCities,
    codCities,
    pendingWaitlist,
    totalWaitlist: waitlist.length,
  };
}

export function validateCountryForm(values) {
  const errors = {};
  const name = String(values.name || '').trim();
  const rawCode = String(values.code || '').trim().toUpperCase();
  if (!name) errors.name = 'Country name is required.';
  if (!/^[A-Z]{2}$/.test(rawCode)) errors.code = 'Enter a 2-letter ISO code (e.g., IN, US, AE).';
  if (!String(values.phoneCode || '').trim()) errors.phoneCode = 'Phone dial code is required (e.g., +91).';
  return errors;
}

export function validateStateForm(values) {
  const errors = {};
  if (!values.countryId) errors.countryId = 'Select a country.';
  if (!String(values.name || '').trim()) errors.name = 'State or region name is required.';
  if (!normalizeCode(values.code, 6)) errors.code = 'State code is required (e.g., MH, DL).';
  return errors;
}

export function validateCityForm(values) {
  const errors = {};
  if (!values.countryId) errors.countryId = 'Select a country.';
  if (!values.stateId) errors.stateId = 'Select a state.';
  if (!String(values.name || '').trim()) errors.name = 'City name is required.';
  if (!String(values.deliveryDays || '').trim()) {
    errors.deliveryDays = 'Enter estimated delivery time (e.g., 2-4 business days).';
  }
  const fee = Number(values.shippingFee);
  if (!Number.isFinite(fee) || fee < 0) {
    errors.shippingFee = 'Shipping fee must be 0 or greater.';
  }
  return errors;
}

export function validateLocationSettings(values) {
  const errors = {};
  if (!String(values.comingSoonTitle || '').trim()) {
    errors.comingSoonTitle = 'Coming Soon headline is required.';
  }
  if (!String(values.comingSoonMessage || '').trim()) {
    errors.comingSoonMessage = 'Coming Soon customer message is required.';
  }
  return errors;
}

export function formatLocationDate(iso, locale = 'en-US') {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}
