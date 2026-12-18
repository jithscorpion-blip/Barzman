// Back-office operations screens: planning board with map, stock, driver roster, customer master, settings.
import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api, ApiErr } from '../api';
import { useApp } from '../state';
import { MapPicker } from '../address';
import { addBaseLayer, roadPath } from '../maps';
import { STOCK_REASONS, errorText, fmtDate, hhmm, omr, slotLabel } from '../../../shared/i18n';

type Tok = { token: string };
const vanClass = (i: number) => `van-${i % 6}`;
const today = () => new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// ---------- Planning ----------

function PlanMap({ plan }: { plan: any }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const fitKey = useRef('');
  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current).setView([23.62, 58.25], 10);
    addBaseLayer(m);
    map.current = m;
    layer.current = L.layerGroup().addTo(m);
    return () => { m.remove(); map.current = null; };
  }, []);
  useEffect(() => {
    const m = map.current;
    const g = layer.current;
    if (!m || !g || !plan) return;
    g.clearLayers();
    const depot: [number, number] = [plan.warehouse.lat, plan.warehouse.lng];
    const pts: [number, number][] = [depot];
    L.marker(depot, { icon: L.divIcon({ className: '', html: '<div class="bz-depot">WH</div>', iconSize: [34, 34], iconAnchor: [17, 17] }), title: plan.warehouse.name_en }).addTo(g);
    let live = true;
    plan.runs.forEach((r: any, i: number) => {
      const line: [number, number][] = [depot, ...r.stops.map((s: any) => [s.lat, s.lng] as [number, number]), depot];
      if (r.stops.length) {
        // Straight dashed line first, replaced by the road route when it arrives.
        const pl = L.polyline(line, { className: `vline pending ${vanClass(i)}` }).addTo(g);
        roadPath(line).then((road) => { if (live && road) { pl.setLatLngs(road); pl.getElement()?.classList.remove('pending'); } });
      }
      r.stops.forEach((s: any) => {
        pts.push([s.lat, s.lng]);
        L.marker([s.lat, s.lng], {
          icon: L.divIcon({ className: '', html: `<div class="bz-stop ${vanClass(i)}">${s.seq}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }),
          title: `${r.vanNo} · ${s.seq} · ${s.number}`,
        }).bindTooltip(`${r.vanNo} #${s.seq} · ${s.number}<br>${s.customer_name || ''} · ${s.area_en}<br>ETA ${hhmm(s.etaMin)} · EF ${s.ef}`).addTo(g);
      });
    });
    // Live van position from the driver app's GPS (last 15 minutes).
    plan.runs.forEach((r: any, i: number) => {
      if (!r.live) return;
      L.marker([r.live.lat, r.live.lng], {
        icon: L.divIcon({ className: '', html: `<div class="bz-van ${vanClass(i)}">${r.vanNo}</div>`, iconSize: [64, 26], iconAnchor: [32, 13] }),
        zIndexOffset: 1000, title: `${r.vanNo} · live`,
      }).bindTooltip(`${r.vanNo} · ${r.driverName}<br>GPS ${new Date(r.live.at).toLocaleTimeString('en-GB', { timeZone: 'Asia/Muscat', hour: '2-digit', minute: '2-digit' })}`).addTo(g);
    });
    plan.unassigned.forEach((s: any) => {
      pts.push([s.lat, s.lng]);
      L.circleMarker([s.lat, s.lng], { radius: 9, className: 'vline unassigned' }).bindTooltip(`${s.number} · not on a van`).addTo(g);
    });
    m.invalidateSize();
    // Re-fit only when the day or warehouse changes, not on every live refresh.
    const key = `${plan.date}|${plan.warehouse.id}|${pts.length}`;
    if (fitKey.current !== key) {
      fitKey.current = key;
      if (pts.length > 1) m.fitBounds(L.latLngBounds(pts).pad(0.1)); else m.setView(depot, 11);
    }
    return () => { live = false; };
  }, [plan]);
  return <div ref={el} className="mapbox plan-map" />;
}

export function Planning({ token }: Tok) {
  const { t, lang } = useApp();
  const [date, setDate] = useState(today());
  const [whs, setWhs] = useState<any[]>([]);
  const [wh, setWh] = useState('');
  const [plan, setPlan] = useState<any>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/api/admin/warehouses', { token }).then((w) => { setWhs(w); setWh(w[0]?.id ?? ''); });
  }, [token]);
  const load = async () => {
    if (!wh) return;
    setErr('');
    try { setPlan(await api(`/api/admin/plan?${new URLSearchParams({ date, warehouseId: wh })}`, { token })); }
    catch (e) { setErr(errorText(lang, (e as ApiErr).code)); }
  };
  useEffect(() => { load(); }, [date, wh]);
  // While any van is on route, refresh every 20 s so live positions and delivered stops move.
  const onRoute = !!plan?.runs.some((r: any) => r.started && !r.closed);
  useEffect(() => {
    if (!onRoute) return;
    const h = setInterval(() => { api(`/api/admin/plan?${new URLSearchParams({ date, warehouseId: wh })}`, { token }).then(setPlan).catch(() => {}); }, 20_000);
    return () => clearInterval(h);
  }, [onRoute, date, wh, token]);
  const act = async (path: string, body: object) => {
    setBusy(true); setErr('');
    try { setPlan(await api(path, { token, body })); } catch (e) { setErr(errorText(lang, (e as ApiErr).code)); } finally { setBusy(false); }
  };
  const bucket = { date, warehouseId: wh };
  const [slotPick, setSlotPick] = useState('');
  const stopCount = plan ? plan.runs.reduce((a: number, r: any) => a + r.stops.length, 0) + plan.unassigned.length : 0;

  return (
    <>
      <section className="card">
        <div className="bo-filters noprint">
          <label className="inline">{t('bo_date')} <input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <button className="btn btn-ghost btn-sm" onClick={() => setDate(addDays(date, 1))}>+1</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setDate(addDays(date, -1))}>−1</button>
          {whs.length > 1 && <select value={wh} onChange={(e) => setWh(e.target.value)} aria-label={t('bo_warehouse')}>{whs.map((w) => <option key={w.id} value={w.id}>{lang === 'ar' ? w.name_ar : w.name_en}</option>)}</select>}
          <div className="grow" />
          {plan && !plan.frozen && <select value={slotPick || plan.slots[0]?.id} onChange={(e) => setSlotPick(e.target.value)} aria-label={t('bo_slot')}>{plan.slots.map((x: any) => <option key={x.id} value={x.id}>{slotLabel(x.label)}</option>)}</select>}
          {plan && !plan.frozen && <button className="btn btn-ghost btn-sm" disabled={busy} title={t('bo_demoNote')} onClick={async () => { setBusy(true); try { const r = await api('/api/admin/demo/orders', { token, body: { date, slotId: slotPick || plan.slots[0]?.id, count: 12 } }); if (r.stoppedBy) setErr(errorText(lang, r.stoppedBy)); } finally { setBusy(false); load(); } }}>{t('bo_demoOrders')}</button>}
          {plan && !plan.frozen && <button className="btn btn-sm" disabled={busy || !stopCount} onClick={() => act('/api/admin/plan/replan', bucket)}>{t('bo_replan')}</button>}
          {plan && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => act('/api/admin/plan/freeze', { ...bucket, frozen: !plan.frozen })}>{plan.frozen ? t('bo_unfreeze') : t('bo_freeze')}</button>}
          {plan?.frozen && <button className="btn btn-ghost btn-sm" onClick={() => window.print()}>{t('bo_print')}</button>}
        </div>
        {err && <p className="err" role="alert">{err}</p>}
        <small className="muted">{t('bo_travelNote')}</small>
      </section>
      {plan && (
        <div className="plan">
          <section className="card noprint"><PlanMap plan={plan} /></section>
          <section className="runs">
            <div className="row"><b>{lang === 'ar' ? plan.warehouse.name_ar : plan.warehouse.name_en} · {fmtDate(lang, plan.date)}</b>{plan.frozen && <span className="frozen-pill">{t('bo_frozen')}</span>}</div>
            <div className="row">{plan.slots.map((x: any) => <span key={x.id} className="sbadge">{slotLabel(x.label)} · {x.orders}</span>)}</div>
            {!stopCount && <p className="muted">{t('bo_noOrdersSlot')}</p>}
            {plan.unassigned.length > 0 && (
              <div className="run" style={{ ['--van' as any]: 'var(--err)' }}>
                <h4>{t('bo_unassigned')} · {plan.unassigned.length}</h4>
                {plan.unassigned.map((s: any) => (
                  <div key={s.id} className="stoprow"><span className="seq">!</span><span>{s.number} · {s.area_en}<br /><small className="muted">{slotLabel(s.slot)} · {s.summary}</small></span>
                    {!plan.frozen && <MoveSel runs={plan.runs} zone={s.territory_id} value={0} onChange={(d) => act('/api/admin/plan/move', { orderId: s.id, driverId: d })} />}</div>
                ))}
              </div>
            )}
            {plan.runs.map((r: any, i: number) => (
              <div key={r.driverId} className={`run ${vanClass(i)}`}>
                <h4><span className="seq">{i + 1}</span>{r.vanNo} · {r.driverName}{r.late > 0 && <span className="over-pill">{t('bo_late', { n: r.late })}</span>}{r.overEf > 0 && <span className="over-pill">{t('bo_over', { n: `EF ${r.overEf}` })}</span>}{r.overShift > 0 && <span className="over-pill">{t('bo_over', { n: t('bo_minutes', { n: r.overShift }) })}</span>}</h4>
                <small className="muted">{t('bo_stops')} {r.stops.length}{r.stops.length > 0 && <> · {t('bo_depart')} {hhmm(r.departMin)} · {t('bo_back')} {hhmm(r.returnMin)} · {t('bo_drive', { n: r.driveMin })}</>}</small>
                {(r.live || r.loadChecked || r.closed) && (
                  <div className="row day-pills">
                    {r.live && <span className="sbadge live-pill">● {t('bo_liveVan')}</span>}
                    {r.loadChecked && <span className={r.loadMismatch ? 'over-pill' : 'sbadge'}>{r.loadMismatch ? t('bo_loadMismatch') : t('bo_loadChecked')}</span>}
                    {r.started && !r.closed && <span className="sbadge">{t('bo_onRoute')}</span>}
                    {r.closed && <span className="sbadge">{t('bo_dayClosed')}</span>}
                    {r.cashVarianceBaisa != null && <span className={r.cashVarianceBaisa === 0 ? 'sbadge' : 'over-pill'}>{t('bo_cashVar', { v: (r.cashVarianceBaisa > 0 ? '+' : '') + omr(r.cashVarianceBaisa, lang) })}</span>}
                  </div>
                )}
                <br /><small className="muted">{t('bo_territory')}: {r.territory ? (lang === 'ar' ? r.territory.name_ar : r.territory.name_en) : t('bo_territoryNone')}{r.territoryPinned && ` · ${t('bo_territoryPinned')}`}</small>{r.mixed > 0 && <span className="over-pill">{t('bo_mixed', { n: r.mixed })}</span>}
                {r.offSlots.length > 0 && <><br /><small className="muted">{t('bo_offDuty')}: {r.offSlots.map(slotLabel).join(', ')}</small></>}
                {r.stops.length > 0 && <div className={r.overShift > 0 ? 'meter over' : 'meter'}><i style={{ width: `${Math.min(100, (100 * (r.returnMin - r.departMin)) / r.maxShiftMin)}%` }} /></div>}
                <small className="muted">{t('bo_efUsed', { u: r.ef.toFixed(1), c: r.capEf })}</small>
                <div className={r.overEf > 0 ? 'meter over' : 'meter'}><i style={{ width: `${Math.min(100, (100 * r.ef) / r.capEf)}%` }} /></div>
                {r.stops.map((s: any) => (
                  <div key={s.id} className="stoprow">
                    <span className="seq">{s.seq}</span>
                    <span className={s.late ? 'err' : ''}>{hhmm(s.etaMin)} · {s.number} · {s.area_en}<br /><small className="muted">{slotLabel(s.slot)} · {s.customer_name || s.customer_code} · {s.summary} · EF {s.ef}</small></span>
                    {!plan.frozen && ['placed', 'confirmed'].includes(s.status) && <MoveSel runs={plan.runs} zone={s.territory_id} value={r.driverId} onChange={(d) => act('/api/admin/plan/move', { orderId: s.id, driverId: d })} />}
                  </div>
                ))}
              </div>
            ))}
            {plan.loadSheet.length > 0 && <LoadSheet plan={plan} />}
          </section>
        </div>
      )}
    </>
  );
}

/** Only vans that serve the stop's territory, or have none yet, are offered: a van never mixes territories. */
function MoveSel({ runs, zone, value, onChange }: { runs: any[]; zone: string | null; value: number; onChange: (driverId: number) => void }) {
  const { t } = useApp();
  const ok = runs.filter((r) => r.driverId === value || r.territoryId == null || r.territoryId === (zone ?? ''));
  return (
    <select value={value || ''} onChange={(e) => onChange(Number(e.target.value))} aria-label={t('bo_moveTo')}>
      {!value && <option value="">{t('bo_moveTo')}</option>}
      {ok.map((r) => <option key={r.driverId} value={r.driverId}>{r.vanNo}</option>)}
    </select>
  );
}

function LoadSheet({ plan }: { plan: any }) {
  const { t, lang } = useApp();
  return (
    <div className="run loadsheet">
      <h4>{t('bo_loadSheet')} · {fmtDate(lang, plan.date)}</h4>
      {plan.runs.filter((r: any) => r.stops.length).map((r: any) => (
        <div key={r.driverId}>
          <b>{r.vanNo} · {r.driverName}</b>
          <table><tbody>{plan.loadSheet.filter((l: any) => l.driver_id === r.driverId).map((l: any) => (
            <tr key={l.product_id}><td>{l.sku}</td><td>{lang === 'ar' ? l.name_ar : l.name_en}</td><td>{l.qty}</td></tr>
          ))}</tbody></table>
        </div>
      ))}
    </div>
  );
}

// ---------- Stock ----------

export function Stock({ token }: Tok) {
  const { t, lang } = useApp();
  const [data, setData] = useState<any>(null);
  const [form, setForm] = useState({ productId: 'p025', qty: 50, reason: 'production_receipt' as string, note: '' });
  const [err, setErr] = useState('');
  const load = async () => setData(await api('/api/admin/stock', { token }));
  useEffect(() => { load(); }, [token]);
  const post = async () => {
    setErr('');
    try { await api('/api/admin/stock/adjust', { token, body: { warehouseId: data.warehouse, ...form } }); await load(); }
    catch (e) { setErr(errorText(lang, (e as ApiErr).code)); }
  };
  const setUpp = async (id: string, upp: number) => {
    try { await api(`/api/admin/products/${id}`, { token, method: 'PATCH', body: { upp } }); await load(); } catch (e) { setErr(errorText(lang, (e as ApiErr).code)); }
  };
  if (!data) return null;
  return (
    <div className="bo-grid2">
      <section className="card bo-table"><div className="tscroll">
        <table>
          <thead><tr><th>SKU</th><th>{t('product')}</th><th>{t('bo_onHand')}</th><th>{t('bo_reserved')}</th><th>{t('bo_available')}</th><th>{t('bo_upp')}</th><th>{t('bo_ef')}</th></tr></thead>
          <tbody>{data.rows.map((r: any) => (
            <tr key={r.product_id}>
              <td>{r.sku}</td><td>{lang === 'ar' ? r.name_ar : r.name_en}</td><td>{r.on_hand}</td><td>{r.reserved}</td>
              <td>{r.available <= 0 ? <span className="stock-out">{t('outOfStock')}</span> : r.available}</td>
              <td><input className="tbl-input" type="number" min={1} defaultValue={r.upp} aria-label={`${r.sku} ${t('bo_upp')}`} onBlur={(e) => Number(e.target.value) !== r.upp && setUpp(r.product_id, Number(e.target.value))} /></td>
              <td>{r.ef.toFixed(3)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div><small className="muted">EF = {data.baseUpp} / {t('bo_upp')}</small></section>
      <section className="card">
        <h3>{t('bo_adjust')}</h3>
        <div className="formgrid">
          <label>{t('product')}<select value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })}>{data.rows.map((r: any) => <option key={r.product_id} value={r.product_id}>{r.sku}</option>)}</select></label>
          <label>{t('reasonCode')}<select value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })}>{STOCK_REASONS.map((r) => <option key={r} value={r}>{t(`stock_${r}` as any)}</option>)}</select></label>
          <label>{t('bo_qty')}<input type="number" value={form.qty} onChange={(e) => setForm({ ...form, qty: Number(e.target.value) })} /></label>
          <label>{t('notes')}<input value={form.note} maxLength={120} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
        </div>
        <p><button className="btn btn-sm" disabled={!form.qty} onClick={post}>{t('bo_post')}</button></p>
        {err && <p className="err" role="alert">{err}</p>}
        <h3>{t('bo_movements')}</h3>
        <div className="tscroll"><table><tbody>{data.ledger.map((l: any) => (
          <tr key={l.id}><td>{new Date(l.at).toLocaleString(lang === 'ar' ? 'ar-OM' : 'en-GB', { timeZone: 'Asia/Muscat', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td>{l.sku}</td><td>{l.qty_delta > 0 ? `+${l.qty_delta}` : l.qty_delta}</td><td>{l.on_hand_after}</td><td><small className="muted">{l.kind} · {l.reason}</small></td></tr>
        ))}</tbody></table></div>
      </section>
    </div>
  );
}

// ---------- Roster ----------

/**
 * One table: a row per van (driver, territory, pallets, active) and one tap per day to put the van
 * on or off for the whole day. Stops already on a van taken off go back to planning.
 */
export function Roster({ token }: Tok) {
  const { t, lang } = useApp();
  const [data, setData] = useState<any>(null);
  const [terr, setTerr] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const load = async () => setData(await api('/api/admin/roster', { token }));
  useEffect(() => { load(); api('/api/admin/territories', { token }).then((r) => setTerr(r.territories)); }, [token]);
  const off = useMemo(() => new Set((data?.off ?? []).map((o: any) => `${o.day}|${o.driver_id}|${o.slot_id}`)), [data]);
  if (!data) return null;
  const offSlots = (day: string, d: number) => data.slots.filter((s: any) => off.has(`${day}|${d}|${s.id}`)).length;
  const stops = (day: string, d: number) => data.load.filter((l: any) => l.day === day && l.driver_id === d).reduce((a: number, l: any) => a + l.stops, 0);
  const patch = async (id: number, body: object) => {
    setErr('');
    try { await api(`/api/admin/drivers/${id}`, { token, method: 'PATCH', body }); load(); } catch (e) { setErr(errorText(lang, (e as ApiErr).code)); }
  };
  // A partly-off day turns fully on; a fully-on day turns fully off.
  const toggleDay = async (day: string, d: number) => {
    const goOff = offSlots(day, d) === 0;
    setBusy(`${day}|${d}`);
    try { for (const s of data.slots) await api('/api/admin/roster', { token, body: { day, driverId: d, slotId: s.id, off: goOff } }); }
    finally { setBusy(''); load(); }
  };
  return (
    <section className="card bo-table">
      <h3>{t('bo_roster')}</h3>
      <small className="muted">{t('bo_rosterHint')}</small>
      <div className="tscroll"><table className="roster">
        <thead><tr><th>{t('van')}</th><th>{t('bo_territory')}</th><th>{t('bo_pallets')}</th><th>{t('active')}</th>
          {data.days.map((day: string) => <th key={day}>{fmtDate(lang, day)}</th>)}</tr></thead>
        <tbody>{data.drivers.map((d: any) => (
          <tr key={d.id} className={d.active ? '' : 'is-inactive'}>
            <td><b>{d.van_no}</b><br /><small className="muted">{d.name}</small></td>
            <td><select value={d.territory_id ?? ''} aria-label={`${d.van_no} ${t('bo_territory')}`} onChange={(e) => patch(d.id, { territoryId: e.target.value || null })}>
              <option value="">{t('bo_territoryAuto')}</option>
              {terr.map((x) => <option key={x.id} value={x.id}>{lang === 'ar' ? x.name_ar : x.name_en}</option>)}
            </select></td>
            <td><input className="tbl-input narrow" type="number" min={1} max={30} defaultValue={d.pallets} aria-label={`${d.van_no} ${t('bo_pallets')}`} onBlur={(e) => Number(e.target.value) !== d.pallets && patch(d.id, { pallets: Number(e.target.value) })} /><br /><small className="muted">EF {d.pallets * data.baseUpp}</small></td>
            <td><input type="checkbox" checked={d.active} onChange={(e) => patch(d.id, { active: e.target.checked })} aria-label={`${d.van_no} ${t('active')}`} style={{ width: 22, height: 22 }} /></td>
            {data.days.map((day: string) => {
              const n = offSlots(day, d.id);
              const state = !d.active || n === data.slots.length ? 'off' : n > 0 ? 'part' : 'on';
              const k = stops(day, d.id);
              return <td key={day}><button className={`rcell ${state === 'on' ? '' : state}`} disabled={!d.active || busy === `${day}|${d.id}`} aria-pressed={state !== 'off'}
                aria-label={`${d.van_no} ${fmtDate(lang, day)}`} onClick={() => toggleDay(day, d.id)}>
                {state === 'off' ? t('bo_dayOff') : state === 'part' ? t('bo_partDay') : k ? t('bo_stopsN', { n: k }) : t('bo_dayOn')}</button></td>;
            })}
          </tr>
        ))}</tbody>
      </table></div>
      <small className="muted">{t('bo_territoryHint')}</small>
      {err && <p className="err">{err}</p>}
    </section>
  );
}

// ---------- Customer master ----------

export function Customers({ token }: Tok) {
  const { t, lang } = useApp();
  const [list, setList] = useState<any[]>([]);
  const [qs, setQs] = useState('');
  const [sel, setSel] = useState<any>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const load = async () => setList(await api('/api/admin/customers', { token }));
  useEffect(() => { load(); }, [token]);
  const open = async (id: number) => { setMsg(''); setErr(''); setSel(await api(`/api/admin/customers/${id}`, { token })); };
  const save = async () => {
    setErr('');
    const body = { name: sel.name, ctype: sel.ctype, status: sel.status, payTerms: sel.pay_terms, creditLimitBaisa: Math.round(Number(sel.credit_limit_baisa)), notes: sel.notes };
    try {
      if (sel.id) await api(`/api/admin/customers/${sel.id}`, { token, method: 'PATCH', body });
      else { const r = await api('/api/admin/customers', { token, body: { ...body, phone: sel.phone } }); await open(r.id); }
      setMsg(t('bo_saved')); load();
    } catch (e) { setErr(errorText(lang, (e as ApiErr).code)); }
  };
  const shown = list.filter((c) => !qs || `${c.name} ${c.phone} ${c.code}`.toLowerCase().includes(qs.toLowerCase()));
  return (
    <div className="bo-split">
      <section className="card bo-table">
        <div className="bo-filters"><input placeholder={t('bo_search')} aria-label={t('bo_search')} value={qs} onChange={(e) => setQs(e.target.value)} />
          <button className="btn btn-sm" onClick={() => { setMsg(''); setSel({ phone: '', name: '', ctype: 'office', status: 'active', pay_terms: 'credit', credit_limit_baisa: 0, notes: '' }); }}>{t('bo_newCustomer')}</button></div>
        <div className="tscroll"><table>
          <thead><tr><th>{t('bo_code')}</th><th>{t('bo_customer')}</th><th>{t('bo_type')}</th><th>{t('bo_terms')}</th><th>{t('emptiesWithYou')}</th><th>{t('depositHeld')}</th><th>{t('walletBalance')}</th><th>{t('nav_orders')}</th><th>NetSuite</th></tr></thead>
          <tbody>{shown.map((c) => (
            <tr key={c.id} className={sel?.id === c.id ? 'on' : ''} onClick={() => open(c.id)}>
              <td><button className="link" onClick={() => open(c.id)}>{c.code}</button></td>
              <td>{c.name || '–'}<br /><small className="muted" dir="ltr">{c.phone}</small></td>
              <td>{t(`ctype_${c.ctype}` as any)}<br /><small className="muted">{t(`cstatus_${c.status}` as any)}</small></td>
              <td>{t(`terms_${c.pay_terms}` as any)}</td>
              <td>{c.bottles_held}</td><td>{omr(c.deposit_baisa, lang)}</td><td>{omr(c.wallet_baisa, lang)}</td><td>{c.orders}</td>
              <td><span className="ns-pill" title={t('nsPlaceholder')}>{t('nsPending')}</span></td>
            </tr>
          ))}</tbody>
        </table></div>
      </section>
      {sel && (
        <section className="card bo-detail">
          <h3>{sel.id ? sel.code : t('bo_newCustomer')}</h3>
          <div className="formgrid">
            {!sel.id && <label>{t('phone')}<input dir="ltr" value={sel.phone} onChange={(e) => setSel({ ...sel, phone: e.target.value })} /></label>}
            <label>{t('yourName')}<input value={sel.name} onChange={(e) => setSel({ ...sel, name: e.target.value })} /></label>
            <label>{t('bo_type')}<select value={sel.ctype} onChange={(e) => setSel({ ...sel, ctype: e.target.value })}>{['home', 'office', 'b2b'].map((x) => <option key={x} value={x}>{t(`ctype_${x}` as any)}</option>)}</select></label>
            <label>{t('bo_status')}<select value={sel.status} onChange={(e) => setSel({ ...sel, status: e.target.value })}>{['active', 'on_hold', 'closed'].map((x) => <option key={x} value={x}>{t(`cstatus_${x}` as any)}</option>)}</select></label>
            <label>{t('bo_terms')}<select value={sel.pay_terms} onChange={(e) => setSel({ ...sel, pay_terms: e.target.value })}>{['prepaid', 'cod', 'credit'].map((x) => <option key={x} value={x}>{t(`terms_${x}` as any)}</option>)}</select></label>
            <label>{t('bo_creditLimit')}<input type="number" min={0} step={0.001} value={(sel.credit_limit_baisa / 1000).toFixed(3)} onChange={(e) => setSel({ ...sel, credit_limit_baisa: Math.round(Number(e.target.value) * 1000) })} /></label>
          </div>
          <label className="form">{t('notes')}<input value={sel.notes} maxLength={300} onChange={(e) => setSel({ ...sel, notes: e.target.value })} /></label>
          {sel.id && <>
            <p className="muted">{t('bo_source')}: {sel.source} · <span dir="ltr">{sel.phone}</span><br />{t('bo_nsId')}: <span className="ns-pill" title={t('nsPlaceholder')}>{t('nsPending')}</span></p>
            <div className="sumrow"><span>{t('walletBalance')}</span><span>{omr(sel.wallet_baisa, lang)}</span></div>
            <div className="sumrow"><span>{t('depositHeld')}</span><span>{omr(sel.deposit_baisa, lang)}</span></div>
            <div className="sumrow"><span>{t('emptiesWithYou')}</span><span>{sel.bottles_held}</span></div>
            {sel.addresses.map((a: any) => <p key={a.id} className="muted">📍 {a.label} · {a.area_en} · {a.building}</p>)}
          </>}
          <button className="btn btn-sm" onClick={save}>{t('save')}</button>
          {msg && <p className="ok" role="status">{msg}</p>}
          {err && <p className="err" role="alert">{err}</p>}
        </section>
      )}
    </div>
  );
}

// ---------- Settings: warehouse pin, slots, planning rules ----------

export function Settings({ token }: Tok) {
  const { t, lang } = useApp();
  const [wh, setWh] = useState<any>(null);
  const [slots, setSlots] = useState<any[]>([]);
  const [cfg, setCfg] = useState<Record<string, number> | null>(null);
  const [terr, setTerr] = useState<{ territories: any[]; areas: any[] } | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    api('/api/admin/warehouses', { token }).then((w) => setWh(w[0]));
    api('/api/admin/slots', { token }).then(setSlots);
    api('/api/admin/settings', { token }).then(setCfg);
    api('/api/admin/territories', { token }).then(setTerr);
  }, [token]);
  const run = async (fn: () => Promise<void>) => { setMsg(''); setErr(''); try { await fn(); setMsg(t('bo_saved')); } catch (e) { setErr(errorText(lang, (e as ApiErr).code)); } };
  const toMin = (v: string) => { const [h, m] = v.split(':').map(Number); return h * 60 + (m || 0); };
  const keys = ['deliveryFeeBaisa', 'freeDeliveryFromBaisa', 'baseUpp', 'serviceMin', 'serviceMax', 'maxShiftMin', 'truckFactor', 'roadFactor', 'urbanKmh', 'highwayKmh', 'urbanKm', 'horizonDays', 'cutoffMin', 'fewLeft'];
  return (
    <div className="bo-grid2">
      {wh && (
        <section className="card">
          <h3>{t('bo_warehouse')}</h3>
          <div className="formgrid">
            <label>EN<input value={wh.name_en} onChange={(e) => setWh({ ...wh, name_en: e.target.value })} /></label>
            <label>AR<input dir="rtl" value={wh.name_ar} onChange={(e) => setWh({ ...wh, name_ar: e.target.value })} /></label>
          </div>
          <p className="hint">{t('bo_pinHint')}</p>
          <MapPicker value={{ lat: wh.lat, lng: wh.lng }} onChange={(p) => setWh({ ...wh, lat: p.lat, lng: p.lng })} height={320} />
          <p className="muted" dir="ltr">{wh.lat.toFixed(6)}, {wh.lng.toFixed(6)}</p>
          <button className="btn btn-sm" onClick={() => run(async () => { setWh(await api(`/api/admin/warehouses/${wh.id}`, { token, method: 'PATCH', body: { nameEn: wh.name_en, nameAr: wh.name_ar, lat: wh.lat, lng: wh.lng } })); })}>{t('save')}</button>
        </section>
      )}
      <section className="card">
        <h3>{t('bo_slots')}</h3>
        <table><thead><tr><th>{t('bo_slot')}</th><th>{t('bo_slotStart')}</th><th>{t('bo_slotEnd')}</th><th>{t('active')}</th></tr></thead>
          <tbody>{slots.map((s, i) => (
            <tr key={s.id}><td>{s.id.toUpperCase()}</td>
              <td><input type="time" step={1800} value={hhmm(s.start_min)} onChange={(e) => setSlots(slots.map((x, j) => (j === i ? { ...x, start_min: toMin(e.target.value) } : x)))} aria-label={`${s.id} ${t('bo_slotStart')}`} /></td>
              <td><input type="time" step={1800} value={hhmm(s.end_min)} onChange={(e) => setSlots(slots.map((x, j) => (j === i ? { ...x, end_min: toMin(e.target.value) } : x)))} aria-label={`${s.id} ${t('bo_slotEnd')}`} /></td>
              <td><input type="checkbox" checked={s.active} style={{ width: 22, height: 22 }} onChange={(e) => setSlots(slots.map((x, j) => (j === i ? { ...x, active: e.target.checked } : x)))} aria-label={`${s.id} ${t('active')}`} /></td></tr>
          ))}</tbody></table>
        <p className="row">
          {slots.length < 6 && <button className="btn btn-ghost btn-sm" onClick={() => setSlots([...slots, { id: `s${slots.length + 1}`, start_min: 20 * 60, end_min: 22 * 60, active: false }])}>+ {t('bo_slot')}</button>}
          <button className="btn btn-sm" onClick={() => run(async () => { setSlots(await api('/api/admin/slots', { token, method: 'PUT', body: slots.map((s) => ({ id: s.id, startMin: s.start_min, endMin: s.end_min, active: s.active })) })); })}>{t('save')}</button>
        </p>
        {cfg && <>
          <h3>{t('bo_planningRules')}</h3>
          <div className="formgrid">{keys.map((k) => (
            <label key={k}>{t(`set_${k}` as any)}<input type="number" step={k === 'roadFactor' || k === 'truckFactor' ? 0.05 : 1} value={cfg[k]} onChange={(e) => setCfg({ ...cfg, [k]: Number(e.target.value) })} /></label>
          ))}</div>
          <p><button className="btn btn-sm" onClick={() => run(async () => { setCfg(await api('/api/admin/settings', { token, method: 'PUT', body: cfg })); })}>{t('save')}</button></p>
          <small className="muted">{t('bo_travelNote')}</small>
        </>}
        {msg && <p className="ok" role="status">{msg}</p>}
        {err && <p className="err" role="alert">{err}</p>}
      </section>
      {terr && (
        <section className="card">
          <h3>{t('bo_territories')}</h3>
          <small className="muted">{t('bo_territoryHint')}</small>
          <table><thead><tr><th>{t('bo_area')}</th><th>{t('bo_territory')}</th></tr></thead>
            <tbody>{terr.areas.map((a) => (
              <tr key={a.id}><td>{lang === 'ar' ? a.name_ar : a.name_en}</td>
                <td><select value={a.territory_id ?? ''} aria-label={`${a.name_en} ${t('bo_territory')}`} onChange={(e) => run(async () => {
                  await api(`/api/admin/areas/${a.id}`, { token, method: 'PATCH', body: { territoryId: e.target.value } });
                  setTerr({ ...terr, areas: terr.areas.map((x) => (x.id === a.id ? { ...x, territory_id: e.target.value } : x)) });
                })}>
                  {!a.territory_id && <option value="">-</option>}
                  {terr.territories.map((x) => <option key={x.id} value={x.id}>{lang === 'ar' ? x.name_ar : x.name_en}</option>)}
                </select></td></tr>
            ))}</tbody></table>
        </section>
      )}
    </div>
  );
}

// ---------- Offers: bundles and promotions ----------

const toBaisa = (v: string) => Math.round(Number(v) * 1000);
const fromBaisa = (b: number) => (b / 1000).toFixed(3);

export function Offers({ token }: Tok) {
  const { t, lang } = useApp();
  const [data, setData] = useState<{ bundles: any[]; promotions: any[]; products: any[] } | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const load = async () => setData(await api('/api/admin/offers', { token }));
  useEffect(() => { load(); }, [token]);
  const run = async (fn: () => Promise<unknown>) => { setMsg(''); setErr(''); try { await fn(); setMsg(t('bo_saved')); await load(); } catch (e) { setErr(errorText(lang, (e as ApiErr).code)); } };
  const [nb, setNb] = useState({ nameEn: '', nameAr: '', bundleOf: 'd189', bundleQty: 10, price: '10.000' });
  const [np, setNp] = useState({ nameEn: '', nameAr: '', productId: 'r189', buyQty: 10, freeQty: 1, freeProductId: '' });
  if (!data) return null;
  const pname = (id: string | null) => { const p = data.products.find((x) => x.id === id); return p ? (lang === 'ar' ? p.name_ar : p.name_en) : ''; };
  const bases = data.products.filter((p) => !p.bundle_of);
  const sellable = data.products.filter((p) => p.active);
  const promoBody = (p: any) => ({ nameEn: p.name_en, nameAr: p.name_ar, productId: p.product_id, buyQty: p.buy_qty, freeQty: p.free_qty, freeProductId: p.free_product_id || null, active: p.active, startsOn: p.starts_on || null, endsOn: p.ends_on || null });
  const setBundle = (id: string, patch: object) => setData({ ...data, bundles: data.bundles.map((b) => (b.id === id ? { ...b, ...patch } : b)) });
  const setPromo = (id: number, patch: object) => setData({ ...data, promotions: data.promotions.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  return (
    <>
      <section className="card bo-table">
        <h3>{t('bo_bundles')}</h3>
        <small className="muted">{t('bo_offersHint')}</small>
        <div className="tscroll"><table>
          <thead><tr><th>{t('bo_name')} EN</th><th>{t('bo_name')} AR</th><th>{t('bo_baseProduct')}</th><th>{t('bo_bundleQty')}</th><th>{t('bo_priceOmr')}</th><th>{t('active')}</th><th /></tr></thead>
          <tbody>{data.bundles.map((b) => (
            <tr key={b.id}>
              <td><input className="tbl-input wide" value={b.name_en} onChange={(e) => setBundle(b.id, { name_en: e.target.value })} aria-label={`${b.id} EN`} /></td>
              <td><input className="tbl-input wide" dir="rtl" value={b.name_ar} onChange={(e) => setBundle(b.id, { name_ar: e.target.value })} aria-label={`${b.id} AR`} /></td>
              <td>{pname(b.bundle_of)}</td>
              <td><input className="tbl-input" type="number" min={2} max={100} value={b.bundle_qty} onChange={(e) => setBundle(b.id, { bundle_qty: Number(e.target.value) })} aria-label={`${b.id} ${t('bo_bundleQty')}`} /></td>
              <td><input className="tbl-input" type="number" step={0.1} min={0} value={b._price ?? fromBaisa(b.price_baisa)} onChange={(e) => setBundle(b.id, { _price: e.target.value })} aria-label={`${b.id} ${t('bo_priceOmr')}`} /></td>
              <td><input type="checkbox" checked={b.active} onChange={(e) => setBundle(b.id, { active: e.target.checked })} style={{ width: 22, height: 22 }} aria-label={`${b.id} ${t('active')}`} /></td>
              <td><button className="btn btn-sm" onClick={() => run(() => api(`/api/admin/bundles/${b.id}`, { token, method: 'PATCH', body: { nameEn: b.name_en, nameAr: b.name_ar, bundleQty: b.bundle_qty, priceBaisa: toBaisa(b._price ?? fromBaisa(b.price_baisa)), active: b.active } }))}>{t('save')}</button></td>
            </tr>
          ))}
            <tr>
              <td><input className="tbl-input wide" placeholder={t('bo_newBundle')} value={nb.nameEn} onChange={(e) => setNb({ ...nb, nameEn: e.target.value })} aria-label={`${t('bo_newBundle')} EN`} /></td>
              <td><input className="tbl-input wide" dir="rtl" value={nb.nameAr} onChange={(e) => setNb({ ...nb, nameAr: e.target.value })} aria-label={`${t('bo_newBundle')} AR`} /></td>
              <td><select value={nb.bundleOf} onChange={(e) => setNb({ ...nb, bundleOf: e.target.value })} aria-label={t('bo_baseProduct')}>{bases.map((p) => <option key={p.id} value={p.id}>{lang === 'ar' ? p.name_ar : p.name_en}</option>)}</select></td>
              <td><input className="tbl-input" type="number" min={2} max={100} value={nb.bundleQty} onChange={(e) => setNb({ ...nb, bundleQty: Number(e.target.value) })} aria-label={t('bo_bundleQty')} /></td>
              <td><input className="tbl-input" type="number" step={0.1} min={0} value={nb.price} onChange={(e) => setNb({ ...nb, price: e.target.value })} aria-label={t('bo_priceOmr')} /></td>
              <td />
              <td><button className="btn btn-sm" disabled={nb.nameEn.trim().length < 2 || nb.nameAr.trim().length < 2} onClick={() => run(async () => { await api('/api/admin/bundles', { token, body: { nameEn: nb.nameEn, nameAr: nb.nameAr, bundleOf: nb.bundleOf, bundleQty: nb.bundleQty, priceBaisa: toBaisa(nb.price) } }); setNb({ ...nb, nameEn: '', nameAr: '' }); })}>{t('bo_create')}</button></td>
            </tr>
          </tbody>
        </table></div>
      </section>
      <section className="card bo-table">
        <h3>{t('bo_promotions')}</h3>
        <div className="tscroll"><table>
          <thead><tr><th>{t('bo_name')} EN</th><th>{t('bo_name')} AR</th><th>{t('product')}</th><th>{t('bo_buyQty')}</th><th>{t('bo_freeQty')}</th><th>{t('bo_freeProduct')}</th><th>{t('bo_startsOn')}</th><th>{t('bo_endsOn')}</th><th>{t('active')}</th><th /></tr></thead>
          <tbody>{data.promotions.map((p) => (
            <tr key={p.id}>
              <td><input className="tbl-input mid" value={p.name_en} onChange={(e) => setPromo(p.id, { name_en: e.target.value })} aria-label={`${p.id} EN`} /></td>
              <td><input className="tbl-input mid" dir="rtl" value={p.name_ar} onChange={(e) => setPromo(p.id, { name_ar: e.target.value })} aria-label={`${p.id} AR`} /></td>
              <td><select className="offer-sel" value={p.product_id} onChange={(e) => setPromo(p.id, { product_id: e.target.value })} aria-label={t('product')}>{sellable.map((x) => <option key={x.id} value={x.id}>{lang === 'ar' ? x.name_ar : x.name_en}</option>)}</select></td>
              <td><input className="tbl-input narrow" type="number" min={1} max={100} value={p.buy_qty} onChange={(e) => setPromo(p.id, { buy_qty: Number(e.target.value) })} aria-label={t('bo_buyQty')} /></td>
              <td><input className="tbl-input narrow" type="number" min={1} max={100} value={p.free_qty} onChange={(e) => setPromo(p.id, { free_qty: Number(e.target.value) })} aria-label={t('bo_freeQty')} /></td>
              <td><select className="offer-sel" value={p.free_product_id ?? ''} onChange={(e) => setPromo(p.id, { free_product_id: e.target.value || null })} aria-label={t('bo_freeProduct')}><option value="">{t('bo_sameProduct')}</option>{sellable.map((x) => <option key={x.id} value={x.id}>{lang === 'ar' ? x.name_ar : x.name_en}</option>)}</select></td>
              <td><input type="date" value={p.starts_on ?? ''} onChange={(e) => setPromo(p.id, { starts_on: e.target.value || null })} aria-label={t('bo_startsOn')} /></td>
              <td><input type="date" value={p.ends_on ?? ''} onChange={(e) => setPromo(p.id, { ends_on: e.target.value || null })} aria-label={t('bo_endsOn')} /></td>
              <td><input type="checkbox" checked={p.active} onChange={(e) => setPromo(p.id, { active: e.target.checked })} style={{ width: 22, height: 22 }} aria-label={t('active')} /></td>
              <td><button className="btn btn-sm" onClick={() => run(() => api(`/api/admin/promotions/${p.id}`, { token, method: 'PUT', body: promoBody(p) }))}>{t('save')}</button></td>
            </tr>
          ))}
            <tr>
              <td><input className="tbl-input mid" placeholder={t('bo_newPromotion')} value={np.nameEn} onChange={(e) => setNp({ ...np, nameEn: e.target.value })} aria-label={`${t('bo_newPromotion')} EN`} /></td>
              <td><input className="tbl-input mid" dir="rtl" value={np.nameAr} onChange={(e) => setNp({ ...np, nameAr: e.target.value })} aria-label={`${t('bo_newPromotion')} AR`} /></td>
              <td><select className="offer-sel" value={np.productId} onChange={(e) => setNp({ ...np, productId: e.target.value })} aria-label={t('product')}>{sellable.map((x) => <option key={x.id} value={x.id}>{lang === 'ar' ? x.name_ar : x.name_en}</option>)}</select></td>
              <td><input className="tbl-input narrow" type="number" min={1} max={100} value={np.buyQty} onChange={(e) => setNp({ ...np, buyQty: Number(e.target.value) })} aria-label={t('bo_buyQty')} /></td>
              <td><input className="tbl-input narrow" type="number" min={1} max={100} value={np.freeQty} onChange={(e) => setNp({ ...np, freeQty: Number(e.target.value) })} aria-label={t('bo_freeQty')} /></td>
              <td><select className="offer-sel" value={np.freeProductId} onChange={(e) => setNp({ ...np, freeProductId: e.target.value })} aria-label={t('bo_freeProduct')}><option value="">{t('bo_sameProduct')}</option>{sellable.map((x) => <option key={x.id} value={x.id}>{lang === 'ar' ? x.name_ar : x.name_en}</option>)}</select></td>
              <td /><td /><td />
              <td><button className="btn btn-sm" disabled={np.nameEn.trim().length < 2 || np.nameAr.trim().length < 2} onClick={() => run(async () => { await api('/api/admin/promotions', { token, body: { ...np, freeProductId: np.freeProductId || null } }); setNp({ ...np, nameEn: '', nameAr: '' }); })}>{t('bo_create')}</button></td>
            </tr>
          </tbody>
        </table></div>
        {msg && <p className="ok" role="status">{msg}</p>}
        {err && <p className="err" role="alert">{err}</p>}
      </section>
    </>
  );
}

// ---------- Help requests from the customer chat ----------

export function Support({ token }: Tok) {
  const { t, lang } = useApp();
  const [rows, setRows] = useState<any[] | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [err, setErr] = useState('');
  const load = async () => setRows(await api('/api/admin/support', { token }));
  useEffect(() => { load(); }, [token]);
  const set = async (id: number, status: string) => {
    setErr('');
    try { await api(`/api/admin/support/${id}`, { token, method: 'PATCH', body: { status, resolutionNote: notes[id] ?? '' } }); load(); }
    catch (e) { setErr(errorText(lang, (e as ApiErr).code)); }
  };
  if (!rows) return null;
  return (
    <section className="card bo-table">
      <h3>{t('bo_support')}</h3>
      {err && <p className="err" role="alert">{err}</p>}
      {!rows.length && <p className="muted">{t('bo_noTickets')}</p>}
      {rows.length > 0 && <div className="tscroll"><table>
        <thead><tr><th>#</th><th>{t('bo_customer')}</th><th>{t('bo_topic')}</th><th>{t('bo_fromChat')}</th><th>{t('bo_status')}</th><th>{t('bo_resolutionNote')}</th><th /></tr></thead>
        <tbody>{rows.map((x) => (
          <tr key={x.id}>
            <td>{x.number}<br /><small className="muted">{fmtDate(lang, x.created_at.slice(0, 10))}</small></td>
            <td>{x.customer_name || x.customer_code}<br /><small className="muted" dir="ltr">{x.customer_phone}</small>{x.order_number && <><br /><small className="muted">{x.order_number}</small></>}</td>
            <td>{t(`topic_${x.topic}` as any)}</td>
            <td className="note-cell"><small>{x.note}</small></td>
            <td><span className={`sbadge ${x.status === 'resolved' ? 's-delivered' : x.status === 'in_progress' ? 's-loaded' : 's-placed'}`}>{t(`ticket_${x.status}` as any)}</span></td>
            <td>{x.status === 'resolved' ? <small>{x.resolution_note}</small> : <input className="tbl-input wide" value={notes[x.id] ?? ''} onChange={(e) => setNotes({ ...notes, [x.id]: e.target.value })} aria-label={`${x.number} ${t('bo_resolutionNote')}`} />}</td>
            <td className="row">{x.status === 'open' && <button className="btn btn-ghost btn-sm" onClick={() => set(x.id, 'in_progress')}>{t('bo_startWork')}</button>}
              {x.status !== 'resolved' && <button className="btn btn-sm" onClick={() => set(x.id, 'resolved')}>{t('bo_resolve')}</button>}</td>
          </tr>
        ))}</tbody>
      </table></div>}
    </section>
  );
}
