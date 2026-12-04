import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkLocationServiceability,
  interpolateComingSoon,
  matchesPinPattern,
  summarizeLocations,
  validateCityForm,
  validateCountryForm,
  validateStateForm,
} from './locationUtils.js';

const sampleConfig = {
  countries: [
    { id: 'c-in', code: 'IN', name: 'India', phoneCode: '+91', status: 'active' },
    { id: 'c-us', code: 'US', name: 'United States', phoneCode: '+1', status: 'coming_soon' },
  ],
  states: [
    { id: 's-mh', countryId: 'c-in', code: 'MH', name: 'Maharashtra', status: 'active' },
    { id: 's-rj', countryId: 'c-in', code: 'RJ', name: 'Rajasthan', status: 'coming_soon' },
  ],
  cities: [
    {
      id: 'ct-mum',
      countryId: 'c-in',
      stateId: 's-mh',
      name: 'Mumbai',
      pinPatterns: ['400001-400104', '401*'],
      deliveryDays: '2-3 business days',
      shippingFee: 0,
      codAvailable: true,
      status: 'active',
    },
    {
      id: 'ct-pun',
      countryId: 'c-in',
      stateId: 's-mh',
      name: 'Pune',
      pinPatterns: ['411*'],
      deliveryDays: '3-4 business days',
      shippingFee: 49,
      codAvailable: false,
      status: 'coming_soon',
    },
  ],
  settings: {
    enforceServiceability: true,
    comingSoonTitle: "We're Coming Soon to {city}!",
    comingSoonMessage: 'Delivery to {location} is opening shortly.',
    collectWaitlist: true,
    waitlistCtaLabel: 'Notify Me',
  },
  waitlist: [{ id: 'w1', status: 'waiting' }, { id: 'w2', status: 'launched' }],
};

test('matchesPinPattern handles ranges, wildcards, and prefixes', () => {
  assert.equal(matchesPinPattern('400050', ['400001-400104']), true);
  assert.equal(matchesPinPattern('401202', ['401*']), true);
  assert.equal(matchesPinPattern('560001', ['400001-400104', '401*']), false);
});

test('checkLocationServiceability allows only active countries, states, and cities', () => {
  const okByCity = checkLocationServiceability(sampleConfig, { country: 'IN', city: 'Mumbai' });
  assert.equal(okByCity.serviceable, true);
  assert.equal(okByCity.codAvailable, true);
  assert.equal(okByCity.deliveryDays, '2-3 business days');

  const okByPin = checkLocationServiceability(sampleConfig, { postalCode: '400050' });
  assert.equal(okByPin.serviceable, true);
  assert.equal(okByPin.city.name, 'Mumbai');

  const comingSoonCity = checkLocationServiceability(sampleConfig, { country: 'IN', city: 'Pune' });
  assert.equal(comingSoonCity.serviceable, false);
  assert.equal(comingSoonCity.reason, 'city_coming_soon');
  assert.equal(comingSoonCity.comingSoonTitle, "We're Coming Soon to Pune!");

  const blockedCountry = checkLocationServiceability(sampleConfig, { country: 'US', city: 'New York' });
  assert.equal(blockedCountry.serviceable, false);
  assert.equal(blockedCountry.reason, 'country_unavailable');
  assert.ok(blockedCountry.comingSoonMessage.includes('New York'));

  const blockedState = checkLocationServiceability(sampleConfig, {
    country: 'IN',
    state: 'Rajasthan',
    city: 'Jaipur',
  });
  assert.equal(blockedState.serviceable, false);
  assert.equal(blockedState.reason, 'state_unavailable');
});

test('checkLocationServiceability bypasses restriction when gate is turned off', () => {
  const openConfig = {
    ...sampleConfig,
    settings: { ...sampleConfig.settings, enforceServiceability: false },
  };
  const res = checkLocationServiceability(openConfig, { country: 'US', city: 'Austin' });
  assert.equal(res.serviceable, true);
  assert.equal(res.enforced, false);
});

test('summarizeLocations and interpolateComingSoon work accurately', () => {
  const summary = summarizeLocations(sampleConfig);
  assert.equal(summary.activeCountries, 1);
  assert.equal(summary.activeStates, 1);
  assert.equal(summary.activeCities, 1);
  assert.equal(summary.codCities, 1);
  assert.equal(summary.pendingWaitlist, 1);

  assert.equal(
    interpolateComingSoon('Coming to {city}, {country}!', { city: 'Jaipur', country: 'India' }),
    'Coming to Jaipur, India!',
  );
});

test('location form validators enforce required fields', () => {
  assert.ok(validateCountryForm({ name: '', code: 'IND', phoneCode: '' }).code);
  assert.deepEqual(validateCountryForm({ name: 'India', code: 'in', phoneCode: '+91' }), {});

  assert.ok(validateStateForm({ countryId: '', name: '', code: '' }).countryId);
  assert.deepEqual(validateStateForm({ countryId: 'c-in', name: 'Karnataka', code: 'KA' }), {});

  assert.ok(validateCityForm({ countryId: '', stateId: '', name: '', deliveryDays: '', shippingFee: -5 }).shippingFee);
  assert.deepEqual(
    validateCityForm({
      countryId: 'c-in',
      stateId: 's-mh',
      name: 'Mumbai',
      deliveryDays: '2-3 days',
      shippingFee: 0,
    }),
    {},
  );
});
