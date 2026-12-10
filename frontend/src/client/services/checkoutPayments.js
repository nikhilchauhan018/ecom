import { ecommerceRequest } from '../../admin/services/api/ecommerceClient';

const PUBLIC_PAYMENTS_PREFIX = '/api/payments';
const RAZORPAY_SCRIPT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

export async function fetchCheckoutPaymentMethods() {
  const result = await ecommerceRequest('/methods', {
    auth: false,
    prefix: PUBLIC_PAYMENTS_PREFIX,
  });
  return Array.isArray(result?.data) ? result.data : [];
}

export async function initiateStorefrontCheckout(payload) {
  return ecommerceRequest('/checkout/initiate', {
    method: 'POST',
    auth: false,
    prefix: PUBLIC_PAYMENTS_PREFIX,
    body: payload,
  });
}

export async function verifyRazorpayCheckout(payload) {
  return ecommerceRequest('/checkout/razorpay/verify', {
    method: 'POST',
    auth: false,
    prefix: PUBLIC_PAYMENTS_PREFIX,
    body: payload,
  });
}

export async function verifyStripeCheckout(payload) {
  return ecommerceRequest('/checkout/stripe/verify', {
    method: 'POST',
    auth: false,
    prefix: PUBLIC_PAYMENTS_PREFIX,
    body: payload,
  });
}

export async function verifyPayPalCheckout(payload) {
  return ecommerceRequest('/checkout/paypal/verify', {
    method: 'POST',
    auth: false,
    prefix: PUBLIC_PAYMENTS_PREFIX,
    body: payload,
  });
}

let razorpayScriptPromise = null;

export function loadRazorpayScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay checkout requires a browser environment.'));
  }
  if (typeof window.Razorpay === 'function') {
    return Promise.resolve(window.Razorpay);
  }
  if (!razorpayScriptPromise) {
    razorpayScriptPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${RAZORPAY_SCRIPT_SRC}"]`);
      if (existing) {
        existing.addEventListener('load', () => resolve(window.Razorpay), { once: true });
        existing.addEventListener('error', () => reject(new Error('Unable to load Razorpay checkout script.')), { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = RAZORPAY_SCRIPT_SRC;
      script.async = true;
      script.onload = () => {
        if (typeof window.Razorpay === 'function') {
          resolve(window.Razorpay);
        } else {
          razorpayScriptPromise = null;
          reject(new Error('Razorpay checkout SDK did not initialize.'));
        }
      };
      script.onerror = () => {
        razorpayScriptPromise = null;
        reject(new Error('Unable to load Razorpay checkout script. Check your network connection.'));
      };
      document.body.appendChild(script);
    });
  }
  return razorpayScriptPromise;
}
