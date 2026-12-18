import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api, ApiErr, type Address } from './api';
import { useApp } from './state';
import { dayName, errorText } from '../../shared/i18n';

// OpenStreetMap tiles and Nominatim reverse geocoding: free, fine for a demo's traffic.
// For production volume switch to a paid tile/geocoding plan (MapTiler, Mapbox, Google).
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const MUSCAT = { lat: 23.588, lng: 58.428 };

const pinIcon = L.divIcon({
  className: 'bz-pin',
  html: '<svg width="36" height="46" viewBox="0 0 36 46" aria-hidden="true"><path d="M18 45s15-15.3 15-27A15 15 0 0 0 3 18c0 11.7 15 27 15 27z" fill="var(--azure)" stroke="#fff" stroke-width="3"/><circle cx="18" cy="18" r="6" fill="#fff"/></svg>',
  iconSize: [36, 46],
  iconAnchor: [18, 44],
});

type Pin = { lat: number; lng: number };

export function MapPicker({ value, onChange, height = 300 }: { value: Pin | null; onChange: (p: Pin) => void; height?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const cb = useRef(onChange);
  cb.current = onChange;

  useEffect(() => {
    if (!el.current || map.current) return;
    const start = value ?? MUSCAT;
    const m = L.map(el.current, { zoomControl: true, attributionControl: true }).setView([start.lat, start.lng], value ? 17 : 12);
    L.tileLayer(TILES, { maxZoom: 19, attribution: '© OpenStreetMap contributors' }).addTo(m);
    const mk = L.marker([start.lat, start.lng], { draggable: true, icon: pinIcon, keyboard: true, title: 'Delivery pin' }).addTo(m);
    mk.on('dragend', () => { const p = mk.getLatLng(); cb.current({ lat: p.lat, lng: p.lng }); });
    m.on('click', (e: L.LeafletMouseEvent) => { mk.setLatLng(e.latlng); cb.current({ lat: e.latlng.lat, lng: e.latlng.lng }); });
    map.current = m;
    marker.current = mk;
    return () => { m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    if (!value || !map.current || !marker.current) return;
    const cur = marker.current.getLatLng();
    if (Math.abs(cur.lat - value.lat) > 1e-7 || Math.abs(cur.lng - value.lng) > 1e-7) {
      marker.current.setLatLng([value.lat, value.lng]);
      map.current.setView([value.lat, value.lng], Math.max(map.current.getZoom(), 17));
    }
  }, [value?.lat, value?.lng]);

  return <div ref={el} className="mapbox" style={{ height }} />;
}

async function reverseGeocode(p: Pin, lang: string): Promise<string> {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&lat=${p.lat}&lon=${p.lng}&accept-language=${lang}`);
    const d = await r.json();
    const a = d.address ?? {};
    return [a.road, a.neighbourhood ?? a.suburb, a.city ?? a.town ?? a.village].filter(Boolean).join(', ') || d.display_name || '';
  } catch {
    return '';
  }
}

export function AddressEditor({ address, onDone, onCancel }: { address?: Address; onDone: (id: number) => void; onCancel?: () => void }) {
  const { t, lang, token, refreshMe, name } = useApp();
  const presets = [t('labelHome'), t('labelOffice')];
  const [pin, setPin] = useState<Pin | null>(address?.lat != null ? { lat: address.lat, lng: address.lng! } : null);
  const [label, setLabel] = useState(address?.label ?? t('labelHome'));
  const [custom, setCustom] = useState(!!address && !presets.includes(address.label));
  const [building, setBuilding] = useState(address?.building ?? '');
  const [notes, setNotes] = useState(address?.notes ?? '');
  const [geoText, setGeoText] = useState(address?.geo_text ?? '');
  const [makeDefault, setMakeDefault] = useState(!address);
  const [area, setArea] = useState<{ area: any; covered: boolean } | null>(null);
  const [locating, setLocating] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!pin) return;
    let live = true;
    const h = setTimeout(async () => {
      const [n, g] = await Promise.all([api(`/api/areas/nearest?lat=${pin.lat}&lng=${pin.lng}`), reverseGeocode(pin, lang)]);
      if (!live) return;
      setArea(n);
      if (g) setGeoText(g);
    }, 400);
    return () => { live = false; clearTimeout(h); };
  }, [pin?.lat, pin?.lng]);

  const locate = () => {
    setMsg('');
    if (!navigator.geolocation) { setMsg(t('locationDenied')); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setLocating(false); setPin({ lat: p.coords.latitude, lng: p.coords.longitude }); },
      () => { setLocating(false); setMsg(t('locationDenied')); if (!pin) setPin(MUSCAT); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };
  useEffect(() => { if (!address) locate(); }, []);

  const save = async () => {
    if (!pin) { setErr(errorText(lang, 'area_required')); return; }
    setBusy(true); setErr('');
    const body = { label: label.trim() || t('labelOther'), building, notes, lat: pin.lat, lng: pin.lng, geoText, makeDefault };
    try {
      let id = address?.id;
      if (address) await api(`/api/me/addresses/${address.id}`, { token, method: 'PATCH', body });
      else id = (await api('/api/me/addresses', { token, body })).addressId;
      await refreshMe();
      onDone(id!);
    } catch (e) { setErr(errorText(lang, (e as ApiErr).code)); } finally { setBusy(false); }
  };

  return (
    <div className="addr-editor">
      <div className="maphead">
        <button type="button" className="btn btn-sm" onClick={locate} disabled={locating}>◎ {locating ? t('locating') : t('useMyLocation')}</button>
        <small className="muted">{t('pinHint')}</small>
      </div>
      <MapPicker value={pin} onChange={setPin} />
      {msg && <p className="hint">{msg}</p>}
      {area && (area.covered
        ? <p className="hint ok-hint">✓ {t('areaMatched', { a: name(area.area), r: area.area.route_code, d: area.area.delivery_days.map((d: number) => dayName(lang, d)).join(' · ') })}</p>
        : <p className="err">{t('outsideArea')}</p>)}
      {geoText && <p className="muted small">📍 {geoText}</p>}
      <div className="form">
        <div>
          <span className="flabel">{t('addressName')}</span>
          <div className="chipsel">
            {presets.map((p) => <button type="button" key={p} className={!custom && label === p ? 'chip on' : 'chip'} aria-pressed={!custom && label === p} onClick={() => { setCustom(false); setLabel(p); }}>{p}</button>)}
            <button type="button" className={custom ? 'chip on' : 'chip'} aria-pressed={custom} onClick={() => { setCustom(true); setLabel(''); }}>{t('labelOther')}</button>
          </div>
          {custom && <input aria-label={t('addressName')} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={30} placeholder="e.g. Majlis, Shop 2" />}
        </div>
        <label>{t('flat')}<input value={building} onChange={(e) => setBuilding(e.target.value)} placeholder="Villa 12, Way 3021 / Flat 4" /></label>
        <label>{t('notes')}<input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Blue gate, next to the mosque" /></label>
        {!address?.is_default && <label className="radio"><input type="checkbox" checked={makeDefault} onChange={(e) => setMakeDefault(e.target.checked)} /> {t('makeDefault')}</label>}
        {err && <p className="err" role="alert">{err}</p>}
        <div className="row">
          <button type="button" className="btn" disabled={busy || !pin || (area !== null && !area.covered)} onClick={save}>{t('saveAddress')}</button>
          {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('cancel')}</button>}
        </div>
      </div>
    </div>
  );
}

/** Address list with choose / edit / remove / default. `selectedId` + `onSelect` turn it into a picker for checkout. */
export function AddressBook({ selectedId, onSelect }: { selectedId?: number | null; onSelect?: (id: number) => void }) {
  const { t, lang, token, me, refreshMe, name } = useApp();
  const [editing, setEditing] = useState<Address | 'new' | null>(me && !me.addresses.length ? 'new' : null);
  const [err, setErr] = useState('');
  if (!me) return null;
  if (editing) {
    return <AddressEditor address={editing === 'new' ? undefined : editing}
      onDone={(id) => { setEditing(null); onSelect?.(id); }}
      onCancel={me.addresses.length ? () => setEditing(null) : undefined} />;
  }
  const remove = async (a: Address) => {
    setErr('');
    try { await api(`/api/me/addresses/${a.id}`, { token, method: 'DELETE' }); await refreshMe(); }
    catch (e) { setErr(errorText(lang, (e as ApiErr).code)); }
  };
  const setDefault = async (a: Address) => { await api(`/api/me/addresses/${a.id}`, { token, method: 'PATCH', body: { makeDefault: true } }); refreshMe(); };
  return (
    <div className="addr-list">
      {me.addresses.map((a) => {
        const sel = onSelect ? (selectedId ?? me.addresses[0]?.id) === a.id : false;
        return (
          <div key={a.id} className={sel ? 'addr on' : 'addr'}>
            {onSelect && <input type="radio" name="addr" aria-label={a.label} checked={sel} onChange={() => onSelect(a.id)} />}
            <div className="grow" onClick={() => onSelect?.(a.id)}>
              <b>{a.label}</b> {a.is_default && <span className="tag">{t('isDefault')}</span>}
              <div className="muted small">{name({ name_en: a.area_en, name_ar: a.area_ar })} · {a.route_code}{a.building && ` · ${a.building}`}</div>
              <div className="muted small">{a.lat != null ? `📍 ${a.geo_text || `${a.lat.toFixed(5)}, ${a.lng!.toFixed(5)}`}` : t('noPin')}</div>
            </div>
            <div className="addr-actions">
              <button className="link" onClick={() => setEditing(a)}>{t('edit')}</button>
              {!a.is_default && <button className="link" onClick={() => setDefault(a)}>{t('makeDefault')}</button>}
              <button className="link danger" onClick={() => remove(a)}>{t('remove')}</button>
            </div>
          </div>
        );
      })}
      {err && <p className="err" role="alert">{err}</p>}
      <button className="link" onClick={() => setEditing('new')}>+ {t('newAddress')}</button>
    </div>
  );
}
