import { useCallback, useState } from 'react';
import {
  fetchPublicLocationConfig,
  reverseGeocodeLocation,
} from '../../../admin/services/api/locations';
import { setCustomerDeliveryLocation } from '../../hooks/useLocationServiceability';

function mapGeolocationError(err) {
  if (!err || typeof err !== 'object') {
    return 'Unable to detect your current location. Please enter your city or PIN code manually.';
  }
  if (err.code === 1) {
    return 'Location permission was denied. Allow location access in your browser or enter your city / PIN manually.';
  }
  if (err.code === 2) {
    return 'Your current location is temporarily unavailable. Please try again or enter your PIN code.';
  }
  if (err.code === 3) {
    return 'Location detection timed out. Please try again or enter your city / PIN manually.';
  }
  return err.message || 'Unable to detect your current location right now.';
}

export function useGeolocationDetect() {
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState('');

  const clearError = useCallback(() => setError(''), []);

  const detectCurrentLocation = useCallback(async () => {
    setError('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      const msg =
        'Your browser does not support automatic location detection. Please enter your city or PIN code.';
      setError(msg);
      return null;
    }

    setDetecting(true);
    try {
      const coords = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve(pos.coords),
          (geoErr) => reject(geoErr),
          {
            enableHighAccuracy: true,
            timeout: 12000,
            maximumAge: 60000,
          },
        );
      });

      const result = await reverseGeocodeLocation({
        lat: coords.latitude,
        lng: coords.longitude,
      });

      // Ensure local location config cache is hydrated so all storefront views stay synced
      fetchPublicLocationConfig().catch(() => {});

      const loc = result?.location || {};
      const nextLocation = {
        country: loc.countryCode || loc.country || '',
        countryName: loc.country || '',
        state: loc.state || '',
        city: loc.city || '',
        postalCode: loc.postalCode || '',
        displayName: loc.displayName || '',
        source: 'gps',
      };

      setCustomerDeliveryLocation(nextLocation);
      return {
        location: nextLocation,
        verdict: result?.verdict || null,
      };
    } catch (err) {
      setError(mapGeolocationError(err));
      return null;
    } finally {
      setDetecting(false);
    }
  }, []);

  return {
    detecting,
    error,
    clearError,
    detectCurrentLocation,
  };
}
