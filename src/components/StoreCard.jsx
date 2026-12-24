import { useState } from 'react';
import { Link } from 'react-router-dom';
import { clock, mediaUrl, money } from '../api.js';

export default function StoreCard({ store, serves, pin }) {
  const open = !!store.is_open_now;

  const [logoBroken, setLogoBroken] = useState(false);

  const logo = store.logo && !logoBroken
    ? mediaUrl(store.logo)
    : null;

  // Closed store: still listed, but dark and black-and-white (like Zomato). It still opens, so people can browse.
  return (
    <Link
      to={`/s/${store.slug}`}
      aria-label={open ? store.name : `${store.name} (closed now)`}
      className={`group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition ${
        open
          ? 'active:border-brand sm:hover:border-brand sm:hover:shadow-md'
          : 'border-slate-300 bg-slate-100 grayscale'
      }`}
    >
      <div className="relative grid h-32 place-items-center overflow-hidden border-b border-slate-200 bg-white">
        {logo ? (
          // absolute + contain: the logo fits inside the box whole. (In this grid box a plain h-full
          // does not limit the height, so the image grew to its natural size and was cut off.)
          <img
            src={logo}
            alt={store.name}
            loading="lazy"
            onError={() => setLogoBroken(true)}
            className={`absolute inset-0 h-full w-full object-contain p-3 transition-transform ${
              open ? 'sm:group-hover:scale-105' : ''
            }`}
          />
        ) : (
          <span className="text-5xl font-extrabold text-ink/25">
            {store.name.charAt(0)}
          </span>
        )}

        {!open && (
          <div className="absolute inset-0 z-10 grid place-items-center bg-black/65 px-3 text-center">
            <div>
              <p className="text-base font-extrabold uppercase tracking-wide text-white">Closed now</p>
              {store.closed_reason !== 'branch_closed' && store.open_time && (
                <p className="mt-0.5 text-xs font-semibold text-white/85">
                  Opens at {clock(store.open_time)}
                </p>
              )}
            </div>
          </div>
        )}

        <span
          className={`absolute right-2 top-2 z-20 rounded-md px-2 py-0.5 text-[11px] font-extrabold ${
            open ? 'bg-brand text-white' : 'bg-slate-800 text-white'
          }`}
        >
          {open ? 'OPEN' : 'CLOSED'}
        </span>
      </div>

      <div className={`flex flex-1 flex-col gap-1 p-3.5 ${open ? '' : 'opacity-70'}`}>
        <h3 className="truncate text-base font-extrabold leading-tight">
          {store.name}
        </h3>

        {store.address && (
          <p className="line-clamp-2 text-sm leading-snug text-slate-500">
            {store.address}
          </p>
        )}

        <div className="mt-1 flex flex-wrap gap-1.5">
          {store.accepts_delivery && (
            <span className="rounded-md bg-brand-soft px-2 py-0.5 text-xs font-bold text-brand-dark">
              Delivery
            </span>
          )}

          {store.accepts_pickup && (
            <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">
              Pickup
            </span>
          )}

          {serves === true && (
            <span className="rounded-md bg-brand px-2 py-0.5 text-xs font-bold text-white">
              Delivers to {pin}
            </span>
          )}

          {serves === false && (
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">
              No delivery to {pin}
            </span>
          )}
        </div>

        <div className="mt-auto pt-2 text-xs text-slate-500">
          {store.open_time && store.close_time && (
            <p className="font-semibold">
              {clock(store.open_time)} – {clock(store.close_time)}
            </p>
          )}

          <p>
            {store.delivery_charge > 0
              ? `Delivery ${money(store.delivery_charge)}`
              : 'Free delivery'}

            {store.min_order_amount > 0
              ? ` · Min ${money(store.min_order_amount)}`
              : ''}
          </p>
        </div>
      </div>
    </Link>
  );
}
