import { initialLocationConfig } from '../../data/locations.mock';
import {
  checkLocationServiceability,
  normalizeCode,
  parsePinPatterns,
  summarizeLocations,
} from '../../features/locations/locationUtils';

const STORAGE_KEY = 'ecom_locations_config_v1';
const delay = (ms = 90) => new Promise((resolve) => setTimeout(resolve, ms));

const listeners = new Set();

function cloneConfig(cfg) {
  return {
    countries: (cfg.countries || []).map((c) => ({ ...c })),
    states: (cfg.states || []).map((s) => ({ ...s })),
    cities: (cfg.cities || []).map((ct) => ({ ...ct, pinPatterns: [...(ct.pinPatterns || [])] })),
    settings: { ...(cfg.settings || {}) },
    waitlist: (cfg.waitlist || []).map((w) => ({ ...w })),
  };
}

function loadFromStorage() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return cloneConfig(initialLocationConfig);
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return cloneConfig(initialLocationConfig);
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.countries) || !Array.isArray(parsed.cities)) {
      return cloneConfig(initialLocationConfig);
    }
    return cloneConfig({
      ...initialLocationConfig,
      ...parsed,
      settings: { ...initialLocationConfig.settings, ...(parsed.settings || {}) },
    });
  } catch {
    return cloneConfig(initialLocationConfig);
  }
}

let store = loadFromStorage();
let snapshot = cloneConfig(store);

function notifyListeners() {
  snapshot = cloneConfig(store);
  for (const fn of listeners) fn();
}

function persist() {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      // ignore quota errors
    }
  }
  notifyListeners();
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) {
      store = loadFromStorage();
      notifyListeners();
    }
  });
}

export function subscribeLocations(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

export function getLocationsSnapshot() {
  return snapshot;
}

export function evaluateStorefrontLocation(query) {
  return checkLocationServiceability(snapshot, query);
}

export async function listCountries({ search = '', status = '' } = {}) {
  await delay();
  const q = search.trim().toLowerCase();

  let rows = store.countries.map((country) => {
    const statesCount = store.states.filter((s) => s.countryId === country.id).length;
    const activeCitiesCount = store.cities.filter(
      (c) => c.countryId === country.id && c.status === 'active',
    ).length;
    const totalCitiesCount = store.cities.filter((c) => c.countryId === country.id).length;
    return { ...country, statesCount, activeCitiesCount, totalCitiesCount };
  });

  if (status) rows = rows.filter((c) => c.status === status);
  if (q) {
    rows = rows.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.phoneCode.toLowerCase().includes(q),
    );
  }

  return { data: rows, summary: summarizeLocations(store) };
}

export async function saveCountry(payload, id = '') {
  await delay(120);
  const code = normalizeCode(payload.code, 2);
  const name = String(payload.name || '').trim();
  if (store.countries.some((c) => c.id !== id && c.code === code)) {
    throw new Error(`Country with ISO code "${code}" already exists.`);
  }
  const now = new Date().toISOString();
  if (id) {
    const idx = store.countries.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Country not found.');
    const updated = {
      ...store.countries[idx],
      name,
      code,
      phoneCode: String(payload.phoneCode || '').trim(),
      currency: normalizeCode(payload.currency || 'INR', 4),
      status: payload.status === 'active' ? 'active' : 'coming_soon',
      updatedAt: now,
    };
    store = { ...store, countries: store.countries.map((c, i) => (i === idx ? updated : c)) };
    persist();
    return { ...updated };
  }

  const created = {
    id: `country-${code.toLowerCase()}-${Date.now().toString(36)}`,
    name,
    code,
    phoneCode: String(payload.phoneCode || '').trim(),
    currency: normalizeCode(payload.currency || 'INR', 4),
    status: payload.status === 'active' ? 'active' : 'coming_soon',
    updatedAt: now,
  };
  store = { ...store, countries: [...store.countries, created] };
  persist();
  return { ...created };
}

export async function toggleCountryStatus(id) {
  await delay(80);
  const existing = store.countries.find((c) => c.id === id);
  if (!existing) throw new Error('Country not found.');
  const updated = {
    ...existing,
    status: existing.status === 'active' ? 'coming_soon' : 'active',
    updatedAt: new Date().toISOString(),
  };
  store = { ...store, countries: store.countries.map((c) => (c.id === id ? updated : c)) };
  persist();
  return { ...updated };
}

export async function deleteCountry(id) {
  await delay(100);
  const existing = store.countries.find((c) => c.id === id);
  if (!existing) throw new Error('Country not found.');
  const linkedStates = store.states.filter((s) => s.countryId === id).length;
  if (linkedStates > 0) {
    throw new Error(
      `Cannot delete "${existing.name}" while ${linkedStates} state${linkedStates === 1 ? '' : 's'} belong to it. Remove its states first.`,
    );
  }
  store = { ...store, countries: store.countries.filter((c) => c.id !== id) };
  persist();
  return { deleted: id };
}

export async function listStates({ search = '', countryId = '', status = '' } = {}) {
  await delay();
  const q = search.trim().toLowerCase();

  let rows = store.states.map((state) => {
    const country = store.countries.find((c) => c.id === state.countryId);
    const totalCitiesCount = store.cities.filter((ct) => ct.stateId === state.id).length;
    const activeCitiesCount = store.cities.filter(
      (ct) => ct.stateId === state.id && ct.status === 'active',
    ).length;
    return {
      ...state,
      countryName: country?.name || 'Unknown',
      countryCode: country?.code || '',
      countryStatus: country?.status || 'coming_soon',
      totalCitiesCount,
      activeCitiesCount,
    };
  });

  if (countryId) rows = rows.filter((s) => s.countryId === countryId);
  if (status) rows = rows.filter((s) => s.status === status);
  if (q) {
    rows = rows.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.countryName.toLowerCase().includes(q),
    );
  }

  return {
    data: rows,
    countries: store.countries.map((c) => ({ ...c })),
    summary: summarizeLocations(store),
  };
}

export async function saveState(payload, id = '') {
  await delay(120);
  const name = String(payload.name || '').trim();
  const code = normalizeCode(payload.code, 6);
  const now = new Date().toISOString();

  if (id) {
    const idx = store.states.findIndex((s) => s.id === id);
    if (idx === -1) throw new Error('State not found.');
    const updated = {
      ...store.states[idx],
      countryId: payload.countryId,
      name,
      code,
      status: payload.status === 'active' ? 'active' : 'coming_soon',
      updatedAt: now,
    };
    store = { ...store, states: store.states.map((s, i) => (i === idx ? updated : s)) };
    persist();
    return { ...updated };
  }

  const created = {
    id: `state-${code.toLowerCase()}-${Date.now().toString(36)}`,
    countryId: payload.countryId,
    name,
    code,
    status: payload.status === 'active' ? 'active' : 'coming_soon',
    updatedAt: now,
  };
  store = { ...store, states: [...store.states, created] };
  persist();
  return { ...created };
}

export async function toggleStateStatus(id) {
  await delay(80);
  const existing = store.states.find((s) => s.id === id);
  if (!existing) throw new Error('State not found.');
  const updated = {
    ...existing,
    status: existing.status === 'active' ? 'coming_soon' : 'active',
    updatedAt: new Date().toISOString(),
  };
  store = { ...store, states: store.states.map((s) => (s.id === id ? updated : s)) };
  persist();
  return { ...updated };
}

export async function deleteState(id) {
  await delay(100);
  const existing = store.states.find((s) => s.id === id);
  if (!existing) throw new Error('State not found.');
  const linkedCities = store.cities.filter((ct) => ct.stateId === id).length;
  if (linkedCities > 0) {
    throw new Error(
      `Cannot delete "${existing.name}" while ${linkedCities} cit${linkedCities === 1 ? 'y belongs' : 'ies belong'} to it.`,
    );
  }
  store = { ...store, states: store.states.filter((s) => s.id !== id) };
  persist();
  return { deleted: id };
}

export async function listCities({
  search = '',
  countryId = '',
  stateId = '',
  status = '',
  cod = '',
} = {}) {
  await delay();
  const q = search.trim().toLowerCase();

  let rows = store.cities.map((city) => {
    const country = store.countries.find((c) => c.id === city.countryId);
    const state = store.states.find((s) => s.id === city.stateId);
    const effectivelyLive =
      city.status === 'active' &&
      country?.status === 'active' &&
      state?.status === 'active';
    return {
      ...city,
      pinPatterns: [...(city.pinPatterns || [])],
      countryName: country?.name || 'Unknown',
      countryCode: country?.code || '',
      countryStatus: country?.status || 'coming_soon',
      stateName: state?.name || 'Unknown',
      stateStatus: state?.status || 'coming_soon',
      effectivelyLive,
    };
  });

  if (countryId) rows = rows.filter((c) => c.countryId === countryId);
  if (stateId) rows = rows.filter((c) => c.stateId === stateId);
  if (status) rows = rows.filter((c) => c.status === status);
  if (cod === 'yes') rows = rows.filter((c) => c.codAvailable);
  if (cod === 'no') rows = rows.filter((c) => !c.codAvailable);
  if (q) {
    rows = rows.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.stateName.toLowerCase().includes(q) ||
        c.countryName.toLowerCase().includes(q) ||
        c.pinPatterns.some((p) => p.toLowerCase().includes(q)),
    );
  }

  return {
    data: rows,
    countries: store.countries.map((c) => ({ ...c })),
    states: store.states.map((s) => ({ ...s })),
    config: cloneConfig(store),
    summary: summarizeLocations(store),
  };
}

export async function saveCity(payload, id = '') {
  await delay(120);
  const now = new Date().toISOString();
  const record = {
    countryId: payload.countryId,
    stateId: payload.stateId,
    name: String(payload.name || '').trim(),
    pinPatterns: parsePinPatterns(payload.pinPatterns),
    deliveryDays: String(payload.deliveryDays || '').trim() || '3-5 business days',
    shippingFee: Math.max(0, Number(payload.shippingFee) || 0),
    codAvailable: Boolean(payload.codAvailable),
    status: payload.status === 'active' ? 'active' : 'coming_soon',
    updatedAt: now,
  };

  if (id) {
    const idx = store.cities.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('City not found.');
    const updated = { ...store.cities[idx], ...record };
    store = { ...store, cities: store.cities.map((c, i) => (i === idx ? updated : c)) };
    persist();
    return { ...updated };
  }

  const created = {
    id: `city-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    ...record,
  };
  store = { ...store, cities: [...store.cities, created] };
  persist();
  return { ...created };
}

export async function toggleCityStatus(id) {
  await delay(80);
  const existing = store.cities.find((c) => c.id === id);
  if (!existing) throw new Error('City not found.');
  const updated = {
    ...existing,
    status: existing.status === 'active' ? 'coming_soon' : 'active',
    updatedAt: new Date().toISOString(),
  };
  store = { ...store, cities: store.cities.map((c) => (c.id === id ? updated : c)) };
  persist();
  return { ...updated };
}

export async function bulkUpdateCities(ids, patch) {
  await delay(110);
  const idSet = new Set(ids);
  const now = new Date().toISOString();
  let updatedCount = 0;
  store = {
    ...store,
    cities: store.cities.map((c) => {
      if (!idSet.has(c.id)) return c;
      updatedCount += 1;
      return { ...c, ...patch, updatedAt: now };
    }),
  };
  persist();
  return { updatedCount };
}

export async function deleteCity(id) {
  await delay(100);
  if (!store.cities.some((c) => c.id === id)) throw new Error('City not found.');
  store = { ...store, cities: store.cities.filter((c) => c.id !== id) };
  persist();
  return { deleted: id };
}

export async function getLocationRulesAndWaitlist() {
  await delay();
  return {
    settings: { ...store.settings },
    waitlist: store.waitlist
      .slice()
      .sort((a, b) => new Date(b.requestedAt) - new Date(a.requestedAt)),
    config: cloneConfig(store),
    summary: summarizeLocations(store),
  };
}

export async function updateLocationSettings(payload) {
  await delay(120);
  store = {
    ...store,
    settings: {
      ...store.settings,
      enforceServiceability: Boolean(payload.enforceServiceability),
      showProductChecker: Boolean(payload.showProductChecker),
      blockCheckoutOutsideArea: Boolean(payload.blockCheckoutOutsideArea),
      enforceCityCodRule: Boolean(payload.enforceCityCodRule),
      comingSoonTitle: String(payload.comingSoonTitle || '').trim(),
      comingSoonMessage: String(payload.comingSoonMessage || '').trim(),
      collectWaitlist: Boolean(payload.collectWaitlist),
      waitlistCtaLabel: String(payload.waitlistCtaLabel || '').trim() || 'Notify Me When Available',
    },
  };
  persist();
  return { ...store.settings };
}

export function addLocationWaitlistRequest(payload) {
  const entry = {
    id: `wl-${Date.now().toString(36)}`,
    contact: String(payload.contact || '').trim(),
    country: String(payload.country || '').trim(),
    countryCode: normalizeCode(payload.countryCode || '', 2),
    state: String(payload.state || '').trim(),
    city: String(payload.city || '').trim(),
    postalCode: String(payload.postalCode || '').trim(),
    productName: String(payload.productName || '').trim(),
    status: 'waiting',
    requestedAt: new Date().toISOString(),
  };
  store = { ...store, waitlist: [entry, ...store.waitlist] };
  persist();
  return entry;
}

/**
 * 1-click launch from a waitlist request: activates (or creates) the country, state, and city
 * and marks matching waitlist requests as launched.
 */
export async function launchCityFromWaitlist(waitlistId) {
  await delay(140);
  const req = store.waitlist.find((w) => w.id === waitlistId);
  if (!req) throw new Error('Waitlist request not found.');
  const now = new Date().toISOString();

  // 1. Find or create country & set active
  let country = store.countries.find(
    (c) =>
      (req.countryCode && c.code.toUpperCase() === req.countryCode.toUpperCase()) ||
      c.name.toLowerCase() === (req.country || '').toLowerCase(),
  );
  if (!country) {
    const code = normalizeCode(req.countryCode || (req.country || 'XX').slice(0, 2), 2) || 'IN';
    country = {
      id: `country-${code.toLowerCase()}-${Date.now().toString(36)}`,
      name: req.country || 'India',
      code,
      phoneCode: code === 'IN' ? '+91' : '+1',
      currency: code === 'IN' ? 'INR' : 'USD',
      status: 'active',
      updatedAt: now,
    };
    store = { ...store, countries: [...store.countries, country] };
  } else if (country.status !== 'active') {
    country = { ...country, status: 'active', updatedAt: now };
    store = {
      ...store,
      countries: store.countries.map((c) => (c.id === country.id ? country : c)),
    };
  }

  // 2. Find or create state & set active
  const stateName = req.state || req.city || 'General Region';
  let state = store.states.find(
    (s) => s.countryId === country.id && s.name.toLowerCase() === stateName.toLowerCase(),
  );
  if (!state) {
    state = {
      id: `state-${Date.now().toString(36)}`,
      countryId: country.id,
      name: stateName,
      code: normalizeCode(stateName.slice(0, 3), 4) || 'REG',
      status: 'active',
      updatedAt: now,
    };
    store = { ...store, states: [...store.states, state] };
  } else if (state.status !== 'active') {
    state = { ...state, status: 'active', updatedAt: now };
    store = {
      ...store,
      states: store.states.map((s) => (s.id === state.id ? state : s)),
    };
  }

  // 3. Find or create city & set active
  const cityName = req.city || stateName;
  let city = store.cities.find(
    (ct) => ct.countryId === country.id && ct.name.toLowerCase() === cityName.toLowerCase(),
  );
  if (!city) {
    city = {
      id: `city-${Date.now().toString(36)}`,
      countryId: country.id,
      stateId: state.id,
      name: cityName,
      pinPatterns: req.postalCode ? [req.postalCode.slice(0, 3) + '*'] : [],
      deliveryDays: '3-5 business days',
      shippingFee: 0,
      codAvailable: true,
      status: 'active',
      updatedAt: now,
    };
    store = { ...store, cities: [...store.cities, city] };
  } else {
    const mergedPins = req.postalCode
      ? parsePinPatterns([...(city.pinPatterns || []), req.postalCode])
      : city.pinPatterns;
    city = { ...city, status: 'active', pinPatterns: mergedPins, updatedAt: now };
    store = {
      ...store,
      cities: store.cities.map((ct) => (ct.id === city.id ? city : ct)),
    };
  }

  // 4. Mark matching waitlist entries as launched
  store = {
    ...store,
    waitlist: store.waitlist.map((w) =>
      w.id === waitlistId ||
      (w.city.toLowerCase() === cityName.toLowerCase() &&
        w.country.toLowerCase() === country.name.toLowerCase())
        ? { ...w, status: 'launched' }
        : w,
    ),
  };

  persist();
  return { country, state, city };
}

export async function deleteWaitlistEntry(id) {
  await delay(80);
  store = { ...store, waitlist: store.waitlist.filter((w) => w.id !== id) };
  persist();
  return { deleted: id };
}
