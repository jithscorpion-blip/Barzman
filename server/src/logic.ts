// Pure business rules, kept separate so they can be unit tested without a database.

/** bundle_of / bundle_qty: a bundle is sold as one item but ships as bundle_qty units of another product. */
export type QuoteProduct = { id: string; price_baisa: number; deposit_baisa: number; kind: string; bundle_of?: string | null; bundle_qty?: number | null };
export type QuoteLine = { productId: string; qty: number };
/** Buy `buy_qty` of a product, get `free_qty` of `free_product_id` (default: the same product) free. */
export type Promo = { id: number; product_id: string; buy_qty: number; free_qty: number; free_product_id?: string | null; name_en?: string; name_ar?: string };
/** Delivery fee (VAT-inclusive) charged when paid goods are below `free_from_baisa`. */
export type FeeRule = { fee_baisa: number; free_from_baisa: number };

export type QuoteItem = {
  productId: string; qty: number; unit_baisa: number; line_baisa: number;
  free: boolean; promoId: number | null;
  stockProductId: string; stockQty: number; // what physically leaves the warehouse
};

export type Quote = {
  lines: QuoteItem[];
  physical: QuoteLine[]; // units per stock product, bundles opened and free units included
  goods_baisa: number; // paid goods, VAT-inclusive
  delivery_fee_baisa: number; // VAT-inclusive
  free_delivery_from_baisa: number;
  to_free_delivery_baisa: number; // how much more goods would make delivery free (0 if already free)
  returnable_qty: number;
  empties_expected: number;
  new_bottles: number;
  deposit_baisa: number; // not subject to VAT
  total_baisa: number;
};

/**
 * Prices an order. Promotions add their free units as separate zero-price lines. Bundles ship as
 * units of their base product. The delivery fee applies when paid goods (VAT-inclusive, deposit
 * excluded) are below the free-delivery threshold.
 *
 * Returnable 18.9L rule: every returnable bottle delivered, free or bundled ones included, is swapped
 * against an empty the customer already holds. Bottles that cannot be swapped are new to the customer
 * and carry a refundable deposit. Deposit never touches the wallet balance.
 */
export function quote(lines: QuoteLine[], catalog: Map<string, QuoteProduct>, bottlesHeld: number, opts: { promos?: Promo[]; fee?: FeeRule } = {}): Quote {
  const merged = new Map<string, number>();
  for (const l of lines) merged.set(l.productId, (merged.get(l.productId) ?? 0) + l.qty);
  const physicalOf = (productId: string, qty: number) => {
    const p = catalog.get(productId);
    if (!p) throw new Error(`unknown product ${productId}`);
    const base = p.bundle_of ? catalog.get(p.bundle_of) : p;
    if (!base) throw new Error(`unknown bundle base ${p.bundle_of}`);
    return { base, stockProductId: base.id, stockQty: qty * (p.bundle_of ? p.bundle_qty ?? 1 : 1) };
  };
  let goods = 0;
  const out: QuoteItem[] = [];
  for (const [productId, qty] of merged) {
    const p = catalog.get(productId);
    if (!p) throw new Error(`unknown product ${productId}`);
    if (!Number.isInteger(qty) || qty < 1) throw new Error('bad quantity');
    const line = p.price_baisa * qty;
    goods += line;
    const ph = physicalOf(productId, qty);
    out.push({ productId, qty, unit_baisa: p.price_baisa, line_baisa: line, free: false, promoId: null, stockProductId: ph.stockProductId, stockQty: ph.stockQty });
  }
  for (const paid of [...out]) {
    const promo = (opts.promos ?? []).find((x) => x.product_id === paid.productId && x.buy_qty > 0 && x.free_qty > 0);
    if (!promo) continue;
    const freeQty = Math.floor(paid.qty / promo.buy_qty) * promo.free_qty;
    if (freeQty < 1) continue;
    const freeId = promo.free_product_id || paid.productId;
    const ph = physicalOf(freeId, freeQty);
    out.push({ productId: freeId, qty: freeQty, unit_baisa: 0, line_baisa: 0, free: true, promoId: promo.id, stockProductId: ph.stockProductId, stockQty: ph.stockQty });
  }
  const physical = new Map<string, number>();
  let returnable = 0;
  let depositUnit = 0;
  for (const l of out) {
    physical.set(l.stockProductId, (physical.get(l.stockProductId) ?? 0) + l.stockQty);
    const base = catalog.get(l.stockProductId)!;
    if (base.kind === 'returnable') {
      returnable += l.stockQty;
      depositUnit = base.deposit_baisa;
    }
  }
  const empties = Math.min(returnable, Math.max(0, bottlesHeld));
  const newBottles = returnable - empties;
  const deposit = newBottles * depositUnit;
  const freeFrom = opts.fee?.free_from_baisa ?? 0;
  const fee = opts.fee && goods > 0 && goods < freeFrom ? opts.fee.fee_baisa : 0;
  return {
    lines: out,
    physical: [...physical].map(([productId, qty]) => ({ productId, qty })),
    goods_baisa: goods,
    delivery_fee_baisa: fee,
    free_delivery_from_baisa: freeFrom,
    to_free_delivery_baisa: fee > 0 ? freeFrom - goods : 0,
    returnable_qty: returnable,
    empties_expected: empties,
    new_bottles: newBottles,
    deposit_baisa: deposit,
    total_baisa: goods + fee + deposit,
  };
}

/** Bottle balance after the driver delivers `returnable` full bottles and collects `collected` empties. */
export function settleBottles(opts: {
  bottlesHeld: number;
  depositHeld: number;
  returnable: number;
  collected: number;
  depositPaidOnOrder: number;
  depositUnit: number;
}) {
  const bottlesAfter = opts.bottlesHeld - opts.collected + opts.returnable;
  const covered = opts.depositHeld + opts.depositPaidOnOrder;
  const required = bottlesAfter * opts.depositUnit;
  // If the customer handed back fewer empties than expected, they keep extra bottles: the
  // missing deposit is charged on delivery so deposit always equals bottles x unit deposit.
  const extraDeposit = Math.max(0, required - covered);
  return { bottlesAfter, depositAfter: covered + extraDeposit, extraDeposit };
}

export function luhn(num: string): boolean {
  const d = num.replace(/\D/g, '');
  if (d.length < 12 || d.length > 19) return false;
  let sum = 0;
  let alt = false;
  for (let i = d.length - 1; i >= 0; i--) {
    let n = Number(d[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

/** Test-mode card check. No real gateway: 4000 0000 0000 0002 always declines. */
export function testCharge(cardNumber: string): { ok: true; last4: string } | { ok: false; reason: string } {
  const d = cardNumber.replace(/\D/g, '');
  if (!luhn(d)) return { ok: false, reason: 'card_invalid' };
  if (d === '4000000000000002') return { ok: false, reason: 'card_declined' };
  return { ok: true, last4: d.slice(-4) };
}

/** Today's date in Oman (UTC+4, no daylight saving). */
export function omanToday(now = new Date()): string {
  return new Date(now.getTime() + 4 * 3600_000).toISOString().slice(0, 10);
}

export function addDays(date: string, n: number): string {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function weekday(date: string): number {
  return new Date(date + 'T00:00:00Z').getUTCDay();
}

/** Next delivery dates for a route, starting tomorrow (same-day cut-off is out of scope for the demo). */
export function nextDeliveryDates(days: number[], from: string, count = 6): string[] {
  const out: string[] = [];
  for (let i = 1; i <= 35 && out.length < count; i++) {
    const d = addDays(from, i);
    if (days.includes(weekday(d))) out.push(d);
  }
  return out;
}

export function nextOnWeekday(day: number, from: string): string {
  for (let i = 1; i <= 7; i++) {
    const d = addDays(from, i);
    if (weekday(d) === day) return d;
  }
  return addDays(from, 7);
}

export function advance(date: string, frequency: 'weekly' | 'biweekly' | 'monthly'): string {
  return addDays(date, frequency === 'weekly' ? 7 : frequency === 'biweekly' ? 14 : 28);
}

export const STATUS_FLOW = ['placed', 'confirmed', 'loaded', 'out_for_delivery', 'delivered'] as const;
export type Status = (typeof STATUS_FLOW)[number] | 'cancelled' | 'failed';

export function canMove(from: Status, to: Status): boolean {
  if (from === 'delivered' || from === 'cancelled' || from === 'failed') return false;
  if (to === 'cancelled') return from === 'placed' || from === 'confirmed';
  if (to === 'failed') return from === 'out_for_delivery';
  const a = STATUS_FLOW.indexOf(from as any);
  const b = STATUS_FLOW.indexOf(to as any);
  return a >= 0 && b === a + 1;
}

export function fmtOmr(baisa: number): string {
  return `OMR ${(baisa / 1000).toFixed(3)}`;
}

/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Areas within this distance of their centre count as covered by that route. */
export const COVERAGE_KM = 15;

/** Nearest delivery area to a pin. Demo approximation: area centres, not drawn route polygons. */
export function nearestArea<T extends { lat: number | null; lng: number | null }>(areas: T[], point: { lat: number; lng: number }) {
  let best: { area: T; km: number } | null = null;
  for (const a of areas) {
    if (a.lat == null || a.lng == null) continue;
    const km = distanceKm(point, { lat: a.lat, lng: a.lng });
    if (!best || km < best.km) best = { area: a, km };
  }
  return best ? { ...best, covered: best.km <= COVERAGE_KM } : null;
}
