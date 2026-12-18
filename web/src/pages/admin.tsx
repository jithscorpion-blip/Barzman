import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiErr } from '../api';
import { useApp } from '../state';
import { StatusBadge, Timeline } from '../components';
import { CANCEL_REASONS, FAIL_REASONS, fmtDate, hhmm, omr, slotLabel, vatOf } from '../../../shared/i18n';
import { Customers, Offers, Planning, Roster, Settings, Stock, Support } from './ops';

const NEXT: Record<string, string> = { placed: 'confirmed', confirmed: 'loaded', loaded: 'out_for_delivery' };

export function Admin() {
  const { t, lang, setLang } = useApp();
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem('bz.admin'));
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<'orders' | 'planning' | 'stock' | 'offers' | 'roster' | 'customers' | 'support' | 'settings'>('orders');
  const [summary, setSummary] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [status, setStatus] = useState('open');
  const [date, setDate] = useState('');
  const [sel, setSel] = useState<any>(null);
  const [empties, setEmpties] = useState(0);
  const [flash, setFlash] = useState('');
  const [reason, setReason] = useState('');

  const load = async () => {
    if (!token) return;
    try {
      const qs = new URLSearchParams({ ...(status ? { status } : {}), ...(date ? { date } : {}) });
      const [s, o] = await Promise.all([api('/api/admin/summary', { token }), api(`/api/admin/orders?${qs}`, { token })]);
      setSummary(s); setOrders(o);
    } catch (e) { if ((e as ApiErr).status === 401) { setToken(null); sessionStorage.removeItem('bz.admin'); } }
  };
  useEffect(() => { load(); const h = setInterval(load, 15000); return () => clearInterval(h); }, [token, status, date]);

  const open = async (id: number) => { const o = await api(`/api/admin/orders/${id}`, { token }); setSel(o); setEmpties(o.empties_expected); setReason(''); setErr(''); };
  const move = async (s: string, extra: object = {}) => {
    setErr('');
    try { const o = await api(`/api/admin/orders/${sel.id}/status`, { token, body: { status: s, ...extra } }); setSel(o); load(); }
    catch (e) { setErr((e as ApiErr).code); }
  };
  const runSubs = async () => { const r = await api('/api/admin/subscriptions/run', { token, body: {} }); setFlash([r.created.length ? r.created.join(', ') : '0', ...r.skipped].join(' · ')); load(); };

  if (!token) {
    return (
      <div className="bo-login">
        <div className="card narrow">
          <img src="/img/logo.png" alt="Barzman" className="bo-logo" />
          <h1 className="ptitle">{t('bo_title')}</h1>
          <label className="form">{t('bo_password')}<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && document.getElementById('bo-go')?.click()} /></label>
          <button id="bo-go" className="btn" onClick={async () => {
            try { const r = await api('/api/admin/login', { body: { password: pw } }); sessionStorage.setItem('bz.admin', r.token); setToken(r.token); }
            catch { setErr('wrong_password'); }
          }}>{t('signIn')}</button>
          {err && <p className="err">{err}</p>}
          <small className="muted">Demo password: barzman-demo</small>
        </div>
      </div>
    );
  }

  const count = (s: string) => summary?.byStatus.find((x: any) => x.status === s)?.n ?? 0;
  return (
    <div className="bo">
      <aside className="bo-side">
        <img src="/img/logo-white.png" alt="Barzman" />
        {(['orders', 'planning', 'stock', 'offers', 'roster', 'customers', 'support', 'settings'] as const).map((k) => (
          <button key={k} className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>{t(`bo_${k}` as any)}{k === 'support' && summary?.openTickets > 0 && <span className="badge-inline">{summary.openTickets}</span>}</button>
        ))}
        <div className="grow" />
        <button onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}>{lang === 'en' ? 'العربية' : 'English'}</button>
        <Link to="/">← Website</Link>
        <button onClick={() => { sessionStorage.removeItem('bz.admin'); setToken(null); }}>{t('signOut')}</button>
      </aside>
      <main className="bo-main">
        {tab === 'orders' && <div className="bo-kpis">
          <div className="kpi"><small>{t('bo_dueToday')}</small><b>{summary?.due.orders ?? 0}</b><small>{omr(summary?.due.value ?? 0, lang)}</small></div>
          <div className="kpi"><small>{t('status_placed')}</small><b>{count('placed')}</b></div>
          <div className="kpi"><small>{t('status_out_for_delivery')}</small><b>{count('out_for_delivery')}</b></div>
          <div className="kpi"><small>{t('bo_emptiesToCollect')}</small><b>{summary?.due.empties ?? 0}</b></div>
          <div className="kpi"><small>{t('bo_activeSubs')}</small><b>{summary?.activeSubscriptions ?? 0}</b></div>
          <div className="kpi"><small>{t('bo_bottlesOut')}</small><b>{summary?.customers.bottles ?? 0}</b><small>{omr(summary?.customers.deposit ?? 0, lang)}</small></div>
        </div>}

        {tab === 'orders' && (
          <div className="bo-split">
            <section className="card bo-table">
              <div className="bo-filters">
                <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label={t('bo_status')}>
                  <option value="open">{t('bo_open')}</option><option value="">{t('all')}</option>
                  {['placed', 'confirmed', 'loaded', 'out_for_delivery', 'delivered', 'cancelled', 'failed'].map((s) => <option key={s} value={s}>{t(`status_${s}` as any)}</option>)}
                </select>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label={t('bo_filterDate')} />
                <button className="btn btn-ghost btn-sm" onClick={load}>{t('bo_refresh')}</button>
                <button className="btn btn-sm" onClick={runSubs}>{t('bo_runSubs')}</button>
                {flash && <small className="muted">+ {flash}</small>}
              </div>
              <div className="tscroll">
                <table>
                  <thead><tr><th>{t('order')}</th><th>{t('deliveryDay')}</th><th>{t('van')}</th><th>{t('bo_customer')}</th><th>{t('bo_items')}</th><th>{t('total')}</th><th>{t('bo_payment')}</th><th>{t('bo_status')}</th></tr></thead>
                  <tbody>
                    {orders.map((o) => (
                      <tr key={o.id} className={sel?.id === o.id ? 'on' : ''} onClick={() => open(o.id)}>
                        <td><button className="link" onClick={() => open(o.id)}>{o.number}</button><br /><small className="muted">{o.channel}</small></td>
                        <td>{fmtDate(lang, o.delivery_date)}<br /><small className="muted">{slotLabel(o.slot)}</small></td>
                        <td>{o.van_no ?? '–'}{o.stop_seq ? ` · #${o.stop_seq}` : ''}<br /><small className="muted">{o.area_en}{o.eta_min != null ? ` · ${hhmm(o.eta_min)}` : ''}</small></td>
                        <td>{o.customer_name || '–'}<br /><small className="muted" dir="ltr">{o.customer_phone}</small></td>
                        <td>{o.summary}{o.empties_expected > 0 && <><br /><small className="muted">♻ {o.empties_expected}</small></>}</td>
                        <td>{omr(o.total_baisa, lang)}</td>
                        <td>{t(o.payment_method)}<br /><small className="muted">{t(`pay_${o.payment_status}` as any)}</small></td>
                        <td><div className="pills"><StatusBadge s={o.status} /><span className="ns-pill" title={t('nsPlaceholder')}>{t('nsPending')}</span></div></td>
                      </tr>
                    ))}
                    {!orders.length && <tr><td colSpan={8} className="muted">–</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
            {sel && (
              <section className="card bo-detail">
                <div className="sec-head"><h3>{sel.number}</h3><div className="pills"><StatusBadge s={sel.status} /><span className="ns-pill" title={t('nsPlaceholder')}>{t('nsPending')}</span></div></div>
                <small className="muted">{t('nsPlaceholder')}</small>
                <p><b>{sel.customer_name}</b> · <span dir="ltr">{sel.customer_phone}</span><br />
                  <small className="muted">{sel.address_label} · {sel.area_en} · {sel.building} {sel.address_notes && `· ${sel.address_notes}`}</small>
                  {sel.lat != null && <><br /><a className="link" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${sel.lat},${sel.lng}`}>📍 {t('openInMaps')}</a> <small className="muted">{sel.geo_text}</small></>}</p>
                <p className="muted">{fmtDate(lang, sel.delivery_date)} · {slotLabel(sel.slot)} · {sel.van_no ?? '–'} {sel.driver_name ?? ''}{sel.stop_seq ? ` · #${sel.stop_seq}` : ''}{sel.eta_min != null ? ` · ${t('bo_eta')} ${hhmm(sel.eta_min)}` : ''} · EF {sel.ef}</p>
                {sel.items.map((i: any) => <div key={i.id} className="sumrow"><span>{lang === 'ar' ? i.name_ar : i.name_en} × {i.qty}{i.bundle_of && <small className="muted"> ({i.stock_qty})</small>}{i.is_free && <small className="muted"> · {lang === 'ar' ? i.promo_ar : i.promo_en}</small>}</span><span>{i.is_free ? t('freeItem') : omr(i.line_baisa, lang)}</span></div>)}
                <div className="sumrow"><span>{t('deliveryFee')}</span><span>{sel.delivery_fee_baisa > 0 ? omr(sel.delivery_fee_baisa, lang) : t('freeDelivery')}</span></div>
                <div className="sumrow vatline"><span>{t('vatIncluded')}</span><span>{omr(vatOf(sel.goods_baisa + sel.delivery_fee_baisa), lang)}</span></div>
                {sel.deposit_baisa > 0 && <div className="sumrow"><span>{t('depositNoVat')}</span><span>{omr(sel.deposit_baisa, lang)}</span></div>}
                <div className="sumrow total"><span>{t('total')}</span><span>{omr(sel.total_baisa, lang)}</span></div>
                <div className="bo-actions">
                  {NEXT[sel.status] && <button className="btn btn-sm" onClick={() => move(NEXT[sel.status])}>{t('bo_next')}: {t(`status_${NEXT[sel.status]}` as any)}</button>}
                  {sel.status === 'out_for_delivery' && (
                    <>
                      <label className="inline">{t('bo_emptiesCollected')} <input type="number" min={0} value={empties} onChange={(e) => setEmpties(Number(e.target.value))} /></label>
                      <button className="btn btn-sm" onClick={() => move('delivered', { emptiesCollected: empties })}>{t('bo_deliver')}</button>
                      <ReasonPick list={FAIL_REASONS} value={reason} onChange={setReason} label={t('reasonCode')} t={t} />
                      <button className="btn btn-ghost btn-sm" disabled={!reason} onClick={() => move('failed', { reason })}>{t('bo_fail')}</button>
                    </>
                  )}
                  {(sel.status === 'placed' || sel.status === 'confirmed') && <>
                    <ReasonPick list={CANCEL_REASONS} value={reason} onChange={setReason} label={t('reasonCode')} t={t} />
                    <button className="btn btn-ghost btn-sm" disabled={!reason} onClick={() => move('cancelled', { reason })}>{t('cancelOrder')}</button>
                  </>}
                </div>
                {err && <p className="err">{err}</p>}
                <Timeline order={sel} />
              </section>
            )}
          </div>
        )}

        {tab === 'planning' && <Planning token={token} />}
        {tab === 'stock' && <Stock token={token} />}
        {tab === 'roster' && <Roster token={token} />}
        {tab === 'customers' && <Customers token={token} />}
        {tab === 'settings' && <Settings token={token} />}
        {tab === 'offers' && <Offers token={token} />}
        {tab === 'support' && <Support token={token} />}
      </main>
    </div>
  );
}

function ReasonPick({ list, value, onChange, label, t }: { list: readonly string[]; value: string; onChange: (v: string) => void; label: string; t: (k: any) => string }) {
  return (
    <label className="reason inline">{label}
      <select value={list.includes(value) ? value : ''} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        <option value="">—</option>
        {list.map((r) => <option key={r} value={r}>{t(`reason_${r}`)}</option>)}
      </select>
    </label>
  );
}
