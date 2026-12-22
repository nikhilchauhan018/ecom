import { buildQueryString, ecommerceRequest } from './ecommerceClient';
import {
  checkLocationServiceability,
  normalizeCode,
  parsePinPatterns,
} from '../../features/locations/locationUtils';

const ADMIN_LOCATIONS_PREFIX = '/api/admin/locations';
const PUBLIC_LOCATIONS_PREFIX = '/api/locations';

const adminLocationsRequest = (path, options = {}) =>
  ecommerceRequest(path, { ...options, prefix: ADMIN_LOCATIONS_PREFIX });

const publicLocationsRequest = (path, options = {}) =>
  ecommerceRequest(path, { ...options, prefix: PUBLIC_LOCATIONS_PREFIX, auth: false });

const DEFAULT_SETTINGS = {
  enforceServiceability: true,
  showProductChecker: true,
  blockCheckoutOutsideArea: true,
  enforceCityCodRule: true,
  comingSoonTitle: "We're Coming Soon to {city}!",
  comingSoonMessage:
    "We currently don't deliver to {location} yet. Leave your email or phone and we'll notify you as soon as we launch in your area.",
  collectWaitlist: true,
  waitlistCtaLabel: 'Notify Me When Available',
};

const listeners = new Set();

let snapshot = {
  loaded: false,
  countries: [],
  states: [],
  cities: [],
  settings: { ...DEFAULT_SETTINGS },
  waitlist: [],
};

let inflightConfigPromise = null;

function notifyListeners(nextConfig) {
  snapshot = {
    loaded: true,
    countries: (nextConfig?.countries || []).map((c) => ({ ...c })),
    states: (nextConfig?.states || []).map((s) => ({ ...s })),
    cities: (nextConfig?.cities || []).map((ct) => ({
      ...ct,
      pinPatterns: [...(ct.pinPatterns || [])],
    })),
    settings: { ...DEFAULT_SETTINGS, ...(nextConfig?.settings || {}) },
    waitlist: (nextConfig?.waitlist || []).map((w) => ({ ...w })),
  };
  for (const fn of listeners) fn();
}

export function subscribeLocations(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

export function getLocationsSnapshot() {
  return snapshot;
}

export async function fetchPublicLocationConfig({ force = false } = {}) {
  if (!force && snapshot.loaded) return snapshot;
  if (!force && inflightConfigPromise) return inflightConfigPromise;

  const task = publicLocationsRequest('/config')
    .then((data) => {
      notifyListeners(data);
      return snapshot;
    })
    .finally(() => {
      if (inflightConfigPromise === task) inflightConfigPromise = null;
    });

  inflightConfigPromise = task;
  return task;
}

function refreshPublicConfigInBackground() {
  fetchPublicLocationConfig({ force: true }).catch(() => {
    // Non-blocking refresh for storefront hooks when admin updates locations
  });
}

export function evaluateStorefrontLocation(query) {
  return checkLocationServiceability(snapshot, query);
}

export async function checkPublicLocationServiceability(query = {}) {
  return publicLocationsRequest('/check', {
    method: 'POST',
    body: {
      country: String(query.country || '').trim(),
      state: String(query.state || '').trim(),
      city: String(query.city || '').trim(),
      postalCode: String(query.postalCode || '').trim(),
    },
  });
}

export async function reverseGeocodeLocation({ lat, lng }) {
  return publicLocationsRequest('/reverse-geocode', {
    method: 'POST',
    body: { lat: Number(lat), lng: Number(lng) },
  });
}

// ---------------------------------------------------------------------------
// Admin Countries API
// ---------------------------------------------------------------------------

export async function listCountries({ search = '', status = '' } = {}) {
  const qs = buildQueryString({ search, status });
  return adminLocationsRequest(`/countries${qs}`);
}

export async function saveCountry(payload, id = '') {
  const body = {
    name: String(payload.name || '').trim(),
    code: normalizeCode(payload.code, 2),
    phoneCode: String(payload.phoneCode || '').trim(),
    currency: normalizeCode(payload.currency || 'INR', 4) || 'INR',
    status: payload.status === 'active' ? 'active' : 'coming_soon',
  };
  const res = id
    ? await adminLocationsRequest(`/countries/${encodeURIComponent(String(id))}`, {
        method: 'PATCH',
        body,
      })
    : await adminLocationsRequest('/countries', {
        method: 'POST',
        body,
      });
  refreshPublicConfigInBackground();
  return res;
}

export async function toggleCountryStatus(id) {
  const res = await adminLocationsRequest(
    `/countries/${encodeURIComponent(String(id))}/toggle`,
    { method: 'POST' },
  );
  refreshPublicConfigInBackground();
  return res;
}

export async function deleteCountry(id) {
  const res = await adminLocationsRequest(`/countries/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
  refreshPublicConfigInBackground();
  return res;
}

// ---------------------------------------------------------------------------
// Admin States API
// ---------------------------------------------------------------------------

export async function listStates({ search = '', countryId = '', status = '' } = {}) {
  const qs = buildQueryString({ search, countryId, status });
  return adminLocationsRequest(`/states${qs}`);
}

export async function saveState(payload, id = '') {
  const body = {
    countryId: String(payload.countryId || '').trim(),
    name: String(payload.name || '').trim(),
    code: normalizeCode(payload.code, 6),
    status: payload.status === 'active' ? 'active' : 'coming_soon',
  };
  const res = id
    ? await adminLocationsRequest(`/states/${encodeURIComponent(String(id))}`, {
        method: 'PATCH',
        body,
      })
    : await adminLocationsRequest('/states', {
        method: 'POST',
        body,
      });
  refreshPublicConfigInBackground();
  return res;
}

export async function toggleStateStatus(id) {
  const res = await adminLocationsRequest(
    `/states/${encodeURIComponent(String(id))}/toggle`,
    { method: 'POST' },
  );
  refreshPublicConfigInBackground();
  return res;
}

export async function deleteState(id) {
  const res = await adminLocationsRequest(`/states/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
  refreshPublicConfigInBackground();
  return res;
}

// ---------------------------------------------------------------------------
// Admin Cities API
// ---------------------------------------------------------------------------

export async function listCities({
  search = '',
  countryId = '',
  stateId = '',
  status = '',
  cod = '',
} = {}) {
  const qs = buildQueryString({ search, countryId, stateId, status, cod });
  return adminLocationsRequest(`/cities${qs}`);
}

export async function saveCity(payload, id = '') {
  const body = {
    countryId: String(payload.countryId || '').trim(),
    stateId: String(payload.stateId || '').trim(),
    name: String(payload.name || '').trim(),
    pinPatterns: parsePinPatterns(payload.pinPatterns),
    deliveryDays: String(payload.deliveryDays || '').trim() || '3-5 business days',
    shippingFee: Math.max(0, Number(payload.shippingFee) || 0),
    codAvailable: Boolean(payload.codAvailable),
    status: payload.status === 'active' ? 'active' : 'coming_soon',
  };
  const res = id
    ? await adminLocationsRequest(`/cities/${encodeURIComponent(String(id))}`, {
        method: 'PATCH',
        body,
      })
    : await adminLocationsRequest('/cities', {
        method: 'POST',
        body,
      });
  refreshPublicConfigInBackground();
  return res;
}

export async function toggleCityStatus(id) {
  const res = await adminLocationsRequest(
    `/cities/${encodeURIComponent(String(id))}/toggle`,
    { method: 'POST' },
  );
  refreshPublicConfigInBackground();
  return res;
}

export async function bulkUpdateCities(ids, patch) {
  const res = await adminLocationsRequest('/cities/bulk', {
    method: 'POST',
    body: { ids, patch },
  });
  refreshPublicConfigInBackground();
  return res;
}

export async function deleteCity(id) {
  const res = await adminLocationsRequest(`/cities/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
  refreshPublicConfigInBackground();
  return res;
}

// ---------------------------------------------------------------------------
// Admin Rules & Waitlist + Public Waitlist API
// ---------------------------------------------------------------------------

export async function getLocationRulesAndWaitlist() {
  return adminLocationsRequest('/rules');
}

export async function updateLocationSettings(payload) {
  const res = await adminLocationsRequest('/rules', {
    method: 'PATCH',
    body: {
      enforceServiceability: Boolean(payload.enforceServiceability),
      showProductChecker: Boolean(payload.showProductChecker),
      blockCheckoutOutsideArea: Boolean(payload.blockCheckoutOutsideArea),
      enforceCityCodRule: Boolean(payload.enforceCityCodRule),
      comingSoonTitle: String(payload.comingSoonTitle || '').trim(),
      comingSoonMessage: String(payload.comingSoonMessage || '').trim(),
      collectWaitlist: Boolean(payload.collectWaitlist),
      waitlistCtaLabel: String(payload.waitlistCtaLabel || '').trim() || 'Notify Me When Available',
    },
  });
  refreshPublicConfigInBackground();
  return res;
}

export async function addLocationWaitlistRequest(payload) {
  return publicLocationsRequest('/waitlist', {
    method: 'POST',
    body: {
      contact: String(payload.contact || '').trim(),
      country: String(payload.country || '').trim(),
      countryCode: normalizeCode(payload.countryCode || '', 2),
      state: String(payload.state || '').trim(),
      city: String(payload.city || '').trim(),
      postalCode: String(payload.postalCode || '').trim(),
      productName: String(payload.productName || '').trim(),
      website: String(payload.website || '').trim(),
    },
  });
}

export async function launchCityFromWaitlist(waitlistId) {
  const res = await adminLocationsRequest(
    `/waitlist/${encodeURIComponent(String(waitlistId))}/launch`,
    { method: 'POST' },
  );
  refreshPublicConfigInBackground();
  return res;
}

export async function deleteWaitlistEntry(id) {
  return adminLocationsRequest(`/waitlist/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
}

export async function seedIndiaLocations() {
  const res = await adminLocationsRequest('/seed-india', {
    method: 'POST',
  });
  refreshPublicConfigInBackground();
  return res;
}

