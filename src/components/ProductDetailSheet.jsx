import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { getProductDetails, money } from '../api.js';
import { maxFor, stepFor, useCart } from '../cart/CartContext.jsx';
import ImageCarousel from './ImageCarousel.jsx';
import QtyStepper from './QtyStepper.jsx';

// Ek hi session me bar-bar API na bulani pade (5 minute tak yaad rakho)
const CACHE_MS = 5 * 60 * 1000;
const cache = new Map();

const fromCache = (key) => {
  const hit = cache.get(key);
  return hit && Date.now() - hit.at < CACHE_MS ? hit.data : null;
};

// Product detail: mobile par neeche se khulti badi sheet, desktop par beech ka dialog.
// Upar photos (swipe), neeche description + product information, sabse neeche ADD / stepper.
export default function ProductDetailSheet({ slug, product, onClose, onAdd }) {
  const p = product;
  const titleId = useId();
  const closeRef = useRef(null);
  const { cart, setQty } = useCart();
  const line = cart.items[p.id];
  const perKg = p.price_unit === 'kg';
  const low = p.in_stock && p.online_qty <= 5;

  const key = `${slug}:${p.id}`;
  const [detail, setDetail] = useState(() => fromCache(key));
  const [status, setStatus] = useState(() => (fromCache(key) ? 'done' : 'loading')); // loading | done | error
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (fromCache(key)) return undefined;
    let cancelled = false;
    setStatus('loading');
    getProductDetails(slug, p.id)
      .then((res) => {
        cache.set(key, { at: Date.now(), data: res.data });
        if (cancelled) return;
        setDetail(res.data);
        setStatus('done');
      })
      .catch(() => !cancelled && setStatus('error'));
    return () => {
      cancelled = true;
    };
  }, [key, slug, p.id, attempt]);

  // onClose har render par badal sakta hai; effect sirf ek baar chale, isliye ref me rakho
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // Esc se band, piche ka page scroll na ho, band hone par focus wapas wahin
  useEffect(() => {
    const opener = document.activeElement;
    const onKey = (e) => e.key === 'Escape' && onCloseRef.current();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      if (opener && typeof opener.focus === 'function') opener.focus();
    };
  }, []);

  // Detail aane se pehle list wali ek photo dikhao, aane par saari photos
  const slides = useMemo(() => {
    const list = detail?.images?.length ? detail.images : [p.image_url || p.image];
    return [...new Set(list.filter(Boolean))];
  }, [detail, p.image_url, p.image]);

  const rows = Array.isArray(detail?.details) ? detail.details : [];
  const brand = detail?.brand;

  return (
    <div
      className="animate-fade-in fixed inset-0 z-40 grid place-items-end bg-black/50 md:place-items-center md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up relative flex h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white md:h-auto md:max-h-[88dvh] md:max-w-4xl md:rounded-2xl"
      >
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3 z-10 grid size-10 place-items-center rounded-full bg-white/90 text-ink shadow active:bg-slate-100"
        >
          <svg
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain md:grid md:grid-cols-2">
          <div className="md:sticky md:top-0 md:self-start">
            <ImageCarousel
              key={slides.length}
              images={slides}
              alt={p.name}
              fallbackText={p.name.charAt(0)}
              dim={!p.in_stock}
            />
          </div>

          <div className="p-4 md:p-6">
            {brand && <p className="text-xs font-bold uppercase tracking-wide text-brand">{brand}</p>}
            <h2 id={titleId} className="mt-0.5 text-xl font-extrabold leading-snug md:text-2xl">
              {p.name}
            </h2>
            {detail?.category && <p className="mt-1 text-sm text-slate-500">{detail.category}</p>}

            {status === 'loading' && (
              <div className="mt-5 grid gap-2" aria-hidden="true">
                <div className="h-4 w-1/3 animate-pulse rounded bg-slate-200" />
                <div className="h-3 w-full animate-pulse rounded bg-slate-100" />
                <div className="h-3 w-11/12 animate-pulse rounded bg-slate-100" />
                <div className="h-3 w-2/3 animate-pulse rounded bg-slate-100" />
              </div>
            )}

            {status === 'error' && (
              <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
                <span className="min-w-0 flex-1">Could not load more details.</span>
                <button
                  type="button"
                  onClick={() => setAttempt((a) => a + 1)}
                  className="h-9 rounded-lg border-2 border-brand px-4 font-bold text-brand active:bg-brand-soft"
                >
                  Try again
                </button>
              </div>
            )}

            {detail?.description && (
              <section className="mt-5">
                <h3 className="text-sm font-extrabold">Description</h3>
                <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                  {detail.description}
                </p>
              </section>
            )}

            {rows.length > 0 && (
              <section className="mt-5">
                <h3 className="text-sm font-extrabold">Product details</h3>
                <dl className="mt-2 divide-y divide-slate-100">
                  {rows.map((row, i) => (
                    <div key={`${row.label}-${i}`} className="py-2.5">
                      <dt className="text-sm font-bold">{row.label}</dt>
                      <dd className="mt-0.5 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                        {row.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            {low && <p className="mt-5 text-sm font-bold text-tomato">Only {p.online_qty} left</p>}
          </div>
        </div>

        {/* Hamesha dikhne wali bottom bar: price + ADD / stepper */}
        <div className="flex items-center gap-3 border-t border-slate-200 bg-white px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="min-w-0 flex-1 leading-tight">
            <div className="text-lg font-extrabold">
              {money(p.price)}
              {perKg && <span className="text-xs font-medium text-slate-500">/kg</span>}
            </div>
            {p.discount_percent > 0 && (
              <div className="text-xs">
                <span className="text-slate-400 line-through">{money(p.mrp)}</span>{' '}
                <span className="font-bold text-[#256fef]">{p.discount_percent}% OFF</span>
              </div>
            )}
          </div>

          <div className="w-40 shrink-0">
            {!p.in_stock ? (
              <span className="grid h-11 place-items-center rounded-lg bg-slate-100 text-sm font-bold text-slate-500">
                Out of stock
              </span>
            ) : line ? (
              <QtyStepper
                qty={line.qty}
                unit={p.price_unit}
                step={stepFor(p.price_unit)}
                max={maxFor(p)}
                onChange={(q) => setQty(p.id, q)}
                className="w-full justify-between"
              />
            ) : (
              <button
                type="button"
                onClick={() => onAdd(p)}
                className="h-11 w-full rounded-lg bg-brand text-base font-extrabold text-white active:bg-brand-dark"
              >
                ADD
              </button>
            )}
          </div>
        </div>

        {line && p.max_per_order != null && line.qty >= Number(p.max_per_order) && (
          <p className="bg-white px-4 pb-3 text-center text-xs font-bold text-slate-500">
            Max {p.max_per_order} per order
          </p>
        )}
      </div>
    </div>
  );
}