import { useEffect, useSyncExternalStore } from 'react';
import {
  fetchPublicLocationConfig,
  getLocationsSnapshot,
  subscribeLocations,
} from '../../admin/services/api/locations';
import { checkLocationServiceability } from '../../admin/features/locations/locationUtils';

const CUSTOMER_LOC_KEY = 'ecom_customer_delivery_loc_v1';
const customerListeners = new Set();

function readCustomerLocation() {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(CUSTOMER_LOC_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      country: String(parsed.country || ''),
      countryName: String(parsed.countryName || ''),
      state: String(parsed.state || ''),
      city: String(parsed.city || ''),
      postalCode: String(parsed.postalCode || ''),
      displayName: String(parsed.displayName || ''),
      source: String(parsed.source || 'manual'),
    };
  } catch {
    return null;
  }
}

let customerLocSnapshot = readCustomerLocation();

function subscribeCustomerLoc(cb) {
  customerListeners.add(cb);
  return () => customerListeners.delete(cb);
}

function getCustomerLocSnapshot() {
  return customerLocSnapshot;
}

export function setCustomerDeliveryLocation(next) {
  customerLocSnapshot = next
    ? {
        country: String(next.country || ''),
        countryName: String(next.countryName || ''),
        state: String(next.state || ''),
        city: String(next.city || ''),
        postalCode: String(next.postalCode || ''),
        displayName: String(next.displayName || ''),
        source: String(next.source || 'manual'),
      }
    : null;

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      if (customerLocSnapshot) {
        window.localStorage.setItem(CUSTOMER_LOC_KEY, JSON.stringify(customerLocSnapshot));
      } else {
        window.localStorage.removeItem(CUSTOMER_LOC_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }
  for (const fn of customerListeners) fn();
}

export function useLocationConfig() {
  const config = useSyncExternalStore(
    subscribeLocations,
    getLocationsSnapshot,
    getLocationsSnapshot,
  );

  useEffect(() => {
    fetchPublicLocationConfig().catch(() => {
      // Keep storefront usable even if backend is temporarily unreachable
    });
  }, []);

  return config;
}

export function useCustomerDeliveryLocation() {
  const config = useLocationConfig();
  const savedLocation = useSyncExternalStore(
    subscribeCustomerLoc,
    getCustomerLocSnapshot,
    () => null,
  );

  const hasConfiguredLocations = (config.countries || []).length > 0;
  const verdict =
    savedLocation && config.loaded && hasConfiguredLocations
      ? checkLocationServiceability(config, savedLocation)
      : null;

  return {
    config,
    configLoaded: Boolean(config.loaded),
    hasConfiguredLocations,
    savedLocation,
    verdict,
    setLocation: setCustomerDeliveryLocation,
  };
}
