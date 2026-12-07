import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getPincode } from '../pincode.js';

// The map (leaflet) is downloaded only when the customer starts adding / changing the pin
const MapPicker = lazy(() => import('./Mappicker.jsx'));

const LABELS = [
  { key: 'home', text: 'Home', icon: '🏠' },
  { key: 'work', text: 'Work', icon: '🏢' },
  { key: 'hotel', text: 'Hotel', icon: '🏨' },
  { key: 'other', text: 'Other', icon: '📍' },
];

// Which detail boxes show for each address type. They are joined into line1 when saving.
const FIELD_SETS = {
  home: [
    { k: 'building', placeholder: 'Flat / House no. / Building name *', required: true },
    { k: 'floor', placeholder: 'Floor (optional)' },
  ],
  work: [
    { k: 'building', placeholder: 'Office / Building name *', required: true },
    { k: 'floor', placeholder: 'Floor *', required: true },
    { k: 'tower', placeholder: 'Tower / Wing (optional)' },
  ],
  hotel: [
    { k: 'building', placeholder: 'Hotel name *', required: true },
    { k: 'floor', placeholder: 'Room no. / Floor *', required: true },
  ],
  other: [
    { k: 'building', placeholder: 'Flat / House no. / Building name *', required: true },
    { k: 'floor', placeholder: 'Floor (optional)' },
  ],
};

// Border color is kept separate so it can turn red on error
const inputBase =
  'h-12 w-full rounded-xl border bg-white px-3.5 text-base outline-none placeholder:text-slate-400';
const inputCls = (err) =>
  `${inputBase} ${err ? 'border-tomato bg-red-50 focus:border-tomato' : 'border-slate-300 focus:border-brand'}`;

const FieldError = ({ msg }) =>
  msg ? <p className="px-1 text-xs font-semibold text-tomato">{msg}</p> : null;

const joinLine1 = (label, f) => {
  const floor = f.floor.trim();
  const floorText = /^\d+$/.test(floor) ? `${label === 'hotel' ? 'Room' : 'Floor'} ${floor}` : floor;
  const tower = f.tower.trim();
  return [f.building.trim(), floorText, tower && (/^\w{1,3}$/.test(tower) ? `Tower ${tower}` : tower)]
    .filter(Boolean)
    .join(', ');
};

// Words that are not a real address
const JUNK_WORDS = new Set([
  'na', 'n/a', 'none', 'nil', 'no', 'test', 'testing', 'abc', 'abcd', 'xyz', 'asdf', 'qwerty',
  'home', 'house', 'flat', 'room', 'office', 'hotel', 'address', 'my home', 'my house', 'ghar',
]);

// Keyboard mashing ("fgnlkgnfklgfgrgwdthnjgfnj...") instead of a real name?
// No tool can prove a building exists, but these rules catch random typing.
const looksLikeGibberish = (s) => {
  const words = s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return words.some((w) => {
    if (/^\d+$/.test(w)) return false;
    if (w.length > 22) return true; // no real word is this long
    if (/^(.{3,4})\1+$/u.test(w)) return true; // "asdasd", "abcabcabc"
    if (/^[a-z]+$/.test(w)) {
      // English letters only (Hindi / Gujarati names are not checked)
      if (w.length >= 4 && !/[aeiouy]/.test(w)) return true; // no vowel at all: "ghjk"
      if (/[^aeiouy]{6,}/.test(w)) return true; // 6+ consonants in a row: "sdfghjkl"
    }
    return false;
  });
};

// Is the flat / building text a real one? Returns an error message, or '' when it looks fine.
// A flat number alone ("402") is not enough: the delivery partner needs the society / building name too.
const checkBuilding = (value, label) => {
  const s = value.trim().replace(/\s+/g, ' ');
  const what = label === 'hotel' ? 'hotel name' : label === 'work' ? 'office / building name' : 'flat / building name';
  if (s.length < 3) return `Please enter your ${what}.`;
  if (JUNK_WORDS.has(s.toLowerCase()) || /^(.)\1{2,}$/u.test(s)) return `Please enter your real ${what}.`;
  if (!/\p{L}{3,}/u.test(s)) {
    return label === 'hotel'
      ? 'Please enter the hotel name.'
      : 'Please add your society or building name along with the flat / house number (example: A-402, Lilamani Heights).';
  }
  if (looksLikeGibberish(s)) return `This does not look like a real ${what}. Please check it.`;
  return '';
};

// true on tablets / laptops / desktops (768px and wider)
function useIsWide() {
  const query = '(min-width: 768px)';
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setWide(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

// initial: existing address (edit) or null (new). Props: initial, loginMobile, isFirst, onSave, onCancel.
//  - Phones: step 1 full screen map, step 2 bottom sheet with the details.
//  - Big screens: one modal, map on the left, details on the right (moving the pin updates the address live).
//
// The map fills: area, city, pincode (always), and landmark + building (only while the customer has not typed there).
// Floor is never filled. The exact pin (lat, lng) is saved with the address for the delivery partner.
//
// Errors: shown in a sticky banner at the top of the form AND under each wrong field (red).
export default function AddressForm({ initial, loginMobile, isFirst, onSave, onCancel }) {
  const wide = useIsWide();
  const [f, setF] = useState(() => ({
    label: initial?.label || 'home',
    building: initial?.line1 || '',
    floor: '',
    tower: '',
    landmark: initial?.landmark || '',
    name: initial?.name || '',
    mobile: initial?.mobile || loginMobile || '',
    line2: initial?.line2 || '',
    city: initial?.city || '',
    pincode: initial?.pincode || getPincode() || '',
    is_default: initial ? initial.is_default : isFirst,
  }));
  const [stage, setStage] = useState(initial ? 'form' : 'map'); // phones only: map | form
  const [formSeen, setFormSeen] = useState(!!initial);
  // Exact pin. An existing address brings its own saved pin.
  const [lastPos, setLastPos] = useState(() =>
    initial?.lat != null && initial?.lng != null ? { lat: Number(initial.lat), lng: Number(initial.lng) } : null
  );
  const [manual, setManual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({}); // { building: '...', mobile: '...', general: '...' }
  const bodyRef = useRef(null);

  // Boxes the customer typed in: the map never overwrites them.
  // An existing address is already "typed", so editing it never loses what is saved.
  const touched = useRef(initial ? { building: true, landmark: true } : {});

  // Remove the error of the given fields (and the general server error)
  const clearErr = (...keys) =>
    setErrors((e) => {
      if (!keys.some((k) => e[k])) return e;
      const n = { ...e };
      keys.forEach((k) => delete n[k]);
      delete n.general;
      return n;
    });

  const set = (k) => (e) => {
    touched.current[k] = true;
    clearErr(k);
    setF((s) => ({ ...s, [k]: e.target.value }));
  };
  const setDigits = (k, max) => (e) => {
    clearErr(k);
    setF((s) => ({ ...s, [k]: e.target.value.replace(/\D/g, '').slice(0, max) }));
  };

  // Place picked on the map (pin moved or a search result chosen)
  const applyPlace = (d) => {
    setLastPos({ lat: d.lat, lng: d.lng });
    clearErr('location', 'line2', 'pincode', 'city', ...(d.house ? ['building'] : []));
    setF((s) => ({
      ...s,
      pincode: d.pincode || s.pincode,
      city: d.city || s.city,
      line2: d.area || s.line2,
      // Landmark and building: filled from the map, or cleared again if the new spot has none.
      // Once the customer types in them, they are left alone.
      building: touched.current.building ? s.building : d.house || '',
      landmark: touched.current.landmark ? s.landmark : d.landmark || '',
    }));
  };

  const cancel = () => onCancel && onCancel();

  // Big screens: Escape closes the modal
  useEffect(() => {
    if (!wide) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      if (!busy) cancel();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wide, busy]);

  // Phones, step 1: full screen map
  if (!wide && stage === 'map') {
    return (
      <Suspense fallback={null}>
        <MapPicker
          start={lastPos}
          onClose={() => (formSeen ? setStage('form') : cancel())}
          onConfirm={(p) => {
            applyPlace(p);
            setFormSeen(true);
            setStage('form');
          }}
        />
      </Suspense>
    );
  }

  const fields = FIELD_SETS[f.label] || FIELD_SETS.other;
  const placeOk = /^\d{6}$/.test(f.pincode) && f.city.trim() && f.line2.trim();
  const showManual = manual || !placeOk || !!(errors.line2 || errors.pincode || errors.city);

  // The map found the spot but not the building name: ask the customer to type it
  const buildingMissing = !!lastPos && !touched.current.building && !f.building.trim();

  // Collects ALL errors at once: { fieldKey: message }
  const validate = () => {
    const e = {};
    const t = (v) => v.trim();

    for (const fd of fields) {
      if (fd.required && !t(f[fd.k])) {
        e[fd.k] = `${fd.placeholder.replace(/ \*$/, '')} is required.`;
      }
    }
    // Real flat / society name, not a random word
    if (!e.building) {
      const b = checkBuilding(f.building, f.label);
      if (b) e.building = b;
    }
    // The delivery partner navigates to this exact pin, so it is a must
    if (!lastPos) {
      e.location = 'Please set your exact location on the map. The delivery partner uses this pin to reach you.';
    }
    if (!t(f.line2)) e.line2 = 'Enter area / street, or pick your location on the map.';
    if (!/^\d{6}$/.test(f.pincode)) e.pincode = 'Enter a valid 6 digit pincode.';
    if (!t(f.city)) e.city = 'Enter your city.';
    if (!t(f.name)) e.name = 'Enter your name.';
    if (!/^[6-9]\d{9}$/.test(f.mobile)) e.mobile = 'Enter a valid 10 digit mobile number (starting with 6-9).';

    if (!e.building && joinLine1(f.label, f).length > 150) {
      e.building = 'Address details are too long. Please shorten them.';
    }
    return e;
  };

  // Show errors, then scroll to + focus the first wrong field
  const showErrors = (e) => {
    setErrors(e);
    requestAnimationFrame(() => {
      const el = bodyRef.current?.querySelector('[data-err="true"]');
      if (el) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        if (el.focus) el.focus({ preventScroll: true });
      } else {
        bodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  };

  const submit = async (ev) => {
    ev.preventDefault();
    if (busy) return;

    const e = validate();
    if (Object.keys(e).length) return showErrors(e);

    const t = (v) => v.trim();
    const line1 = joinLine1(f.label, f);

    setBusy(true);
    setErrors({});
    try {
      await onSave({
        label: f.label,
        name: t(f.name),
        mobile: f.mobile,
        line1,
        line2: t(f.line2),
        landmark: t(f.landmark) || null,
        city: t(f.city),
        pincode: f.pincode,
        is_default: !!f.is_default,
        // Exact spot, for the delivery partner and the tracking.
        lat: Number(Number(lastPos.lat).toFixed(6)),
        lng: Number(Number(lastPos.lng).toFixed(6)),
      });
    } catch (err) {
      setBusy(false);
      showErrors({ general: err.message || 'Could not save the address. Please try again.' });
    }
  };

  const errorCount = Object.keys(errors).length;

  const formEl = (
    <form
      onSubmit={submit}
      noValidate
      onClick={(e) => e.stopPropagation()}
      className={
        wide
          ? 'flex min-h-0 min-w-0 flex-1 flex-col'
          : 'flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white'
      }
    >
      {/* Header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 px-4">
        <h2 className="text-lg font-extrabold">Enter complete address</h2>
        <button
          type="button"
          onClick={cancel}
          disabled={busy}
          aria-label="Close"
          className="grid size-9 place-items-center rounded-full active:bg-slate-100"
        >
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      {/* Body */}
      <div ref={bodyRef} className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto px-4 pb-4">
        {/* Error banner: always visible at the top, even after scrolling */}
        {errorCount > 0 && (
          <div role="alert" className="sticky top-0 z-10 -mx-4 border-b border-red-200 bg-red-50 px-4 py-3">
            {errors.general ? (
              <p className="text-sm font-semibold text-tomato">{errors.general}</p>
            ) : (
              <>
                <p className="text-sm font-extrabold text-tomato">
                  {errorCount === 1 ? '' : `Please fix these ${errorCount} things:`}
                </p>
                <ul className="mt-1 list-disc pl-5 text-xs font-semibold text-tomato">
                  {Object.values(errors).map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        <div className="h-1" />

        {/* Phones: place picked on the map + Change */}
        {!wide && (
          <div className="grid gap-1">
            <div
              data-err={!!errors.location}
              tabIndex={-1}
              className={`flex items-center gap-3 rounded-xl border p-3 outline-none ${
                errors.location ? 'border-tomato bg-red-50' : 'border-slate-200 bg-slate-50'
              }`}
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-slate-800 text-white">
                <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true">
                  <path d="M12 2a7 7 0 00-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 00-7-7zm0 9.5A2.5 2.5 0 119.5 9 2.5 2.5 0 0112 11.5z" />
                </svg>
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-extrabold">{f.line2 || 'Location not set'}</p>
                <p className="truncate text-xs text-slate-500">{[f.city, f.pincode].filter(Boolean).join(' - ')}</p>
              </div>
              <button type="button" onClick={() => setStage('map')} className="shrink-0 px-1 text-sm font-extrabold text-brand-dark">
                Change
              </button>
            </div>
            <FieldError msg={errors.location} />
          </div>
        )}

        {showManual ? (
          <div className="grid gap-3 rounded-xl border border-dashed border-slate-300 p-3">
            <div className="grid gap-1">
              <input data-err={!!errors.line2} className={inputCls(errors.line2)} placeholder="Area / street *" value={f.line2} onChange={set('line2')} autoComplete="address-line2" maxLength={150} />
              <FieldError msg={errors.line2} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1">
                <input data-err={!!errors.pincode} className={inputCls(errors.pincode)} placeholder="Pincode *" value={f.pincode} onChange={setDigits('pincode', 6)} inputMode="numeric" autoComplete="postal-code" />
                <FieldError msg={errors.pincode} />
              </div>
              <div className="grid gap-1">
                <input data-err={!!errors.city} className={inputCls(errors.city)} placeholder="City *" value={f.city} onChange={set('city')} autoComplete="address-level2" maxLength={60} />
                <FieldError msg={errors.city} />
              </div>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setManual(true)} className="justify-self-start text-xs font-bold text-slate-500 underline">
            Edit area, city or pincode
          </button>
        )}

        <p className="mt-1 text-sm text-slate-600">Save address as *</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Address type">
          {LABELS.map((l) => (
            <button
              key={l.key}
              type="button"
              aria-pressed={f.label === l.key}
              onClick={() => {
                setErrors({});
                setF((s) => ({ ...s, label: l.key }));
              }}
              className={`flex h-11 items-center gap-1.5 rounded-xl border px-3 text-sm font-bold ${
                f.label === l.key ? 'border-brand bg-brand-soft text-brand-dark' : 'border-slate-200 text-slate-700'
              }`}
            >
              <span aria-hidden="true">{l.icon}</span>
              {l.text}
            </button>
          ))}
        </div>

        {fields.map((fd, i) => (
          <div key={`${f.label}-${fd.k}`} className="grid gap-1">
            <input
              data-err={!!errors[fd.k]}
              className={inputCls(errors[fd.k])}
              placeholder={fd.placeholder}
              value={f[fd.k]}
              onChange={set(fd.k)}
              maxLength={80}
              enterKeyHint="next"
            />
            <FieldError msg={errors[fd.k]} />
            {i === 0 && !errors[fd.k] && buildingMissing && (
              <p className="px-1 text-xs font-semibold text-slate-500">
                The map could not find the building name here. Please type it.
              </p>
            )}
            {i === 0 && !errors[fd.k] && !buildingMissing && (f.label === 'home' || f.label === 'other') && (
              <p className="px-1 text-xs text-slate-500">Include your society or building name, like "A-402, Lilamani Heights".</p>
            )}
          </div>
        ))}
        <input
          className={inputCls(false)}
          placeholder="Nearby landmark (optional)"
          value={f.landmark}
          onChange={set('landmark')}
          maxLength={100}
          enterKeyHint="next"
        />

        <p className="mt-2 text-sm text-slate-600">Enter your details for seamless delivery experience</p>
        <div className="grid gap-1">
          <input data-err={!!errors.name} className={inputCls(errors.name)} placeholder="Your name *" value={f.name} onChange={set('name')} autoComplete="name" maxLength={60} enterKeyHint="next" />
          <FieldError msg={errors.name} />
        </div>
        <div className="grid gap-1">
          <input
            data-err={!!errors.mobile}
            className={inputCls(errors.mobile)}
            placeholder="Your phone number *"
            value={f.mobile}
            onChange={setDigits('mobile', 10)}
            inputMode="numeric"
            autoComplete="tel-national"
          />
          <FieldError msg={errors.mobile} />
        </div>

        {!isFirst && !initial?.is_default && (
          <label className="flex h-11 items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              checked={f.is_default}
              onChange={(e) => setF((s) => ({ ...s, is_default: e.target.checked }))}
              className="size-5 accent-brand"
            />
            Make this my default address
          </label>
        )}
      </div>

      {/* Footer */}
      <div className="shrink-0 border-t border-slate-200 bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <button
          type="submit"
          disabled={busy}
          className="h-14 w-full rounded-xl bg-brand text-[17px] font-extrabold text-white active:bg-brand-dark disabled:bg-slate-300"
        >
          {busy ? 'Saving...' : 'Save Address'}
        </button>
      </div>
    </form>
  );

  // Big screens: map on the left, details on the right, one modal
  if (wide) {
    return createPortal(
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Enter complete address"
        onClick={cancel}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex h-[min(88vh,700px)] w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl"
        >
          <div className="w-[46%] shrink-0 border-r border-slate-200">
            <Suspense fallback={<div className="h-full w-full animate-pulse bg-slate-100" />}>
              <MapPicker embedded autoLocate={!initial} start={lastPos} onPlace={applyPlace} />
            </Suspense>
          </div>
          {formEl}
        </div>
      </div>,
      document.body
    );
  }

  // Phones, step 2: bottom sheet
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50"
      role="dialog"
      aria-modal="true"
      aria-label="Enter complete address"
      onClick={cancel}
    >
      {formEl}
    </div>,
    document.body
  );
}