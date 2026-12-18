import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from './state';
import { imgOf, type Product } from './api';
import { omr, STATUS_STEPS, fmtTime } from '../../shared/i18n';

export function Header() {
  const { t, lang, setLang, me, cart, token } = useApp();
  const count = Object.values(cart).reduce((a, b) => a + b, 0);
  const [open, setOpen] = useState(false);
  return (
    <header className="hdr">
      <div className="wrap hdr-in">
        <Link to="/" className="logo" aria-label="Barzman home"><img src="/img/logo.png" alt="Barzman" /></Link>
        <nav className={open ? 'nav open' : 'nav'} onClick={() => setOpen(false)}>
          <NavLink to="/shop">{t('nav_shop')}</NavLink>
          <NavLink to="/subscribe">{t('nav_subscribe')}</NavLink>
          <a href="/#how">{t('nav_how')}</a>
          {token && <NavLink to="/orders">{t('nav_orders')}</NavLink>}
          {token && <NavLink to="/account">{t('nav_account')}</NavLink>}
          <NavLink to="/help">{t('help')}</NavLink>
        </nav>
        <div className="hdr-actions">
          <button className="pill-btn" onClick={() => setLang(lang === 'en' ? 'ar' : 'en')} aria-label="Switch language">
            {lang === 'en' ? 'ع' : 'EN'}
          </button>
          <Link to="/checkout" className="pill-btn cart-btn" aria-label={t('cart')}>
            <CartIcon /> {count > 0 && <span className="badge">{count}</span>}
          </Link>
          {me ? <Link to="/account" className="btn btn-sm">{me.name || me.phone}</Link>
            : <Link to="/login" className="btn btn-sm">{t('signIn')}</Link>}
          <button className="pill-btn menu-btn" aria-label="Menu" onClick={() => setOpen(!open)}>☰</button>
        </div>
      </div>
    </header>
  );
}

/** Floating help button: stays in the corner of every page so help is never hard to find. */
export function HelpFab() {
  const { t } = useApp();
  const { pathname } = useLocation();
  const order = pathname.match(/^\/orders\/(\d+)/)?.[1];
  if (pathname === '/help' || pathname === '/login') return null;
  return (
    <Link to={order ? `/help?order=${order}` : '/help'} className="help-fab" aria-label={t('helpTitle')}>
      <span aria-hidden="true">?</span> {t('help')}
    </Link>
  );
}

export function Footer() {
  const { t, lang } = useApp();
  return (
    <footer className="ftr">
      <div className="ftr-band"><div className="wrap"><img src="/img/logo-white.png" alt="Barzman" className="ftr-logo" />
        <div className="ftr-tag">{lang === 'ar' ? t('brandTag') : `${t('brandTag')} · لكل لحظة`}</div></div></div>
      <div className="ftr-bottom"><div className="wrap ftr-row"><span>{t('demoNote')}</span><span>© Barzman</span></div></div>
    </footer>
  );
}

export function Stepper({ qty, onChange, label }: { qty: number; onChange: (n: number) => void; label: string }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button onClick={() => onChange(qty - 1)} aria-label="Less" disabled={qty <= 0}>−</button>
      <span aria-live="polite">{qty}</span>
      <button className="plus" onClick={() => onChange(qty + 1)} aria-label="More">+</button>
    </div>
  );
}

export function ProductCard({ p, compact }: { p: Product; compact?: boolean }) {
  const { t, lang, name, cart, setQty, promotions } = useApp();
  const qty = cart[p.id] ?? 0;
  const out = p.available <= 0;
  const promo = promotions.find((x) => x.product_id === p.id);
  return (
    <div className={`pcard${compact ? ' compact' : ''}${out ? ' is-out' : ''}`}>
      <div className="pimg"><img src={imgOf(p)} alt={name(p)} loading="lazy" />{promo && <span className="promo-tag">{lang === 'ar' ? promo.name_ar : promo.name_en}</span>}</div>
      <div className="pbody">
        <div className="pname">{name(p)}</div>
        <div className="pdesc">{lang === 'ar' ? p.desc_ar : p.desc_en}</div>
        {!out && p.available <= 10 && <div className="stock-low">{t('onlyLeft', { n: p.available })}</div>}
        <div className="prow">
          <span className="price">{omr(p.price_baisa, lang)}</span>
          {out ? <span className="stock-out" role="status">{t('outOfStock')}</span>
            : qty === 0 ? <button className="btn btn-sm" onClick={() => setQty(p.id, 1)}>{t('add')}</button>
              : <Stepper qty={qty} onChange={(n) => setQty(p.id, n)} label={name(p)} />}
        </div>
      </div>
    </div>
  );
}

export function StatusBadge({ s }: { s: string }) {
  const { t } = useApp();
  return <span className={`sbadge s-${s}`}>{t(`status_${s}` as any)}</span>;
}

export function Timeline({ order }: { order: any }) {
  const { t, lang } = useApp();
  const at = (s: string) => order.events.find((e: any) => e.status === s)?.at;
  if (order.status === 'cancelled' || order.status === 'failed') {
    return <ul className="timeline">{order.events.map((e: any, i: number) => (
      <li key={i} className="done"><span>{t(`status_${e.status}` as any)}{e.note && <small>{e.note}</small>}</span><time>{fmtTime(lang, e.at)}</time></li>))}</ul>;
  }
  return (
    <ul className="timeline">
      {STATUS_STEPS.map((s) => {
        const when = at(s);
        const note = order.events.find((e: any) => e.status === s)?.note;
        return <li key={s} className={when ? 'done' : ''}><span>{t(`status_${s}` as any)}{note && <small>{note}</small>}</span><time>{when ? fmtTime(lang, when) : '–'}</time></li>;
      })}
    </ul>
  );
}

/** Stylised route map. No map provider key is needed for the demo; GPS feed comes with the driver app. */
export function TrackMap({ progress }: { progress: number }) {
  const path = 'M 60 300 L 60 210 L 160 210 L 160 120 L 300 120 L 300 60 L 420 60';
  return (
    <svg viewBox="0 0 480 340" className="tmap" role="img" aria-label="Van position on route">
      <rect width="480" height="340" fill="var(--map-ground)" />
      {[40, 150, 260].map((y) => <rect key={y} x="0" y={y} width="480" height="18" fill="#fff" />)}
      {[30, 140, 280, 400].map((x) => <rect key={x} x={x} y="0" width="18" height="340" fill="#fff" />)}
      <rect x="190" y="175" width="70" height="60" rx="6" fill="var(--map-block)" />
      <rect x="330" y="180" width="110" height="70" rx="6" fill="var(--map-block)" />
      <path d={path} fill="none" stroke="var(--azure)" strokeWidth="5" strokeDasharray="2 10" strokeLinecap="round" />
      <path id="route" d={path} fill="none" stroke="var(--azure)" strokeWidth="5" pathLength={1} strokeDasharray={`${progress} 1`} strokeLinecap="round" />
      <circle cx="420" cy="60" r="11" fill="var(--azure)" stroke="#fff" strokeWidth="4" />
      <VanDot progress={progress} path={path} />
    </svg>
  );
}

function VanDot({ progress, path }: { progress: number; path: string }) {
  // Walk the polyline to find the point at `progress`.
  const pts = path.replace(/[ML]/g, '').trim().split(/\s+/).map(Number);
  const xy: [number, number][] = [];
  for (let i = 0; i < pts.length; i += 2) xy.push([pts[i], pts[i + 1]]);
  const seg = xy.slice(1).map((p, i) => Math.hypot(p[0] - xy[i][0], p[1] - xy[i][1]));
  let d = seg.reduce((a, b) => a + b, 0) * progress;
  let [x, y] = xy[0];
  for (let i = 0; i < seg.length; i++) {
    if (d <= seg[i]) { const f = d / seg[i]; x = xy[i][0] + (xy[i + 1][0] - xy[i][0]) * f; y = xy[i][1] + (xy[i + 1][1] - xy[i][1]) * f; break; }
    d -= seg[i]; [x, y] = xy[i + 1];
  }
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r="18" fill="var(--azure)" stroke="#fff" strokeWidth="4" />
      <rect x="-8" y="-5" width="16" height="10" rx="2" fill="#fff" />
    </g>
  );
}

export function RequireLogin({ children }: { children: ReactNode }) {
  const { token, t } = useApp();
  const nav = useNavigate();
  if (!token) {
    return <div className="wrap page"><div className="card center"><h2>{t('signInToContinue')}</h2>
      <button className="btn" onClick={() => nav('/login?next=' + encodeURIComponent(location.pathname))}>{t('signIn')}</button></div></div>;
  }
  return <>{children}</>;
}

function CartIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6" /><circle cx="10" cy="20" r="1.4" /><circle cx="17" cy="20" r="1.4" /></svg>;
}
