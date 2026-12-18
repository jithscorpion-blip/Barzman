import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApp } from '../state';
import { api, ApiErr, imgOf, type Quote, type SlotDays } from '../api';
import { ProductCard, StatusBadge, Stepper, Timeline, TrackMap } from '../components';
import { LiveTrackMap } from '../livemap';
import { AddressBook } from '../address';
import { dayName, errorText, fmtDate, fmtTime, omr, slotLabel, SUPPORT_CONTACT, SUPPORT_TOPICS, vatOf } from '../../../shared/i18n';

export function Home() {
  const { t, lang, products, areas, slots, name } = useApp();
  const [area, setArea] = useState('');
  const picked = areas.find((a) => a.id === area);
  const gallons = products.filter((p) => p.category === 'gallon');
  const others = products.filter((p) => p.category !== 'gallon');
  return (
    <>
      <section className="hero">
        <div className="wrap hero-in">
          <div>
            <div className="eyebrow">{lang === 'ar' ? t('brandTag') : `${t('brandTag')} · لكل لحظة`}</div>
            <h1>{t('heroTitle')}</h1>
            <p className="lead">{t('heroSub')}</p>
            <div className="areabox">
              <label htmlFor="area">{t('checkArea')}</label>
              <div className="areabox-row">
                <select id="area" value={area} onChange={(e) => setArea(e.target.value)}>
                  <option value="">—</option>
                  {areas.map((a) => <option key={a.id} value={a.id}>{name(a)}</option>)}
                </select>
                <Link className="btn" to="/shop">{t('orderNow')}</Link>
              </div>
              {picked && <div className="areabox-days">✓ <b>{name(picked)}</b> · {t('slotsDaily', { n: slots.length })}: {slots.map((s) => slotLabel(s.label)).join(' · ')}</div>}
            </div>
          </div>
          {/* The whole range in one lineup: the large bottles at the back, packs in front. */}
          <Link to="/shop" className="hero-range" aria-label={t('heroRange')}>
            <span className="range-row back">{['r189', 'd189', 'b12'].map((id) => <img key={id} src={`/img/${id}.jpg`} alt="" />)}</span>
            <span className="range-row front">{['p15', 'p10', 'p05', 'p025'].map((id) => <img key={id} src={`/img/${id}.jpg`} alt="" />)}</span>
            <span className="range-cap">{t('heroRange')}</span>
          </Link>
        </div>
      </section>

      <section className="wrap sec" id="how">
        <h2>{t('nav_how')}</h2>
        <div className="grid4">
          {(['1', '2', '3', '4'] as const).map((n) => (
            <div key={n} className="card step"><span className="num">{n}</span><h3>{t(`how${n}t` as any)}</h3><p>{t(`how${n}d` as any)}</p></div>
          ))}
        </div>
      </section>

      <section className="wrap sec">
        <h2>{t('gallonTitle')}</h2>
        <p className="muted">{t('gallonSub')}</p>
        <div className="grid2">
          {gallons.map((p) => (
            <div key={p.id} className="card gal">
              <img src={`/img/${p.id}.jpg`} alt={name(p)} />
              <div>
                <span className="tag">{p.kind === 'returnable' ? t('bestValue') : t('noReturn')}</span>
                <h3>{name(p)}</h3>
                <p>{lang === 'ar' ? p.desc_ar : p.desc_en}</p>
                <div className="prow"><span className="price">{omr(p.price_baisa, lang)}</span>
                  <Link className="btn btn-sm" to={p.kind === 'returnable' ? '/subscribe' : '/shop'}>{p.kind === 'returnable' ? t('subscribe') : t('orderNow')}</Link></div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap sec">
        <div className="sec-head"><h2>{t('shopWater')}</h2><Link to="/shop">{t('seeAll')}</Link></div>
        <div className="grid5">{others.map((p) => <ProductCard key={p.id} p={p} compact />)}</div>
      </section>

      <section className="wrap sec">
        <div className="promo">
          <div><h2>{t('neverRunOut')}</h2><p>{t('neverRunOutSub')}</p>
            <div className="chips"><span>{t('chipBottles')}</span><span>{t('chipWallet')}</span><span>{t('chipTrack')}</span></div></div>
          <Link to="/subscribe" className="btn btn-white">{t('startSub')}</Link>
        </div>
      </section>

      <section className="wrap sec grid2">
        <div className="card"><h3>{t('bizTitle')}</h3><p className="muted">{t('bizSub')}</p><a href="mailto:sales@example.com" className="link">{t('talkTeam')}</a></div>
        <div className="card"><h3>{t('appTitle')}</h3><p className="muted">{t('appSub')}</p></div>
      </section>
    </>
  );
}

export function Shop() {
  const { t, lang, products, delivery } = useApp();
  const [cat, setCat] = useState<'all' | 'gallon' | 'bottle' | 'pack' | 'bundle'>('all');
  const list = products.filter((p) => cat === 'all' || p.category === cat);
  return (
    <div className="wrap page">
      <h1 className="ptitle">{t('shopWater')}</h1>
      {delivery && delivery.freeFromBaisa > 0 && <p className="hint">{t('freeDeliveryFrom', { a: omr(delivery.freeFromBaisa, lang) })}</p>}
      <div className="tabs" role="tablist">
        {(['all', 'gallon', 'bundle', 'bottle', 'pack'] as const).filter((c) => c === 'all' || products.some((p) => p.category === c)).map((c) => (
          <button key={c} role="tab" aria-selected={cat === c} className={cat === c ? 'tab on' : 'tab'} onClick={() => setCat(c)}>
            {t(c === 'all' ? 'all' : c === 'gallon' ? 'gallons' : c === 'bottle' ? 'bottles' : c === 'bundle' ? 'bundles' : 'packs')}
          </button>
        ))}
      </div>
      <div className="grid4">{list.map((p) => <ProductCard key={p.id} p={p} />)}</div>
      <div className="card note"><h3>{t('returnableVs')}</h3><p className="muted">{t('returnableVsBody')}</p></div>
      <CartBar />
    </div>
  );
}

function CartBar() {
  const { t, lang, cart, products } = useApp();
  const n = Object.values(cart).reduce((a, b) => a + b, 0);
  if (!n) return null;
  const sum = Object.entries(cart).reduce((a, [id, q]) => a + (products.find((p) => p.id === id)?.price_baisa ?? 0) * q, 0);
  return <div className="cartbar"><div className="wrap cartbar-in"><div><small>{n} {t('items')}</small><b>{omr(sum, lang)}</b></div>
    <Link to="/checkout" className="btn">{t('checkout')}</Link></div></div>;
}

function PaymentPicker({ method, setMethod, card, setCard, wallet }: { method: string; setMethod: (m: any) => void; card: string; setCard: (c: string) => void; wallet: number }) {
  const { t, lang } = useApp();
  return (
    <>
      <div className="chipsel">
        {(['wallet', 'card', 'cod'] as const).map((m) => (
          <button key={m} className={method === m ? 'chip on' : 'chip'} aria-pressed={method === m} onClick={() => setMethod(m)}>
            {t(m)}{m === 'wallet' && <small> · {omr(wallet, lang)}</small>}
          </button>
        ))}
      </div>
      {method === 'card' && (
        <label className="form">{t('cardNumber')}
          <input inputMode="numeric" value={card} onChange={(e) => setCard(e.target.value)} placeholder="4242 4242 4242 4242" dir="ltr" />
          <small className="muted">{t('testCardHint')}</small>
        </label>
      )}
    </>
  );
}

/** Date and slot picker. Statuses come from live van capacity, so full slots close by themselves. */
export function SlotPicker({ addressId, items, date, slot, onPick, nonce }: {
  addressId?: number; items: { productId: string; qty: number }[]; date: string; slot: string;
  onPick: (date: string, slot: string) => void; nonce?: number;
}) {
  const { t, lang, token } = useApp();
  const [data, setData] = useState<SlotDays | null>(null);
  const key = JSON.stringify(items);
  useEffect(() => {
    if (!addressId || !token) return;
    let live = true;
    const h = setTimeout(() => {
      api<SlotDays>('/api/slots', { token, body: { addressId, items } }).then((d) => {
        if (!live) return;
        setData(d);
        const cur = d.days.find((x) => x.date === date)?.slots.find((s) => s.id === slot);
        if (!cur || cur.status === 'full' || cur.status === 'closed') {
          const first = d.days.flatMap((x) => x.slots.map((s) => ({ date: x.date, s }))).find((x) => x.s.status === 'open' || x.s.status === 'few');
          onPick(first?.date ?? '', first?.s.id ?? '');
        }
      }).catch(() => {});
    }, 250);
    return () => { live = false; clearTimeout(h); };
  }, [addressId, token, key, nonce]);
  if (!data) return null;
  const day = data.days.find((d) => d.date === date);
  const dayOpen = (d: SlotDays['days'][number]) => d.slots.some((s) => s.status === 'open' || s.status === 'few');
  const anyOpen = data.days.some(dayOpen);
  return (
    <div className="card">
      <h3>{t('deliveryDay')}</h3>
      {!anyOpen && <p className="err" role="alert">{t('noSlots')}</p>}
      <div className="chipsel">{data.days.map((d) => (
        <button key={d.date} className={date === d.date ? 'chip on' : 'chip'} aria-pressed={date === d.date} disabled={!dayOpen(d)}
          onClick={() => { const f = d.slots.find((s) => s.status === 'open' || s.status === 'few'); onPick(d.date, f?.id ?? ''); }}>{fmtDate(lang, d.date)}</button>
      ))}</div>
      <h3>{t('timeSlot')}</h3>
      <div className="slotgrid">{(day?.slots ?? data.days[0].slots).map((s) => {
        const can = !!day && (s.status === 'open' || s.status === 'few');
        return (
          <button key={s.id} className={`slotbtn st-${s.status}${slot === s.id && day ? ' on' : ''}`} aria-pressed={slot === s.id} disabled={!can} onClick={() => onPick(date, s.id)}>
            <b>{slotLabel(s.label)}</b><span className="slotpill">{t(`slot_${s.status}` as any)}</span>
          </button>
        );
      })}</div>
      <p className="hint">{t('slotHint', { h: 2 })}</p>
    </div>
  );
}

export function Checkout() {
  const { t, lang, token, me, cart, products, setQty, name, clearCart, refreshMe, refreshCatalog, promotions } = useApp();
  const promoName = (id: number | null) => { const p = promotions.find((x) => x.id === id); return p ? (lang === 'ar' ? p.name_ar : p.name_en) : ''; };
  const nav = useNavigate();
  const [addrId, setAddrId] = useState<number | null>(null);
  const addr = me?.addresses.find((a) => a.id === addrId) ?? me?.addresses[0];
  const [nonce, setNonce] = useState(0);
  const [date, setDate] = useState('');
  const [slot, setSlot] = useState('');
  const [method, setMethod] = useState<'wallet' | 'card' | 'cod'>('card');
  const [card, setCard] = useState('4242 4242 4242 4242');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const items = useMemo(() => Object.entries(cart).map(([productId, qty]) => ({ productId, qty })), [cart]);

  useEffect(() => {
    if (!token || !items.length) { setQuote(null); return; }
    api('/api/quote', { token, body: { items } }).then(setQuote).catch(() => setQuote(null));
  }, [token, items]);

  if (!items.length) return <div className="wrap page"><div className="card center"><p>{t('cartEmpty')}</p><Link className="btn" to="/shop">{t('shopWater')}</Link></div></div>;

  const place = async () => {
    if (!addr) return;
    setBusy(true); setErr('');
    try {
      const o = await api('/api/orders', { token, body: { items, addressId: addr.id, deliveryDate: date, slot, paymentMethod: method, card: method === 'card' ? { number: card } : undefined, channel: 'web' } });
      clearCart(); await Promise.all([refreshMe(), refreshCatalog()]); nav(`/orders/${o.id}?new=1`);
    } catch (e) {
      const code = (e as ApiErr).code;
      setErr(errorText(lang, code));
      if (code === 'out_of_stock') await refreshCatalog();
      if (code === 'out_of_stock' || code === 'slot_full' || code === 'slot_closed') setNonce((n) => n + 1);
    } finally { setBusy(false); }
  };

  return (
    <div className="wrap page">
      <h1 className="ptitle">{t('checkout')}</h1>
      <div className="co">
        <div className="co-main">
          <div className="card">
            {items.map(({ productId, qty }) => {
              const p = products.find((x) => x.id === productId);
              if (!p) return null;
              return <div key={p.id} className="line"><img src={imgOf(p)} alt="" /><div className="grow"><b>{name(p)}</b><small className="muted">{omr(p.price_baisa, lang)}</small></div><Stepper qty={qty} onChange={(n) => setQty(p.id, n)} label={name(p)} /></div>;
            })}
            {quote?.lines.filter((l) => l.free).map((l) => {
              const p = products.find((x) => x.id === l.productId);
              return p && <div key={`free-${l.productId}`} className="line"><img src={imgOf(p)} alt="" /><div className="grow"><b>{name(p)} × {l.qty}</b><small className="muted">{promoName(l.promoId)}</small></div><span className="free-pill">{t('freeItem')}</span></div>;
            })}
          </div>
          {!token ? <div className="card center"><h3>{t('signInToContinue')}</h3><Link className="btn" to="/login?next=/checkout">{t('signIn')}</Link></div> : (
            <>
              <div className="card">
                <h3>{t('deliveryAddress')}</h3>
                <AddressBook selectedId={addr?.id} onSelect={setAddrId} />
              </div>
              <SlotPicker addressId={addr?.id} items={items} date={date} slot={slot} nonce={nonce} onPick={(d, s) => { setDate(d); setSlot(s); }} />
              <div className="card"><h3>{t('payWith')}</h3><PaymentPicker method={method} setMethod={setMethod} card={card} setCard={setCard} wallet={me?.walletBaisa ?? 0} /></div>
            </>
          )}
        </div>
        {token && quote && (
          <aside className="card co-sum">
            <div className="sumrow"><span>{t('goods')}</span><span>{omr(quote.goods_baisa, lang)}</span></div>
            <div className="sumrow"><span>{t('deliveryFee')}</span><span>{quote.delivery_fee_baisa > 0 ? omr(quote.delivery_fee_baisa, lang) : t('freeDelivery')}</span></div>
            <div className="sumrow vatline"><span>{t('vatIncluded')}</span><span>{omr(vatOf(quote.goods_baisa + quote.delivery_fee_baisa), lang)}</span></div>
            {quote.deposit_baisa > 0 && <div className="sumrow"><span>{t('depositNoVat')}</span><span>{omr(quote.deposit_baisa, lang)}</span></div>}
            <div className="sumrow total"><span>{t('total')}</span><span>{omr(quote.total_baisa, lang)}</span></div>
            {quote.to_free_delivery_baisa > 0 && <p className="hint">{t('addForFreeDelivery', { a: omr(quote.to_free_delivery_baisa, lang) })}</p>}
            {quote.empties_expected > 0 && <p className="hint">♻ {t('swapNote', { e: quote.empties_expected })}</p>}
            {quote.new_bottles > 0 && <p className="hint">{t('depositNote', { n: quote.new_bottles })}</p>}
            {err && <p className="err" role="alert">{err}</p>}
            <button className="btn btn-block" disabled={busy || !addr || !date || !slot} onClick={place}>{busy ? t('placing') : t('placeOrder')}</button>
          </aside>
        )}
      </div>
    </div>
  );
}

export function Subscribe() {
  const { t, lang, token, me, products, slots, name, refreshMe } = useApp();
  const nav = useNavigate();
  const subs = products.filter((p) => p.subscribable);
  const [productId, setProductId] = useState('r189');
  const [qty, setQty] = useState(4);
  const [freq, setFreq] = useState<'weekly' | 'biweekly' | 'monthly'>('weekly');
  const [addrId, setAddrId] = useState<number | null>(null);
  const addr = me?.addresses.find((a) => a.id === addrId) ?? me?.addresses[0];
  const [day, setDay] = useState<number>(() => (new Date().getUTCDay() + 1) % 7);
  const [slot, setSlot] = useState('');
  const [method, setMethod] = useState<'wallet' | 'card' | 'cod'>('cod');
  const [card, setCard] = useState('4242 4242 4242 4242');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const p = products.find((x) => x.id === productId);
  useEffect(() => { if (!slot && slots.length) setSlot(slots[0].id); }, [slots]);

  const start = async () => {
    setErr('');
    try {
      await api('/api/subscriptions', { token, body: { productId, qty, frequency: freq, addressId: addr!.id, deliveryDay: day, slot, paymentMethod: method, card: method === 'card' ? { number: card } : undefined, channel: 'web' } });
      await refreshMe(); setMsg(t('subStarted')); setTimeout(() => nav('/account'), 1200);
    } catch (e) { setErr(errorText(lang, (e as ApiErr).code)); }
  };

  return (
    <div className="wrap page narrow">
      <h1 className="ptitle">{t('subTitle')}</h1>
      <div className="card">
        <h3>{t('product')}</h3>
        <div className="chipsel">{subs.map((s) => <button key={s.id} className={productId === s.id ? 'chip on' : 'chip'} aria-pressed={productId === s.id} onClick={() => setProductId(s.id)}>{name(s)}</button>)}</div>
      </div>
      <div className="card">
        <h3>{t('bottlesPerDelivery')}</h3>
        <div className="bigstep"><button onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Less">−</button><span>{qty}</span><button className="plus" onClick={() => setQty(Math.min(50, qty + 1))} aria-label="More">+</button></div>
        {p?.kind === 'returnable' && <p className="muted">{t('swapEach', { n: qty })}</p>}
      </div>
      <div className="card"><h3>{t('howOften')}</h3>
        <div className="chipsel">{(['weekly', 'biweekly', 'monthly'] as const).map((f) => <button key={f} className={freq === f ? 'chip on' : 'chip'} aria-pressed={freq === f} onClick={() => setFreq(f)}>{t(f)}</button>)}</div>
      </div>
      {!token ? <div className="card center"><h3>{t('signInToContinue')}</h3><Link className="btn" to="/login?next=/subscribe">{t('signIn')}</Link></div>
        : !addr ? <div className="card"><h3>{t('deliveryAddress')}</h3><AddressBook /></div> : (
          <>
            <div className="card"><h3>{t('deliveryAddress')}</h3><AddressBook selectedId={addr.id} onSelect={setAddrId} /></div>
            <div className="card"><h3>{t('deliveryDayArea')} <small className="muted">· {name({ name_en: addr.area_en, name_ar: addr.area_ar })}</small></h3>
              <div className="chipsel">{[0, 1, 2, 3, 4, 5, 6].map((d) => <button key={d} className={day === d ? 'chip on' : 'chip'} aria-pressed={day === d} onClick={() => setDay(d)}>{dayName(lang, d)}</button>)}</div>
              <h3>{t('timeSlot')}</h3>
              <div className="chipsel">{slots.map((s) => <button key={s.id} className={slot === s.id ? 'chip on' : 'chip'} aria-pressed={slot === s.id} onClick={() => setSlot(s.id)}>{slotLabel(s.label)}</button>)}</div>
            </div>
            <div className="card"><h3>{t('payWith')}</h3><PaymentPicker method={method} setMethod={setMethod} card={card} setCard={setCard} wallet={me?.walletBaisa ?? 0} /></div>
            <div className="card sumbar">
              <div><small className="muted">{t('perDelivery')}</small><b className="big">{omr((p?.price_baisa ?? 0) * qty, lang)}</b></div>
              <button className="btn" onClick={start}>{t('startSubscription')}</button>
            </div>
            {err && <p className="err" role="alert">{err}</p>}
            {msg && <p className="ok" role="status">{msg}</p>}
          </>
        )}
    </div>
  );
}

export function Login() {
  const { t, lang, setToken } = useApp();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const send = async (p = phone) => { setErr(''); try { const r = await api('/api/auth/otp', { body: { phone: p } }); setSent(r.demoCode); setPhone(r.phone); } catch { setErr(errorText(lang)); } };
  const verify = async (p = phone, c = code) => {
    try { const r = await api('/api/auth/verify', { body: { phone: p, code: c, name } }); setToken(r.token); nav(sp.get('next') ?? '/'); }
    catch (e) { setErr(errorText(lang, (e as ApiErr).code)); }
  };
  return (
    <div className="wrap page narrow">
      <div className="card">
        <h1 className="ptitle">{t('signIn')}</h1>
        {!sent ? (
          <div className="form">
            <label>{t('phone')}<input dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+968 9XXX XXXX" /></label>
            <label>{t('yourName')}<input value={name} onChange={(e) => setName(e.target.value)} /></label>
            <button className="btn" disabled={phone.replace(/\D/g, '').length < 8} onClick={() => send()}>{t('sendCode')}</button>
            <button className="link" onClick={() => verify('+96890000001', '1234')}>{t('demoLogin')} (Ahmed)</button>
          </div>
        ) : (
          <div className="form">
            <p className="muted">{t('demoCode', { c: sent })}</p>
            <label>{t('code')}<input dir="ltr" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} autoFocus /></label>
            <button className="btn" onClick={() => verify()}>{t('verify')}</button>
          </div>
        )}
        {err && <p className="err" role="alert">{err}</p>}
      </div>
    </div>
  );
}

export function Orders() {
  const { t, lang, token } = useApp();
  const [list, setList] = useState<any[] | null>(null);
  useEffect(() => { api('/api/orders', { token }).then(setList); }, [token]);
  return (
    <div className="wrap page narrow">
      <h1 className="ptitle">{t('orders')}</h1>
      {list && !list.length && <div className="card">{t('noOrders')}</div>}
      {list?.map((o) => (
        <Link key={o.id} to={`/orders/${o.id}`} className="card orow">
          <div className="grow"><b>{o.number}</b><div className="muted">{lang === 'ar' ? o.summary_ar : o.summary_en}</div><small className="muted">{fmtDate(lang, o.delivery_date)} · {slotLabel(o.slot)}</small></div>
          <div className="end"><StatusBadge s={o.status} /><b>{omr(o.total_baisa, lang)}</b></div>
        </Link>
      ))}
    </div>
  );
}

export function OrderDetail() {
  const { t, lang, token, refreshMe } = useApp();
  const { id } = useParams();
  const [sp] = useSearchParams();
  const [o, setO] = useState<any>(null);
  const load = () => api(`/api/orders/${id}`, { token }).then(setO);
  useEffect(() => { load(); const h = setInterval(load, 10000); return () => clearInterval(h); }, [id, token]);
  if (!o) return null;
  const cancel = async () => { await api(`/api/orders/${id}/cancel`, { token, body: {} }); await load(); refreshMe(); };
  const live = o.status === 'out_for_delivery';
  const gps = live && o.tracking.live && o.tracking.van && o.tracking.dest;
  return (
    <div className="wrap page narrow">
      {sp.get('new') && <p className="ok" role="status">✓ {t('orderPlaced')}</p>}
      <div className="track card">
        {/* Live: the van's GPS from the driver app. Otherwise a simulated progress line, labelled as demo. */}
        {gps ? <LiveTrackMap van={o.tracking.van} dest={o.tracking.dest} label={t('trk_live')} />
          : (live || o.status === 'delivered') && <TrackMap progress={o.tracking.progress} />}
        <div className="track-body">
          {live && !gps && <small className="muted">{t('trk_simulated')}</small>}
          <div className="sec-head"><span className="eyebrow-dark">{gps ? (o.tracking.next ? t('trk_next') : t('trk_stopsBefore', { n: o.tracking.stopsBefore })) : live && o.tracking.stopsBefore != null ? t('onTheWay', { n: o.tracking.stopsBefore }) : <StatusBadge s={o.status} />}</span><small className="muted">#{o.number}</small></div>
          <h2>{gps ? t('trk_etaLive', { t: fmtTime(lang, o.tracking.eta) }) : live && o.tracking.eta ? t('arriving', { t: fmtTime(lang, o.tracking.eta) }) : `${fmtDate(lang, o.delivery_date)} · ${slotLabel(o.slot)}`}</h2>
          {o.driver_name && (
            <div className="driver"><span className="avatar">{o.driver_name.slice(0, 2).toUpperCase()}</span>
              <div className="grow"><b>{o.driver_name}</b><small className="muted">{t('van')} {o.van_no} · {o.route_code}</small></div>
              <a className="iconbtn" href={`tel:${o.driver_phone}`} aria-label="Call driver">☎</a></div>
          )}
          <Timeline order={o} />
          {o.empties_expected > 0 && o.status !== 'delivered' && o.status !== 'cancelled' && <div className="card inset">♻ {t('keepEmpties', { n: o.empties_expected })}</div>}
        </div>
      </div>
      <div className="card">
        {o.items.map((i: any) => <div key={i.id} className="sumrow"><span>{lang === 'ar' ? i.name_ar : i.name_en} × {i.qty}{i.is_free && <small className="muted"> · {lang === 'ar' ? i.promo_ar : i.promo_en}</small>}</span><span>{i.is_free ? t('freeItem') : omr(i.line_baisa, lang)}</span></div>)}
        <div className="sumrow"><span>{t('deliveryFee')}</span><span>{o.delivery_fee_baisa > 0 ? omr(o.delivery_fee_baisa, lang) : t('freeDelivery')}</span></div>
        <div className="sumrow vatline"><span>{t('vatIncluded')}</span><span>{omr(vatOf(o.goods_baisa + o.delivery_fee_baisa), lang)}</span></div>
        {o.deposit_baisa > 0 && <div className="sumrow"><span>{t('depositNoVat')}</span><span>{omr(o.deposit_baisa, lang)}</span></div>}
        <div className="sumrow total"><span>{t('total')}</span><span>{omr(o.total_baisa, lang)}</span></div>
        <div className="receipt-foot">
          <div className="qr-ph" aria-label={t('einvoiceQr')}>QR<br />{t('einvoiceQr')}</div>
          <small className="muted">#{o.number}<br />{t(o.payment_method)}{o.card_last4 ? ` ••${o.card_last4}` : ''} · {t(`pay_${o.payment_status}` as any)}</small>
        </div>
        <div className="row"><Link className="btn btn-ghost" to={`/help?order=${o.id}`}>{t('reportProblem')}</Link>
          {(o.status === 'placed' || o.status === 'confirmed') && <button className="btn btn-ghost" onClick={cancel}>{t('cancelOrder')}</button>}</div>
      </div>
    </div>
  );
}

export function Account() {
  const { t, lang, token, me, refreshMe, setToken, name } = useApp();
  const [wallet, setWallet] = useState<any>(null);
  const [bottles, setBottles] = useState<any>(null);
  const [amount, setAmount] = useState(5);
  const [card, setCard] = useState('4242 4242 4242 4242');
  const [err, setErr] = useState('');
  const load = () => { api('/api/wallet', { token }).then(setWallet); api('/api/bottles', { token }).then(setBottles); refreshMe(); };
  useEffect(() => { load(); }, [token]);
  if (!me) return null;
  const topup = async () => {
    setErr('');
    try { await api('/api/wallet/topup', { token, body: { amountBaisa: amount * 1000, card: { number: card } } }); load(); }
    catch (e) { setErr(errorText(lang, (e as ApiErr).code)); }
  };
  const setSub = async (status: string) => { await api(`/api/subscriptions/${me.subscription!.id}`, { token, method: 'PATCH', body: { status } }); refreshMe(); };
  return (
    <div className="wrap page">
      <div className="sec-head"><h1 className="ptitle">{t('greeting')}, {me.name || me.phone}</h1><button className="btn btn-ghost btn-sm" onClick={() => { api('/api/auth/logout', { token, body: {} }); setToken(null); }}>{t('signOut')}</button></div>
      <div className="grid3">
        <div className="card stat"><small>{t('emptiesWithYou')}</small><b>{me.bottlesHeld}</b><small className="muted">{t('depositHeld')}: {omr(me.depositBaisa, lang)}</small></div>
        <div className="card stat"><small>{t('walletBalance')}</small><b>{omr(me.walletBaisa, lang)}</b></div>
        <div className="card stat"><small>{t('nextDelivery')}</small>{me.nextDelivery ? <><b className="mid">{fmtDate(lang, me.nextDelivery.delivery_date)}</b><Link className="link" to={`/orders/${me.nextDelivery.id}`}>{me.nextDelivery.units} · {slotLabel(me.nextDelivery.slot)}</Link></> : <b>–</b>}</div>
      </div>
      {me.subscription && (
        <div className="card sumbar">
          <div><small className="muted">{t('activeSub')} · {t(me.subscription.status === 'active' ? 'active' : 'paused')}</small>
            <b>{me.subscription.qty} × {name(me.subscription)} · {t(me.subscription.frequency as any)} · {dayName(lang, me.subscription.delivery_day)} {slotLabel(me.subscription.slot)}</b>
            <small className="muted">{t('nextOn', { d: fmtDate(lang, me.subscription.next_date) })}</small></div>
          <div className="row">
            {me.subscription.status === 'active' ? <button className="btn btn-ghost btn-sm" onClick={() => setSub('paused')}>{t('pause')}</button> : <button className="btn btn-sm" onClick={() => setSub('active')}>{t('resume')}</button>}
            <button className="btn btn-ghost btn-sm" onClick={() => setSub('cancelled')}>{t('cancel')}</button>
          </div>
        </div>
      )}
      <div className="card mt"><h3>{t('addressBook')}</h3><AddressBook /></div>
      <div className="grid2 mt">
        <div className="card">
          <h3>{t('topUpWallet')}</h3>
          <div className="chipsel">{[5, 10, 20].map((a) => <button key={a} className={amount === a ? 'chip on' : 'chip'} aria-pressed={amount === a} onClick={() => setAmount(a)}>{omr(a * 1000, lang)}</button>)}</div>
          <label className="form">{t('cardNumber')}<input dir="ltr" value={card} onChange={(e) => setCard(e.target.value)} /><small className="muted">{t('testCardHint')}</small></label>
          <button className="btn" onClick={topup}>{t('topUp')}</button>
          {err && <p className="err" role="alert">{err}</p>}
          <h3 className="mt">{t('walletLedger')}</h3>
          {wallet?.ledger.map((l: any) => <div key={l.id} className="sumrow"><span>{t(l.kind === 'topup' ? 'topUp' : l.kind === 'refund' ? 'pay_refunded' : 'bo_payment')} · <small className="muted">{l.ref}</small></span><span className={l.amount_baisa < 0 ? 'neg' : 'pos'}>{omr(l.amount_baisa, lang)}</span></div>)}
        </div>
        <div className="card">
          <h3>{t('bottleLedger')}</h3>
          {bottles?.ledger.map((l: any) => <div key={l.id} className="sumrow"><span>{l.number ?? ''} <small className="muted">{l.note}</small></span><span>{l.bottles_after} · {omr(l.deposit_after, lang)}</span></div>)}
        </div>
      </div>
    </div>
  );
}

// ---------- Help: chat bot ----------
// Quick replies and typed questions, answered by the server from the customer's own data.
// "Talk to a person" turns the chat into a help request the back office follows up.
type Msg = { from: 'bot' | 'me'; text: string };
export function Help() {
  const { t, lang, token } = useApp();
  const [params] = useSearchParams();
  const orderId = params.get('order') ? Number(params.get('order')) : null;
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [quick, setQuick] = useState<string[]>([]);
  const [handover, setHandover] = useState(false);
  const [topic, setTopic] = useState('');
  const [note, setNote] = useState('');
  const [text, setText] = useState('');
  const [tickets, setTickets] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const ask = async (body: { intent?: string; text?: string }, mine?: string) => {
    if (mine) setMsgs((m) => [...m, { from: 'me', text: mine }]);
    try {
      const r = await api('/api/help/chat', { token, body: { ...body, lang } });
      setMsgs((m) => [...m, { from: 'bot', text: r.text }]);
      setQuick(r.quick); setHandover(r.handover);
    } catch { setMsgs((m) => [...m, { from: 'bot', text: errorText(lang) }]); }
  };
  const loadTickets = () => api('/api/support', { token }).then(setTickets).catch(() => {});
  useEffect(() => { setMsgs([]); ask({}); loadTickets(); }, [token, lang]);
  const submit = async () => {
    setErr('');
    const transcript = msgs.slice(-8).map((m) => `${m.from === 'me' ? 'Customer' : 'Bot'}: ${m.text.replace(/\n/g, ' ')}`).join(' | ');
    try {
      const r = await api('/api/support', { token, body: { orderId, topic, note: [note.trim(), transcript].filter(Boolean).join(' || ').slice(0, 500) } });
      setMsgs((m) => [...m, { from: 'bot', text: t('ticketCreated', { n: r.number, h: SUPPORT_CONTACT.hours }) }]);
      setHandover(false); setTopic(''); setNote(''); setQuick(['menu']); loadTickets();
    } catch (e) { setErr(errorText(lang, (e as ApiErr).code)); }
  };
  const send = (e: React.FormEvent) => { e.preventDefault(); const v = text.trim(); if (!v) return; setText(''); ask({ text: v }, v); };
  return (
    <div className="wrap page help">
      <h1 className="ptitle">{t('helpTitle')}</h1>
      <div className="co">
        <div className="co-main">
          <div className="card chat" aria-live="polite">
            {msgs.map((m, i) => <div key={i} className={m.from === 'me' ? 'bubble me' : 'bubble'}><span className="sr-only">{m.from === 'me' ? t('you') : t('assistant')}: </span>{m.text}</div>)}
            {!handover && quick.length > 0 && <div className="row wrapq">{quick.map((q) => <button key={q} className="chip" onClick={() => ask({ intent: q }, t(`bot_q_${q}` as any))}>{t(`bot_q_${q}` as any)}</button>)}</div>}
            {handover && (
              <div className="card inset">
                <b>{t('pickTopic')}</b>
                <div className="row wrapq">{SUPPORT_TOPICS.map((x) => <button key={x} className={topic === x ? 'chip on' : 'chip'} aria-pressed={topic === x} onClick={() => setTopic(x)}>{t(`topic_${x}` as any)}</button>)}</div>
                <label>{t('addNote')}<textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} /></label>
                <button className="btn" disabled={!topic} onClick={submit}>{t('submitRequest')}</button>
                {err && <p className="err" role="alert">{err}</p>}
              </div>
            )}
            <form className="chat-input" onSubmit={send}>
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('chatPlaceholder')} aria-label={t('chatPlaceholder')} />
              <button className="btn" disabled={!text.trim()}>{t('send')}</button>
            </form>
          </div>
        </div>
        <aside className="card co-sum">
          <h3>{t('callUs')}</h3>
          <p><a className="btn btn-block" href={SUPPORT_CONTACT.tel}><span dir="ltr">{SUPPORT_CONTACT.phone}</span></a></p>
          <small className="muted">{SUPPORT_CONTACT.hours} · {t('demoContact')}</small>
          {tickets.length > 0 && <>
            <h3>{t('myRequests')}</h3>
            {tickets.slice(0, 6).map((x) => <div key={x.id} className="sumrow"><span>{x.number} · {t(`topic_${x.topic}` as any)}{x.order_number ? ` · ${x.order_number}` : ''}</span><span className={x.status === 'resolved' ? 'pos' : 'muted'}>{t(`ticket_${x.status}` as any)}</span></div>)}
          </>}
        </aside>
      </div>
    </div>
  );
}
