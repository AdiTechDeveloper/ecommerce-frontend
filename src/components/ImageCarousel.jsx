import { useEffect, useRef, useState } from 'react';
import { tintFor } from '../tint.js';

const Chevron = ({ dir }) => (
  <svg
    viewBox="0 0 24 24"
    className="size-5"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={dir === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
  </svg>
);

// Product ki photos: mobile par ungli se swipe (native scroll-snap), desktop par arrows + thumbnails.
// Kitni bhi photos ho sakti hain (store 4 tak deta hai). Toot hui photo apne aap hat jaati hai.
export default function ImageCarousel({ images, alt, fallbackText = '', dim = false }) {
  const scroller = useRef(null);
  const frame = useRef(0);
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState({});

  const slides = images.filter((src) => src && !failed[src]);
  const n = slides.length;
  const current = Math.min(index, Math.max(0, n - 1));

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // Swipe ke baad kaunsi photo dikh rahi hai (har frame me ek baar)
  const onScroll = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const el = scroller.current;
      if (el && el.clientWidth) setIndex(Math.round(el.scrollLeft / el.clientWidth));
    });
  };

  const goTo = (i) => {
    const el = scroller.current;
    if (!el) return;
    const next = Math.max(0, Math.min(n - 1, i));
    el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' });
  };

  const onKeyDown = (e) => {
    if (n < 2) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goTo(current - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goTo(current + 1);
    }
  };

  const arrow =
    'absolute top-1/2 hidden size-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink shadow md:grid hover:bg-white';

  return (
    <div>
      <div
        className="relative"
        role="region"
        aria-roledescription="carousel"
        aria-label={`${alt} photos`}
        tabIndex={n > 1 ? 0 : -1}
        onKeyDown={onKeyDown}
      >
        <div
          ref={scroller}
          onScroll={onScroll}
          className={`no-scrollbar flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain ${
            dim ? 'opacity-60' : ''
          }`}
          style={{ background: tintFor(alt) }}
        >
          {n === 0 ? (
            <div className="grid aspect-square w-full shrink-0 place-items-center text-7xl font-extrabold text-ink/30">
              {fallbackText}
            </div>
          ) : (
            slides.map((src, i) => (
              <div key={src} className="aspect-square w-full shrink-0 snap-center snap-always">
                <img
                  src={src}
                  alt={`${alt} - photo ${i + 1} of ${n}`}
                  draggable={false}
                  loading={i === 0 ? 'eager' : 'lazy'}
                  decoding="async"
                  onError={() => setFailed((f) => ({ ...f, [src]: true }))}
                  className="size-full select-none object-contain"
                />
              </div>
            ))
          )}
        </div>

        {n > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous photo"
              onClick={() => goTo(current - 1)}
              className={`${arrow} left-3 ${current === 0 ? 'invisible' : ''}`}
            >
              <Chevron dir="left" />
            </button>
            <button
              type="button"
              aria-label="Next photo"
              onClick={() => goTo(current + 1)}
              className={`${arrow} right-3 ${current === n - 1 ? 'invisible' : ''}`}
            >
              <Chevron dir="right" />
            </button>

            <span
              className="absolute bottom-3 right-3 rounded-full bg-black/55 px-2.5 py-0.5 text-xs font-bold text-white"
              aria-live="polite"
            >
              {current + 1}/{n}
            </span>

            {/* Mobile: dots (dabane par us photo par jao) */}
            <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5 md:hidden">
              {slides.map((src, i) => (
                <button
                  key={src}
                  type="button"
                  aria-label={`Show photo ${i + 1}`}
                  aria-current={i === current}
                  onClick={() => goTo(i)}
                  className="grid size-4 place-items-center"
                >
                  <span
                    className={`block rounded-full transition-all ${
                      i === current ? 'h-2 w-5 bg-brand' : 'size-2 bg-slate-400/80'
                    }`}
                  />
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Desktop: chhoti thumbnails */}
      {n > 1 && (
        <div className="no-scrollbar hidden gap-2 overflow-x-auto p-3 md:flex">
          {slides.map((src, i) => (
            <button
              key={src}
              type="button"
              aria-label={`Show photo ${i + 1}`}
              aria-current={i === current}
              onClick={() => goTo(i)}
              className={`size-16 shrink-0 overflow-hidden rounded-lg border-2 bg-white ${
                i === current ? 'border-brand' : 'border-slate-200 hover:border-slate-400'
              }`}
            >
              <img src={src} alt="" draggable={false} loading="lazy" className="size-full object-contain" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}