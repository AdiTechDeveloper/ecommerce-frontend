import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getStores } from '../api.js';
import Pagination from '../components/Pagination.jsx';
import StoreCard from '../components/StoreCard.jsx';
import {
  autoDetectOnFirstVisit,
  openLocationSheet,
  setLocationFromPincode,
  useLocationState,
} from '../location.js';
import { usePincode } from '../pincode.js';

const PAGE_SIZE = 12;

// A 6 digit number is treated as a pincode
const isPincode = (v) => /^\d{6}$/.test(v);

const PROMOS = [
  { title: 'Order from your local store', sub: 'Pick a store below and start shopping', bg: 'bg-brand-soft', accent: 'text-brand-dark' },
  { title: 'Delivery or pickup', sub: 'Home delivery, or collect it yourself', bg: 'bg-amber-100', accent: 'text-amber-900' },
  { title: 'Standing at the store?', sub: 'Scan the QR code to open its menu', bg: 'bg-sky-100', accent: 'text-sky-900' },
];

export default function HomePage() {
  // Search text and page number live in the URL (?q=...&page=2) so refresh / back button keep them.
  // The search box itself is in the header (see App.jsx).
  const [params, setParams] = useSearchParams();
  const text = (params.get('q') || '').trim();
  const rawPage = parseInt(params.get('page') || '1', 10);

  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  // The API is called again only when a pincode is typed, not for store names
  const pincode = isPincode(text) ? text : '';

  // Only stores that deliver to the customer's location are listed (like Zomato).
  // A pincode typed in the search box wins over the saved one (GPS or typed earlier).
  const savedPin = usePincode();
  const { loc } = useLocationState();
  const activePin = pincode || (isPincode(savedPin) ? savedPin : '');
  const areaName = !pincode && loc?.pincode === activePin ? loc?.area || loc?.city || '' : '';

  // First visit: ask the browser for location (pincode + area are filled in automatically)
  useEffect(() => {
    autoDetectOnFirstVisit();
  }, []);

  // Remember the typed pincode (checked by the backend, so the area name shows in the header too)
  useEffect(() => {
    if (pincode) setLocationFromPincode(pincode);
  }, [pincode]);

  useEffect(() => {
    // No location yet: nothing to list; the page asks for the location instead
    if (!activePin) {
      setStores([]);
      setError('');
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    getStores(activePin) // backend returns only the stores that deliver to this pincode
      .then((res) => !cancelled && setStores(res.data || []))
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [activePin, retry]);

  // Match name / address / slug. Every word must match. Open stores come first.
  const filtered = useMemo(() => {
    let list = stores;
    if (!pincode) {
      const words = text.toLowerCase().split(/\s+/).filter(Boolean);
      if (words.length) {
        list = list.filter((s) => {
          const hay = `${s.name || ''} ${s.address || ''} ${s.slug || ''}`.toLowerCase();
          return words.every((w) => hay.includes(w));
        });
      }
    }
    // Open stores first, closed ones at the end (the backend already sorts by name)
    return [...list].sort((a, b) => Number(!!b.is_open_now) - Number(!!a.is_open_now));
  }, [stores, text, pincode]);

  const openCount = filtered.filter((s) => s.is_open_now).length;

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(Math.max(Number.isFinite(rawPage) ? rawPage : 1, 1), totalPages);
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const searching = text.length > 0;

  const goToPage = (p) => {
    const next = new URLSearchParams(params);
    if (p <= 1) next.delete('page');
    else next.set('page', String(p));
    setParams(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const clearSearch = () => setParams({}, { replace: true });

  return (
    <section>
      {!searching && (
        <div className="no-scrollbar -mx-4 mb-6 flex gap-3 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
          {PROMOS.map((p) => (
            <div key={p.title} className={`min-w-64 shrink-0 rounded-2xl p-5 sm:min-w-0 ${p.bg}`}>
              <h2 className={`text-lg font-extrabold leading-tight ${p.accent}`}>{p.title}</h2>
              <p className="mt-1 text-sm text-slate-700">{p.sub}</p>
            </div>
          ))}
        </div>
      )}

      <div className="mb-4 flex items-end justify-between gap-3">
        <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
          {searching
            ? 'Search results'
            : activePin
              ? `Stores near ${areaName || activePin}`
              : 'Stores near you'}
        </h1>
        {!loading && !error && filtered.length > 0 && (
          <p className="text-sm text-slate-500" aria-live="polite">
            {`${filtered.length} ${filtered.length === 1 ? 'store delivers' : 'stores deliver'} to ${activePin}`}
            {openCount < filtered.length ? ` · ${openCount} open now` : ''}
          </p>
        )}
      </div>

      {!activePin ? (
        <div className="grid justify-items-center gap-3 rounded-2xl border border-slate-200 py-12 text-center">
          <h2 className="text-lg font-bold">Set your location to see stores</h2>
          <p className="max-w-sm text-slate-500">
            We show the stores that deliver to your area. Allow location or enter your pincode.
          </p>
          <button
            className="rounded-xl bg-brand px-5 py-3 font-bold text-white active:bg-brand-dark"
            onClick={openLocationSheet}
          >
            Choose location
          </button>
        </div>
      ) : loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-56 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      ) : error ? (
        <div className="grid justify-items-center gap-3 py-12 text-center">
          <h2 className="text-lg font-bold">Could not load stores</h2>
          <p className="text-slate-500">{error}</p>
          <button
            className="rounded-xl bg-brand px-5 py-3 font-bold text-white active:bg-brand-dark"
            onClick={() => setRetry((n) => n + 1)}
          >
            Try again
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="grid justify-items-center gap-3 py-12 text-center">
          <h2 className="text-lg font-bold">
            {searching && !pincode && stores.length > 0
              ? 'No store found with that name'
              : `No store delivers to ${activePin} yet`}
          </h2>
          {!searching && (
            <>
              <p className="text-slate-500">Try another pincode or location.</p>
              <button
                className="rounded-xl bg-brand px-5 py-3 font-bold text-white active:bg-brand-dark"
                onClick={openLocationSheet}
              >
                Change location
              </button>
            </>
          )}
          {searching && (
            <>
              <p className="text-slate-500">Try another name, area or pincode.</p>
              <button
                className="rounded-xl bg-brand px-5 py-3 font-bold text-white active:bg-brand-dark"
                onClick={clearSearch}
              >
                Clear search
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {pageItems.map((s) => (
              <StoreCard key={s.slug} store={s} />
            ))}
          </div>
          <Pagination page={page} totalPages={totalPages} onChange={goToPage} />
        </>
      )}
    </section>
  );
}