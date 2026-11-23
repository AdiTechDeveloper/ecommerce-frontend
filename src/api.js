import { getToken, notifyUnauthorized } from './auth/token.js';

// All public API calls go through this file.
const BASE = import.meta.env.VITE_API_BASE || '/api/public';

// Backend image paths ("/storage/products/1/abc.jpg") ko poora URL banao.
// Dev mein BASE relative hai, to isi origin se (Vite /storage ko Laravel par bhej deta hai).
// Production mein API wale domain se (jaise https://api.vakro.in).
const MEDIA_ORIGIN = (() => {
  try {
    return new URL(BASE, window.location.origin).origin;
  } catch {
    return '';
  }
})();

export const mediaUrl = (path) => {
  if (!path) return null;

  if (/^https?:\/\//i.test(path)) {
    // Backend apna host URL mein daal deta hai (dev mein http://127.0.0.1:8000/storage/...). Phone pe 127.0.0.1
    // phone khud hota hai, isliye image nahi khulti. /storage ke URL ko hamesha isi site ke media origin se banao.
    try {
      const u = new URL(path);
      if (u.pathname.startsWith('/storage/')) return `${MEDIA_ORIGIN}${u.pathname}${u.search}`;
    } catch {
      /* galat URL: jaisa hai waisa */
    }
    return path;
  }

  return `${MEDIA_ORIGIN}${path}`;
};

export const getOrderTrack = (orderNo) =>
     get(`/orders/${encodeURIComponent(orderNo)}/track`);

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

async function request(method, path, { params, body, headers: extra } = {}) {
  const clean = Object.entries(params || {}).filter(
    ([, value]) => value !== '' && value != null
  );

  const qs = clean.length
    ? '?' + new URLSearchParams(clean).toString()
    : '';

  const token = getToken();

  const headers = {
    Accept: 'application/json',
    ...extra,
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res;

  try {
    res = await fetch(`${BASE}${path}${qs}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      'Cannot reach the server. Check your connection and try again.',
      0,
      null
    );
  }

  let data = null;

  try {
    data = await res.json();
  } catch {
    // Empty or non-JSON response.
  }

  if (!res.ok) {
    if (res.status === 401 && token) {
      notifyUnauthorized();
    }

    throw new ApiError(
      data?.message || 'Something went wrong. Please try again.',
      res.status,
      data
    );
  }

  return data;
}

// HTTP helpers
const get = (path, params) =>
  request('GET', path, { params });

const post = (path, body) =>
  request('POST', path, { body: body ?? {} });

const put = (path, body) =>
  request('PUT', path, { body: body ?? {} });

const del = (path) =>
  request('DELETE', path);

// Stores
export const getStores = (pincode) =>
  get('/stores', { pincode });

export const getStore = (slug, pincode) =>
  get(`/stores/${slug}`, { pincode });

export const getCategories = (slug) =>
  get(`/stores/${slug}/categories`).then((res) => ({
    ...res,
    data: (res.data || []).map((c) => ({ ...c, image: mediaUrl(c.image) })),
  }));

export const getProducts = (slug, params) =>
  get(`/stores/${slug}/products`, params).then((res) => ({
    ...res,
    data: (res.data || []).map((p) => ({ ...p, image: mediaUrl(p.image), image_url: mediaUrl(p.image_url) })),
  }));

// Product detail page: saari photos (max 4), description, product information.
// Price / stock list API (getProducts) se hi aate hain.
export const getProductDetails = (slug, id) =>
  get(`/stores/${slug}/products/${id}`).then((res) => ({
    ...res,
    data: res.data && {
      ...res.data,
      image: mediaUrl(res.data.image),
      images: (res.data.images || []).map(mediaUrl).filter(Boolean),
    },
  }));

// Location and pincode
// GPS coordinates -> pincode, area, city, state
export const reverseGeocode = (lat, lng) =>
  get('/geo/reverse', {
    lat: Number(lat).toFixed(5),
    lng: Number(lng).toFixed(5),
  });
// Search a place by name, area, landmark or pincode -> list of { label, lat, lng, pincode }
export const searchPlaces = (q, lat, lng) =>
  get('/geo/search', {
    q,
    lat: lat != null ? Number(lat).toFixed(4) : undefined,
    lng: lng != null ? Number(lng).toFixed(4) : undefined,
  });

// Typed pincode -> pincode, area, city, state
// Backend may return 404 if the pincode is not found.
export const lookupPincode = (pin) =>
  get('/geo/pincode', { pin });

// Authentication: mobile + OTP
export const sendOtp = (mobile) =>
  post('/auth/send-otp', { mobile });

export const verifyOtp = (mobile, otp) =>
  post('/auth/verify-otp', { mobile, otp });

export const getMe = () =>
  get('/auth/me');

export const logoutApi = () =>
  post('/auth/logout');

// Addresses (login required)
export const getAddresses = () =>
  get('/addresses');

export const createAddress = (data) =>
  post('/addresses', data);

export const updateAddress = (id, data) =>
  put(`/addresses/${id}`, data);

export const deleteAddress = (id) =>
  del(`/addresses/${id}`);

// Orders (login required)
// Idempotency-Key prevents duplicate order creation on retries.
export const createOrder = (body, idempotencyKey) =>
  request('POST', '/orders', {
    body,
    headers: {
      'Idempotency-Key': idempotencyKey,
    },
  });

export const getOrder = (orderNo) =>
  get(`/orders/${encodeURIComponent(orderNo)}`);

export const getOrders = (page = 1) =>
  get('/orders', { page });

export const cancelOrder = (orderNo) =>
  post(`/orders/${encodeURIComponent(orderNo)}/cancel`);

// Currency formatter
export const money = (n) =>
  n == null
    ? ''
    : new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 2,
      }).format(n);

// Quantity formatter
// 2 -> "2", 0.5 + kg -> "0.5 kg"
export const qtyLabel = (qty, unit) =>
  unit === 'kg' ? `${Number(qty)} kg` : String(qty);

// Time formatter
// "09:00:00" -> "9:00 AM"
export const clock = (t) => {
  if (!t) return '';

  const [h, m] = t.split(':').map(Number);
  const hh = h % 12 || 12;

  return `${hh}:${String(m).padStart(2, '0')} ${
    h >= 12 ? 'PM' : 'AM'
  }`;
};