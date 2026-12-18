import Fastify, { type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import { z } from 'zod';
import { HttpError, one, pool, q, tx, type Db } from './db.ts';
import {
  addDays, advance, canMove, fmtOmr, nearestArea, nextOnWeekday, omanToday, quote, settleBottles, testCharge,
  type Promo, type QuoteProduct, type Status,
} from './logic.ts';
import {
  activeSlots, availability, dispatchStock, getSettings, moveOrder, moveStock, OPEN_STATUSES, planView,
  reserveSlot, replanDay, resequence, returnStock, setFrozen, slotLabelOf, stockRows,
} from './capacity.ts';

import { detectIntent, reply, type BotData } from './helpbot.ts';

const DEMO_OTP = '1234';
const SUPPORT_TOPICS = ['late_delivery', 'missing_item', 'damaged_bottle', 'wrong_item', 'billing', 'deposit_empties', 'other'] as const; // same list as shared/i18n.ts
const STOCK_REASONS = ['production_receipt', 'count_correction', 'damage', 'expiry', 'transfer'] as const;
const REASON_CODES = ['not_home', 'wrong_address', 'refused', 'van_issue', 'out_of_stock', 'customer_request', 'duplicate', 'payment'] as const;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'barzman-demo';
const DELIVERY_MINUTES = 40; // simulated drive time once a van is out for delivery

type Auth = { token: string; role: 'customer' | 'admin'; customerId: number | null };

const phoneSchema = z.string().trim().min(8).max(20);
const itemsSchema = z.array(z.object({ productId: z.string(), qty: z.number().int().min(1).max(50) })).min(1).max(20);
const paySchema = z.enum(['wallet', 'card', 'cod']);
const cardSchema = z.object({ number: z.string().min(12).max(23) }).optional();

export function normalizePhone(raw: string): string {
  const d = raw.replace(/\D/g, '');
  if (d.length === 8) return '+968' + d;
  if (d.startsWith('968') && d.length === 11) return '+' + d;
  if (d.startsWith('00968')) return '+' + d.slice(2);
  return '+' + d;
}

async function auth(req: FastifyRequest, role: 'customer' | 'admin'): Promise<Auth> {
  const h = req.headers.authorization ?? '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token) throw new HttpError(401, 'unauthorized');
  const s = await one<{ role: 'customer' | 'admin'; customer_id: number | null }>(
    pool, 'select role, customer_id from sessions where token=$1', [token]);
  if (!s || s.role !== role) throw new HttpError(401, 'unauthorized');
  return { token, role: s.role, customerId: s.customer_id };
}

async function newSession(db: Db, role: 'customer' | 'admin', customerId: number | null) {
  const token = randomBytes(24).toString('base64url');
  await q(db, 'insert into sessions (token, role, customer_id) values ($1,$2,$3)', [token, role, customerId]);
  return token;
}

async function catalogMap(db: Db) {
  const rows = await q<QuoteProduct & { active: boolean }>(db, 'select id, price_baisa, deposit_baisa, kind, active, bundle_of, bundle_qty from products');
  // Inactive products cannot be ordered, but a bundle's base product is still needed to open it.
  return new Map(rows.filter((r) => r.active || rows.some((b) => b.active && b.bundle_of === r.id)).map((r) => [r.id, r]));
}

/** Promotions running today (Oman date), and the delivery fee rule from settings. */
async function pricing(db: Db) {
  const today = omanToday();
  const promos = await q<Promo>(db, `select * from promotions where active and (starts_on is null or starts_on <= $1) and (ends_on is null or ends_on >= $1) order by id`, [today]);
  const s = await getSettings(db);
  return { promos, fee: { fee_baisa: s.deliveryFeeBaisa, free_from_baisa: s.freeDeliveryFromBaisa } };
}

async function loadCustomer(db: Db, id: number, lock = false) {
  const c = await one(db, `select * from customers where id=$1 ${lock ? 'for update' : ''}`, [id]);
  if (!c) throw new HttpError(404, 'customer_not_found');
  return c;
}

async function addWallet(db: Db, customerId: number, kind: string, amount: number, ref: string) {
  const r = await one<{ wallet_baisa: number }>(db,
    'update customers set wallet_baisa = wallet_baisa + $2 where id=$1 returning wallet_baisa', [customerId, amount]);
  await q(db, 'insert into wallet_ledger (customer_id, kind, amount_baisa, balance_after, ref) values ($1,$2,$3,$4,$5)',
    [customerId, kind, amount, r!.wallet_baisa, ref]);
  return r!.wallet_baisa;
}

async function event(db: Db, orderId: number, status: string, note = '') {
  await q(db, 'insert into order_events (order_id, status, note) values ($1,$2,$3)', [orderId, status, note]);
}

type CreateOrder = {
  customerId: number;
  addressId: number;
  items: { productId: string; qty: number }[];
  deliveryDate: string;
  slot: string; // slot template id (s1, s2, s3)
  paymentMethod: 'wallet' | 'card' | 'cod';
  card?: { number: string };
  cardLast4?: string | null; // card already on file (subscriptions)
  channel: 'app' | 'web' | 'backoffice' | 'subscription';
  subscriptionId?: number;
  skipHorizon?: boolean; // first subscription delivery can fall one day past the booking window
  force?: boolean; // book even if the slot is full (subscription runs); the planner flags the overflow
  walletFallbackToCod?: boolean;
};

async function createOrder(c: pg.PoolClient, o: CreateOrder) {
  const cust = await loadCustomer(c, o.customerId, true);
  if (cust.status !== 'active') throw new HttpError(403, 'customer_on_hold');
  const addr = await one(c, `select a.* from addresses a where a.id=$1 and a.customer_id=$2 and not a.archived`, [o.addressId, o.customerId]);
  if (!addr) throw new HttpError(400, 'address_not_found');
  const cat = await catalogMap(c);
  // Bottles already promised to undelivered orders cannot be swapped twice.
  const pending = await one<{ n: number }>(c, `select coalesce(sum(empties_expected),0)::int as n from orders
    where customer_id=$1 and status in ('placed','confirmed','loaded','out_for_delivery')`, [o.customerId]);
  let qt;
  try {
    qt = quote(o.items, cat, Math.max(0, cust.bottles_held - (pending?.n ?? 0)), await pricing(c));
  } catch {
    throw new HttpError(400, 'bad_items');
  }

  // Slot capacity (time + EF) picks the van; then stock is checked against what is not yet promised.
  // Capacity and stock work on physical units: bundles opened, free promotion units included.
  const slot = await reserveSlot(c, { addressId: o.addressId, date: o.deliveryDate, slotId: o.slot, lines: qt.physical, force: o.force, skipHorizon: o.skipHorizon });
  const avail = new Map((await stockRows(c, slot.warehouseId, true)).map((r) => [r.product_id, r.available]));
  for (const l of qt.physical) {
    if ((avail.get(l.productId) ?? 0) < l.qty) throw new HttpError(409, 'out_of_stock', l.productId);
  }

  let method = o.paymentMethod;
  let paymentStatus: 'pending' | 'paid' = 'pending';
  let last4: string | null = null;
  let note = '';
  if (method === 'wallet') {
    if (cust.wallet_baisa < qt.total_baisa) {
      if (!o.walletFallbackToCod) throw new HttpError(400, 'insufficient_wallet');
      method = 'cod';
      note = 'Wallet balance too low, switched to cash on delivery';
    } else {
      paymentStatus = 'paid';
    }
  } else if (method === 'card') {
    if (o.card) {
      const ch = testCharge(o.card.number);
      if (!ch.ok) throw new HttpError(402, ch.reason);
      last4 = ch.last4;
    } else if (o.cardLast4) {
      last4 = o.cardLast4;
    } else {
      throw new HttpError(400, 'card_required');
    }
    paymentStatus = 'paid';
  }

  const ord = await one<{ id: number }>(c, `insert into orders
    (number, customer_id, address_id, subscription_id, driver_id, channel, delivery_date, slot, payment_method, payment_status,
     card_last4, goods_baisa, deposit_baisa, total_baisa, empties_expected, new_bottles, slot_id, warehouse_id, ef, service_min, delivery_fee_baisa)
    values ('tmp-' || gen_random_uuid(), $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) returning id`,
  [o.customerId, o.addressId, o.subscriptionId ?? null, slot.driverId, o.channel, o.deliveryDate, slot.slotLabel, method,
    paymentStatus, last4, qt.goods_baisa, qt.deposit_baisa, qt.total_baisa, qt.empties_expected, qt.new_bottles,
    o.slot, slot.warehouseId, slot.ef, slot.serviceMin, qt.delivery_fee_baisa]);
  const number = `BZ-${o.deliveryDate.slice(2).replaceAll('-', '')}-${String(ord!.id).padStart(4, '0')}`;
  await q(c, 'update orders set number=$2 where id=$1', [ord!.id, number]);
  for (const l of qt.lines) {
    await q(c, `insert into order_items (order_id, product_id, qty, unit_baisa, line_baisa, is_free, promo_id, stock_product_id, stock_qty)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [ord!.id, l.productId, l.qty, l.unit_baisa, l.line_baisa, l.free, l.promoId, l.stockProductId, l.stockQty]);
  }
  if (method === 'wallet' && paymentStatus === 'paid') {
    await addWallet(c, o.customerId, 'payment', -qt.total_baisa, number);
  }
  await event(c, ord!.id, 'placed', note);
  await resequence(c, slot.day, slot.driverId, slot.settings);
  return { id: ord!.id, number };
}

async function orderDetail(db: Db, id: number, customerId?: number) {
  const o = await one(db, `select o.*, a.label as address_label, a.building, a.notes as address_notes, a.lat, a.lng, a.geo_text, ar.name_en as area_en,
      ar.name_ar as area_ar, ar.route_code, d.name as driver_name, d.phone as driver_phone, d.van_no,
      cu.name as customer_name, cu.phone as customer_phone
    from orders o join addresses a on a.id=o.address_id join areas ar on ar.id=a.area_id
    join customers cu on cu.id=o.customer_id left join drivers d on d.id=o.driver_id
    where o.id=$1 ${customerId ? 'and o.customer_id=$2' : ''}`, customerId ? [id, customerId] : [id]);
  if (!o) throw new HttpError(404, 'order_not_found');
  o.items = await q(db, `select oi.*, p.name_en, p.name_ar, p.kind, p.bundle_of, p.bundle_qty, pr.name_en as promo_en, pr.name_ar as promo_ar
    from order_items oi join products p on p.id=oi.product_id left join promotions pr on pr.id=oi.promo_id
    where order_id=$1 order by oi.is_free, oi.id`, [id]);
  o.events = await q(db, 'select status, note, at from order_events where order_id=$1 order by at, id', [id]);
  o.tracking = tracking(o);
  return o;
}

function tracking(o: any) {
  const out = o.events?.find((e: any) => e.status === 'out_for_delivery');
  if (o.status === 'delivered') return { progress: 1, stopsBefore: 0, eta: null };
  if (o.status !== 'out_for_delivery' || !out) return { progress: 0, stopsBefore: null, eta: null };
  const start = new Date(out.at).getTime();
  const eta = new Date(start + DELIVERY_MINUTES * 60_000);
  const progress = Math.min(0.95, Math.max(0.03, (Date.now() - start) / (DELIVERY_MINUTES * 60_000)));
  return { progress, stopsBefore: Math.max(0, Math.round(3 * (1 - progress))), eta: eta.toISOString() };
}

async function customerSummary(db: Db, customerId: number) {
  const c = await loadCustomer(db, customerId);
  const addresses = await q(db, `select a.*, ar.name_en as area_en, ar.name_ar as area_ar, ar.route_code
    from addresses a join areas ar on ar.id=a.area_id where customer_id=$1 and not a.archived order by is_default desc, a.id`, [customerId]);
  const next = await one(db, `select id, number, delivery_date, slot, status, total_baisa,
      (select coalesce(sum(qty),0)::int from order_items where order_id=o.id) as units
    from orders o where customer_id=$1 and status in ('placed','confirmed','loaded','out_for_delivery')
    order by delivery_date, id limit 1`, [customerId]);
  const subscription = await one(db, `select s.*, p.name_en, p.name_ar from subscriptions s join products p on p.id=s.product_id
    where customer_id=$1 and status <> 'cancelled' order by id desc limit 1`, [customerId]);
  return {
    id: c.id, phone: c.phone, name: c.name, lang: c.lang,
    walletBaisa: c.wallet_baisa, bottlesHeld: c.bottles_held, depositBaisa: c.deposit_baisa,
    addresses, nextDelivery: next ?? null, subscription: subscription ?? null,
  };
}

export async function buildApp(opts: { logger?: boolean } = {}) {
  const app = Fastify({ logger: opts.logger ?? false });
  await app.register(cors, { origin: true });

  app.setErrorHandler((err: any, _req, reply) => {
    if (err instanceof HttpError) return reply.status(err.status).send({ error: err.code, message: err.message });
    if (err instanceof z.ZodError) return reply.status(400).send({ error: 'validation', issues: err.issues });
    if (err.statusCode && err.statusCode < 500) return reply.status(err.statusCode).send({ error: err.code ?? 'bad_request', message: err.message });
    app.log.error(err);
    return reply.status(500).send({ error: 'server_error' });
  });

  // ---------- Public ----------
  app.get('/api/health', async () => ({ ok: true, today: omanToday() }));

  // Public Mapbox token (pk.) for map tiles and road routes in the browser; null means OpenStreetMap.
  app.get('/api/config', async () => ({ mapboxToken: process.env.MAPBOX_PUBLIC_TOKEN?.startsWith('pk.') ? process.env.MAPBOX_PUBLIC_TOKEN : null }));

  app.get('/api/catalog', async (req) => {
    const { warehouse } = req.query as { warehouse?: string };
    const wh = warehouse ?? (await one(pool, 'select id from warehouses where active order by id limit 1'))?.id;
    const avail = new Map(wh ? (await stockRows(pool, wh)).map((r) => [r.product_id, r.available]) : []);
    const products = (await q(pool, 'select * from products where active order by sort'))
      .map((p) => ({ ...p, available: Math.max(0, avail.get(p.id) ?? 0) }));
    const areas = await q(pool, 'select id, name_en, name_ar, route_code, lat, lng from areas where active order by name_en');
    const slots = (await activeSlots(pool)).map((s) => ({ id: s.id, label: slotLabelOf(s) }));
    const pr = await pricing(pool);
    return { products, areas, slots, promotions: pr.promos, delivery: { feeBaisa: pr.fee.fee_baisa, freeFromBaisa: pr.fee.free_from_baisa } };
  });

  // ---------- Customer auth (demo OTP) ----------
  app.post('/api/auth/otp', async (req) => {
    const { phone } = z.object({ phone: phoneSchema }).parse(req.body);
    return { sent: true, phone: normalizePhone(phone), demoCode: DEMO_OTP };
  });

  app.post('/api/auth/verify', async (req) => {
    const b = z.object({ phone: phoneSchema, code: z.string(), name: z.string().max(60).optional(), channel: z.enum(['app', 'web']).default('app') }).parse(req.body);
    if (b.code.trim() !== DEMO_OTP) throw new HttpError(400, 'wrong_code');
    const phone = normalizePhone(b.phone);
    return tx(async (c) => {
      let cu = await one<{ id: number }>(c, 'select id from customers where phone=$1', [phone]);
      if (!cu) {
        cu = await one(c, `insert into customers (phone, name, source) values ($1,$2,$3) returning id`, [phone, b.name ?? '', b.channel]);
        await q(c, `update customers set code = 'BRZ-C-' || lpad(id::text, 6, '0') where id=$1`, [cu!.id]);
      }
      const token = await newSession(c, 'customer', cu!.id);
      return { token, customer: await customerSummary(c, cu!.id) };
    });
  });

  app.post('/api/auth/logout', async (req) => {
    const h = req.headers.authorization ?? '';
    if (h.startsWith('Bearer ')) await q(pool, 'delete from sessions where token=$1', [h.slice(7)]);
    return { ok: true };
  });

  // ---------- Customer ----------
  app.get('/api/me', async (req) => {
    const a = await auth(req, 'customer');
    return customerSummary(pool, a.customerId!);
  });

  app.patch('/api/me', async (req) => {
    const a = await auth(req, 'customer');
    const b = z.object({ name: z.string().max(60).optional(), lang: z.enum(['en', 'ar']).optional() }).parse(req.body);
    await q(pool, 'update customers set name=coalesce($2,name), lang=coalesce($3,lang) where id=$1', [a.customerId, b.name ?? null, b.lang ?? null]);
    return customerSummary(pool, a.customerId!);
  });

  const latSchema = z.number().min(16).max(27); // Oman bounding box
  const lngSchema = z.number().min(51).max(60.5);

  async function resolveArea(areaId: string | undefined, lat?: number, lng?: number) {
    if (areaId) {
      const area = await one(pool, 'select id from areas where id=$1 and active', [areaId]);
      if (!area) throw new HttpError(400, 'area_not_found');
      return areaId;
    }
    if (lat == null || lng == null) throw new HttpError(400, 'area_required');
    const n = nearestArea(await q(pool, 'select * from areas where active'), { lat, lng });
    if (!n || !n.covered) throw new HttpError(400, 'outside_area');
    return n.area.id as string;
  }

  app.get('/api/areas/nearest', async (req) => {
    const p = z.object({ lat: z.coerce.number(), lng: z.coerce.number() }).parse(req.query);
    const n = nearestArea(await q(pool, 'select * from areas where active'), p);
    return n ? { area: n.area, km: Math.round(n.km * 10) / 10, covered: n.covered } : { area: null, km: null, covered: false };
  });

  app.post('/api/me/addresses', async (req) => {
    const a = await auth(req, 'customer');
    const b = z.object({
      label: z.string().trim().min(1).max(30).default('Home'), areaId: z.string().optional(),
      building: z.string().max(120).default(''), notes: z.string().max(200).default(''),
      lat: latSchema.optional(), lng: lngSchema.optional(), geoText: z.string().max(200).default(''),
      makeDefault: z.boolean().default(true),
    }).parse(req.body);
    const areaId = await resolveArea(b.areaId, b.lat, b.lng);
    const id = await tx(async (c) => {
      const count = await one<{ n: number }>(c, 'select count(*)::int as n from addresses where customer_id=$1 and not archived', [a.customerId]);
      if ((count?.n ?? 0) >= 10) throw new HttpError(400, 'too_many_addresses');
      const isDefault = b.makeDefault || !count?.n;
      if (isDefault) await q(c, 'update addresses set is_default=false where customer_id=$1', [a.customerId]);
      const r = await one<{ id: number }>(c, `insert into addresses (customer_id,label,area_id,building,notes,lat,lng,geo_text,is_default)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
      [a.customerId, b.label, areaId, b.building, b.notes, b.lat ?? null, b.lng ?? null, b.geoText, isDefault]);
      return r!.id;
    });
    return { addressId: id, me: await customerSummary(pool, a.customerId!) };
  });

  app.patch('/api/me/addresses/:id', async (req) => {
    const a = await auth(req, 'customer');
    const id = Number((req.params as any).id);
    const b = z.object({
      label: z.string().trim().min(1).max(30).optional(), areaId: z.string().optional(),
      building: z.string().max(120).optional(), notes: z.string().max(200).optional(),
      lat: latSchema.optional(), lng: lngSchema.optional(), geoText: z.string().max(200).optional(),
      makeDefault: z.boolean().optional(),
    }).parse(req.body);
    const cur = await one(pool, 'select * from addresses where id=$1 and customer_id=$2 and not archived', [id, a.customerId]);
    if (!cur) throw new HttpError(404, 'address_not_found');
    const moved = b.lat != null && b.lng != null;
    const areaId = b.areaId ? await resolveArea(b.areaId) : moved ? await resolveArea(undefined, b.lat, b.lng) : cur.area_id;
    await tx(async (c) => {
      if (b.makeDefault) await q(c, 'update addresses set is_default=false where customer_id=$1', [a.customerId]);
      await q(c, `update addresses set label=coalesce($3,label), area_id=$4, building=coalesce($5,building), notes=coalesce($6,notes),
          lat=coalesce($7,lat), lng=coalesce($8,lng), geo_text=coalesce($9,geo_text), is_default = is_default or coalesce($10,false)
        where id=$1 and customer_id=$2`,
      [id, a.customerId, b.label ?? null, areaId, b.building ?? null, b.notes ?? null, b.lat ?? null, b.lng ?? null, b.geoText ?? null, b.makeDefault ?? null]);
    });
    return customerSummary(pool, a.customerId!);
  });

  app.delete('/api/me/addresses/:id', async (req) => {
    const a = await auth(req, 'customer');
    const id = Number((req.params as any).id);
    await tx(async (c) => {
      const cur = await one(c, 'select * from addresses where id=$1 and customer_id=$2 and not archived for update', [id, a.customerId]);
      if (!cur) throw new HttpError(404, 'address_not_found');
      const busy = await one(c, `select 1 from orders where address_id=$1 and status in ('placed','confirmed','loaded','out_for_delivery')
        union all select 1 from subscriptions where address_id=$1 and status <> 'cancelled' limit 1`, [id]);
      if (busy) throw new HttpError(409, 'address_in_use');
      // Archived, not deleted: past orders still point at it.
      await q(c, 'update addresses set archived=true, is_default=false where id=$1', [id]);
      if (cur.is_default) {
        await q(c, `update addresses set is_default=true where id = (select id from addresses where customer_id=$1 and not archived order by id limit 1)`, [a.customerId]);
      }
    });
    return customerSummary(pool, a.customerId!);
  });

  // Bookable dates and slots for this address and cart. Full slots and slots past cut-off come back closed.
  app.post('/api/slots', async (req) => {
    const a = await auth(req, 'customer');
    const b = z.object({ addressId: z.number().int(), items: z.array(z.object({ productId: z.string(), qty: z.number().int().min(1).max(50) })).max(20).default([]) }).parse(req.body);
    const addr = await one(pool, 'select id from addresses where id=$1 and customer_id=$2 and not archived', [b.addressId, a.customerId]);
    if (!addr) throw new HttpError(400, 'address_not_found');
    // Capacity is checked on physical units (bundles opened, free promotion units included).
    let lines = b.items;
    try { lines = quote(b.items, await catalogMap(pool), 0, await pricing(pool)).physical; } catch { /* unknown items: plain lines */ }
    return availability(pool, b.addressId, lines);
  });

  app.post('/api/quote', async (req) => {
    const a = await auth(req, 'customer');
    const b = z.object({ items: itemsSchema }).parse(req.body);
    const cust = await loadCustomer(pool, a.customerId!);
    const pending = await one<{ n: number }>(pool, `select coalesce(sum(empties_expected),0)::int as n from orders
      where customer_id=$1 and status in ('placed','confirmed','loaded','out_for_delivery')`, [a.customerId]);
    try {
      return quote(b.items, await catalogMap(pool), Math.max(0, cust.bottles_held - (pending?.n ?? 0)), await pricing(pool));
    } catch {
      throw new HttpError(400, 'bad_items');
    }
  });

  app.post('/api/orders', async (req) => {
    const a = await auth(req, 'customer');
    const b = z.object({
      items: itemsSchema, addressId: z.number().int(), deliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      slot: z.string(), paymentMethod: paySchema, card: cardSchema, channel: z.enum(['app', 'web']).default('app'),
    }).parse(req.body);
    const created = await tx((c) => createOrder(c, { ...b, customerId: a.customerId! }));
    return orderDetail(pool, created.id, a.customerId!);
  });

  app.get('/api/orders', async (req) => {
    const a = await auth(req, 'customer');
    return q(pool, `select o.id, o.number, o.status, o.delivery_date, o.slot, o.total_baisa, o.payment_method, o.payment_status,
        o.created_at, (select coalesce(sum(qty),0)::int from order_items where order_id=o.id) as units,
        (select string_agg(p.name_en || ' x' || oi.qty, ', ') from order_items oi join products p on p.id=oi.product_id where oi.order_id=o.id) as summary_en,
        (select string_agg(p.name_ar || ' ×' || oi.qty, '، ') from order_items oi join products p on p.id=oi.product_id where oi.order_id=o.id) as summary_ar
      from orders o where customer_id=$1 order by o.created_at desc limit 50`, [a.customerId]);
  });

  // ---------- Help: report a problem ----------
  app.post('/api/support', async (req) => {
    const a = await auth(req, 'customer');
    const b = z.object({ orderId: z.number().int().nullable().default(null), topic: z.enum(SUPPORT_TOPICS), note: z.string().trim().max(500).default('') }).parse(req.body);
    if (b.topic === 'other' && b.note.length < 5) throw new HttpError(400, 'note_required');
    if (b.orderId && !(await one(pool, 'select 1 from orders where id=$1 and customer_id=$2', [b.orderId, a.customerId]))) throw new HttpError(404, 'order_not_found');
    return tx(async (c) => {
      const r = await one<{ id: number }>(c, 'insert into support_tickets (customer_id, order_id, topic, note) values ($1,$2,$3,$4) returning id',
        [a.customerId, b.orderId, b.topic, b.note]);
      return one(c, `update support_tickets set number = 'HLP-' || lpad(id::text, 5, '0') where id=$1 returning *`, [r!.id]);
    });
  });

  // Help chat bot: quick replies and keyword answers, filled with the customer's own data. No AI API.
  app.post('/api/help/chat', async (req) => {
    const a = await auth(req, 'customer');
    const b = z.object({ intent: z.string().max(40).optional(), text: z.string().max(300).optional(), lang: z.enum(['en', 'ar']).default('en') }).parse(req.body);
    const intent = detectIntent(b);
    const d: BotData = {};
    const slotText = (label: string) => label.replace('-', ' - ');
    if (intent === 'order_status') {
      const o = await one(pool, `select o.number, o.status, o.delivery_date, o.slot, o.eta_min, d.van_no from orders o left join drivers d on d.id=o.driver_id
        where o.customer_id=$1 order by (o.status in ('placed','confirmed','loaded','out_for_delivery')) desc, o.delivery_date, o.id desc limit 1`, [a.customerId]);
      d.order = o ? { number: o.number, status: o.status, delivery_date: o.delivery_date, slot: slotText(o.slot), van_no: o.van_no,
        eta: o.eta_min != null && ['confirmed', 'loaded', 'out_for_delivery', 'placed'].includes(o.status) ? `${String(Math.floor(o.eta_min / 60)).padStart(2, '0')}:${String(o.eta_min % 60).padStart(2, '0')}` : null } : null;
    }
    if (intent === 'next_slot') {
      const addr = await one(pool, 'select id from addresses where customer_id=$1 and not archived order by is_default desc, id limit 1', [a.customerId]);
      d.hasAddress = !!addr;
      if (addr) {
        const av = await availability(pool, addr.id, [{ productId: 'r189', qty: 2 }]);
        d.nextSlot = null;
        for (const day of av.days) {
          const s = day.slots.find((x) => x.status === 'open' || x.status === 'few');
          if (s) { d.nextSlot = { date: day.date, slot: slotText(s.label) }; break; }
        }
      }
    }
    if (intent === 'balances') {
      const c = await loadCustomer(pool, a.customerId!);
      d.balances = { walletBaisa: c.wallet_baisa, bottlesHeld: c.bottles_held, depositBaisa: c.deposit_baisa };
    }
    if (intent === 'delivery_fee' || intent === 'offers') {
      const pr = await pricing(pool);
      d.fee = { feeBaisa: pr.fee.fee_baisa, freeFromBaisa: pr.fee.free_from_baisa };
      const bundles = await q(pool, 'select name_en, name_ar, price_baisa from products where active and bundle_of is not null order by sort');
      d.offers = [...pr.promos.map((p) => ({ name_en: p.name_en ?? '', name_ar: p.name_ar ?? '' })), ...bundles];
    }
    return { intent, ...reply(intent, b.lang, d) };
  });

  app.get('/api/support', async (req) => {
    const a = await auth(req, 'customer');
    return q(pool, `select t.*, o.number as order_number from support_tickets t left join orders o on o.id=t.order_id
      where t.customer_id=$1 order by t.created_at desc limit 20`, [a.customerId]);
  });

  app.get('/api/orders/:id', async (req) => {
    const a = await auth(req, 'customer');
    return orderDetail(pool, Number((req.params as any).id), a.customerId!);
  });

  app.post('/api/orders/:id/cancel', async (req) => {
    const a = await auth(req, 'customer');
    const id = Number((req.params as any).id);
    await tx(async (c) => {
      const o = await one(c, 'select * from orders where id=$1 and customer_id=$2 for update', [id, a.customerId]);
      if (!o) throw new HttpError(404, 'order_not_found');
      await cancelOrder(c, o, 'Reason: customer_request · Cancelled by customer');
    });
    return orderDetail(pool, id, a.customerId!);
  });

  app.get('/api/wallet', async (req) => {
    const a = await auth(req, 'customer');
    const c = await loadCustomer(pool, a.customerId!);
    const ledger = await q(pool, 'select * from wallet_ledger where customer_id=$1 order by at desc, id desc limit 50', [a.customerId]);
    return { balanceBaisa: c.wallet_baisa, ledger };
  });

  app.post('/api/wallet/topup', async (req) => {
    const a = await auth(req, 'customer');
    const b = z.object({ amountBaisa: z.number().int().min(1000).max(100000), card: z.object({ number: z.string() }) }).parse(req.body);
    const ch = testCharge(b.card.number);
    if (!ch.ok) throw new HttpError(402, ch.reason);
    const balance = await tx((c) => addWallet(c, a.customerId!, 'topup', b.amountBaisa, `Card ••${ch.last4} (test)`));
    return { balanceBaisa: balance };
  });

  app.get('/api/bottles', async (req) => {
    const a = await auth(req, 'customer');
    const c = await loadCustomer(pool, a.customerId!);
    const ledger = await q(pool, `select b.*, o.number from bottle_ledger b left join orders o on o.id=b.order_id
      where b.customer_id=$1 order by b.at desc, b.id desc limit 50`, [a.customerId]);
    return { bottlesHeld: c.bottles_held, depositBaisa: c.deposit_baisa, ledger };
  });

  // ---------- Subscriptions ----------
  app.get('/api/subscriptions', async (req) => {
    const a = await auth(req, 'customer');
    return q(pool, `select s.*, p.name_en, p.name_ar, p.price_baisa from subscriptions s join products p on p.id=s.product_id
      where customer_id=$1 and status <> 'cancelled' order by id desc`, [a.customerId]);
  });

  app.post('/api/subscriptions', async (req) => {
    const a = await auth(req, 'customer');
    const b = z.object({
      productId: z.string(), qty: z.number().int().min(1).max(50), frequency: z.enum(['weekly', 'biweekly', 'monthly']),
      addressId: z.number().int(), deliveryDay: z.number().int().min(0).max(6), slot: z.string(),
      paymentMethod: paySchema, card: cardSchema, channel: z.enum(['app', 'web']).default('app'),
    }).parse(req.body);
    const result = await tx(async (c) => {
      const p = await one(c, 'select * from products where id=$1 and subscribable', [b.productId]);
      if (!p) throw new HttpError(400, 'not_subscribable');
      const addr = await one(c, `select a.id from addresses a where a.id=$1 and a.customer_id=$2 and not a.archived`, [b.addressId, a.customerId]);
      if (!addr) throw new HttpError(400, 'address_not_found');
      const tpl = await one(c, 'select * from slot_templates where id=$1 and active', [b.slot]);
      if (!tpl) throw new HttpError(400, 'slot_not_available');
      let last4: string | null = null;
      if (b.paymentMethod === 'card') {
        if (!b.card) throw new HttpError(400, 'card_required');
        const ch = testCharge(b.card.number);
        if (!ch.ok) throw new HttpError(402, ch.reason);
        last4 = ch.last4;
      }
      await q(c, `update subscriptions set status='cancelled' where customer_id=$1 and product_id=$2 and status<>'cancelled'`, [a.customerId, b.productId]);
      const first = nextOnWeekday(b.deliveryDay, omanToday());
      const s = await one<{ id: number }>(c, `insert into subscriptions (customer_id,address_id,product_id,qty,frequency,delivery_day,slot,
        payment_method,card_last4,next_date,slot_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
      [a.customerId, b.addressId, b.productId, b.qty, b.frequency, b.deliveryDay, slotLabelOf(tpl), b.paymentMethod, last4, advance(first, b.frequency), b.slot]);
      // The first delivery is booked straight away so the customer sees it under orders.
      const order = await createOrder(c, {
        customerId: a.customerId!, addressId: b.addressId, items: [{ productId: b.productId, qty: b.qty }],
        deliveryDate: first, slot: b.slot, paymentMethod: b.paymentMethod, cardLast4: last4, channel: 'subscription',
        subscriptionId: s!.id, walletFallbackToCod: true, skipHorizon: true,
      });
      return { subscriptionId: s!.id, firstOrder: order };
    });
    return { ...result, me: await customerSummary(pool, a.customerId!) };
  });

  app.patch('/api/subscriptions/:id', async (req) => {
    const a = await auth(req, 'customer');
    const id = Number((req.params as any).id);
    const b = z.object({
      status: z.enum(['active', 'paused', 'cancelled']).optional(), qty: z.number().int().min(1).max(50).optional(),
      frequency: z.enum(['weekly', 'biweekly', 'monthly']).optional(),
    }).parse(req.body);
    const s = await one(pool, `update subscriptions set status=coalesce($3,status), qty=coalesce($4,qty), frequency=coalesce($5,frequency)
      where id=$1 and customer_id=$2 returning *`, [id, a.customerId, b.status ?? null, b.qty ?? null, b.frequency ?? null]);
    if (!s) throw new HttpError(404, 'subscription_not_found');
    return s;
  });

  // ---------- Back office ----------
  app.post('/api/admin/login', async (req) => {
    const { password } = z.object({ password: z.string() }).parse(req.body);
    if (password !== ADMIN_PASSWORD) throw new HttpError(401, 'wrong_password');
    return { token: await newSession(pool, 'admin', null) };
  });

  app.get('/api/admin/support', async (req) => {
    await auth(req, 'admin');
    const { status } = req.query as { status?: string };
    return q(pool, `select t.*, o.number as order_number, cu.name as customer_name, cu.phone as customer_phone, cu.code as customer_code
      from support_tickets t join customers cu on cu.id=t.customer_id left join orders o on o.id=t.order_id
      where ($1::text is null or t.status=$1) order by (t.status='resolved'), t.created_at desc limit 200`, [status ?? null]);
  });

  app.patch('/api/admin/support/:id', async (req) => {
    await auth(req, 'admin');
    const b = z.object({ status: z.enum(['open', 'in_progress', 'resolved']), resolutionNote: z.string().trim().max(500).default('') }).parse(req.body);
    if (b.status === 'resolved' && b.resolutionNote.length < 3) throw new HttpError(400, 'note_required');
    const r = await one(pool, `update support_tickets set status=$2, resolution_note=$3,
      resolved_at = case when $2='resolved' then now() else null end where id=$1 returning *`, [Number((req.params as any).id), b.status, b.resolutionNote]);
    if (!r) throw new HttpError(404, 'ticket_not_found');
    return r;
  });

  app.get('/api/admin/summary', async (req) => {
    await auth(req, 'admin');
    const today = omanToday();
    const byStatus = await q(pool, `select status, count(*)::int as n from orders group by status`);
    const due = await one(pool, `select count(*)::int as orders, coalesce(sum(total_baisa),0)::int as value,
      coalesce(sum(empties_expected),0)::int as empties from orders where delivery_date=$1 and status not in ('cancelled','failed')`, [today]);
    const customers = await one(pool, `select count(*)::int as n, coalesce(sum(bottles_held),0)::int as bottles,
      coalesce(sum(deposit_baisa),0)::int as deposit, coalesce(sum(wallet_baisa),0)::int as wallet from customers`);
    const subs = await one(pool, `select count(*)::int as n from subscriptions where status='active'`);
    const help = await one(pool, `select count(*)::int as n from support_tickets where status <> 'resolved'`);
    return { today, byStatus, due, customers, activeSubscriptions: subs?.n ?? 0, openTickets: help?.n ?? 0 };
  });

  app.get('/api/admin/orders', async (req) => {
    await auth(req, 'admin');
    const { status, date, route } = req.query as { status?: string; date?: string; route?: string };
    const where: string[] = [];
    const params: unknown[] = [];
    if (status === 'open') where.push(`o.status in ('placed','confirmed','loaded','out_for_delivery')`);
    else if (status) { params.push(status); where.push(`o.status = $${params.length}`); }
    if (date) { params.push(date); where.push(`o.delivery_date = $${params.length}`); }
    if (route) { params.push(route); where.push(`ar.route_code = $${params.length}`); }
    return q(pool, `select o.id, o.number, o.status, o.channel, o.delivery_date, o.slot, o.payment_method, o.payment_status,
        o.total_baisa, o.deposit_baisa, o.empties_expected, o.empties_collected, o.created_at, o.slot_id, o.stop_seq, o.eta_min, o.ef,
        cu.name as customer_name, cu.phone as customer_phone, ar.name_en as area_en, ar.route_code, d.name as driver_name, d.van_no,
        (select string_agg(p.name_en || ' x' || oi.qty, ', ') from order_items oi join products p on p.id=oi.product_id where oi.order_id=o.id) as summary
      from orders o join customers cu on cu.id=o.customer_id join addresses a on a.id=o.address_id join areas ar on ar.id=a.area_id
      left join drivers d on d.id=o.driver_id
      ${where.length ? 'where ' + where.join(' and ') : ''}
      order by o.delivery_date, ar.route_code, o.id limit 300`, params);
  });

  app.get('/api/admin/orders/:id', async (req) => {
    await auth(req, 'admin');
    return orderDetail(pool, Number((req.params as any).id));
  });

  app.get('/api/admin/drivers', async (req) => {
    await auth(req, 'admin');
    return q(pool, 'select * from drivers order by route_code');
  });

  app.get('/api/admin/customers', async (req) => {
    await auth(req, 'admin');
    return q(pool, `select c.id, c.code, c.name, c.phone, c.ctype, c.status, c.pay_terms, c.credit_limit_baisa, c.notes, c.source,
      c.ns_customer_id, c.wallet_baisa, c.bottles_held, c.deposit_baisa, c.created_at,
      (select count(*)::int from addresses where customer_id=c.id and not archived) as addresses,
      (select count(*)::int from orders where customer_id=c.id) as orders,
      (select count(*)::int from subscriptions where customer_id=c.id and status='active') as subscriptions
      from customers c order by c.created_at desc limit 300`);
  });

  app.post('/api/admin/orders/:id/status', async (req) => {
    await auth(req, 'admin');
    const id = Number((req.params as any).id);
    const b = z.object({
      status: z.enum(['confirmed', 'loaded', 'out_for_delivery', 'delivered', 'cancelled', 'failed']),
      driverId: z.number().int().optional(), emptiesCollected: z.number().int().min(0).max(200).optional(),
      note: z.string().max(200).optional(),
      reason: z.enum(REASON_CODES).optional(),
    }).parse(req.body);
    await tx(async (c) => {
      const o = await one(c, 'select * from orders where id=$1 for update', [id]);
      if (!o) throw new HttpError(404, 'order_not_found');
      if (b.driverId) await q(c, 'update orders set driver_id=$2 where id=$1', [id, b.driverId]);
      if (!canMove(o.status as Status, b.status)) throw new HttpError(409, 'bad_transition', `${o.status} → ${b.status}`);
      // Failed and cancelled deliveries always carry a reason code.
      if ((b.status === 'cancelled' || b.status === 'failed') && !b.reason) throw new HttpError(400, 'reason_required');
      const reasonNote = b.reason ? `Reason: ${b.reason}${b.note ? ` · ${b.note}` : ''}` : b.note;
      if (b.status === 'cancelled') return cancelOrder(c, o, reasonNote ?? 'Cancelled by back office');
      if (b.status === 'delivered') return deliverOrder(c, o, b.emptiesCollected, b.note);
      if (b.status === 'failed' && o.payment_status === 'paid') await refund(c, o);
      if (b.status === 'loaded') await dispatchStock(c, o);
      if (b.status === 'failed') await returnStock(c, o);
      await q(c, 'update orders set status=$2 where id=$1', [id, b.status]);
      await event(c, id, b.status, reasonNote ?? '');
    });
    return orderDetail(pool, id);
  });

  app.post('/api/admin/subscriptions/run', async (req) => {
    await auth(req, 'admin');
    const { date } = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).parse(req.body ?? {});
    const upTo = date ?? omanToday();
    const subs = await q(pool, `select * from subscriptions where status='active' and next_date <= $1`, [upTo]);
    const created: string[] = [];
    const skipped: string[] = [];
    const fallbackSlot = (await activeSlots(pool))[0]?.id ?? 's1';
    for (const s of subs) {
      await tx(async (c) => {
        const o = await createOrder(c, {
          customerId: s.customer_id, addressId: s.address_id, items: [{ productId: s.product_id, qty: s.qty }],
          deliveryDate: s.next_date, slot: s.slot_id ?? fallbackSlot, paymentMethod: s.payment_method, cardLast4: s.card_last4,
          channel: 'subscription', subscriptionId: s.id, force: true, walletFallbackToCod: true,
        });
        await q(c, 'update subscriptions set next_date=$2 where id=$1', [s.id, advance(s.next_date, s.frequency)]);
        created.push(o.number);
      }).catch((e) => {
        // A subscription whose product is out of stock is skipped this round, not silently dropped.
        if (e instanceof HttpError) skipped.push(`#${s.id} ${e.code}`); else throw e;
      });
    }
    return { created, skipped };
  });

  // ---------- Back office: customer master ----------
  const custSchema = z.object({
    name: z.string().trim().max(60).optional(), ctype: z.enum(['home', 'office', 'b2b']).optional(),
    status: z.enum(['active', 'on_hold', 'closed']).optional(), payTerms: z.enum(['prepaid', 'cod', 'credit']).optional(),
    creditLimitBaisa: z.number().int().min(0).max(100_000_000).optional(), notes: z.string().max(300).optional(),
  });

  app.get('/api/admin/customers/:id', async (req) => {
    await auth(req, 'admin');
    const id = Number((req.params as any).id);
    const c = await one(pool, 'select * from customers where id=$1', [id]);
    if (!c) throw new HttpError(404, 'customer_not_found');
    c.addresses = await q(pool, `select a.*, ar.name_en as area_en from addresses a join areas ar on ar.id=a.area_id
      where customer_id=$1 and not archived order by is_default desc, a.id`, [id]);
    c.recentOrders = await q(pool, `select id, number, status, delivery_date, slot, total_baisa from orders where customer_id=$1 order by id desc limit 10`, [id]);
    return c;
  });

  app.post('/api/admin/customers', async (req) => {
    await auth(req, 'admin');
    const b = custSchema.extend({ phone: phoneSchema }).parse(req.body);
    const phone = normalizePhone(b.phone);
    return tx(async (c) => {
      if (await one(c, 'select 1 from customers where phone=$1', [phone])) throw new HttpError(409, 'phone_exists');
      const r = await one(c, `insert into customers (phone, name, ctype, status, pay_terms, credit_limit_baisa, notes, source)
        values ($1,$2,$3,$4,$5,$6,$7,'backoffice') returning id`,
      [phone, b.name ?? '', b.ctype ?? 'home', b.status ?? 'active', b.payTerms ?? 'prepaid', b.creditLimitBaisa ?? 0, b.notes ?? '']);
      await q(c, `update customers set code = 'BRZ-C-' || lpad(id::text, 6, '0') where id=$1`, [r.id]);
      return one(c, 'select * from customers where id=$1', [r.id]);
    });
  });

  app.patch('/api/admin/customers/:id', async (req) => {
    await auth(req, 'admin');
    const id = Number((req.params as any).id);
    const b = custSchema.parse(req.body);
    const r = await one(pool, `update customers set name=coalesce($2,name), ctype=coalesce($3,ctype), status=coalesce($4,status),
      pay_terms=coalesce($5,pay_terms), credit_limit_baisa=coalesce($6,credit_limit_baisa), notes=coalesce($7,notes) where id=$1 returning *`,
    [id, b.name ?? null, b.ctype ?? null, b.status ?? null, b.payTerms ?? null, b.creditLimitBaisa ?? null, b.notes ?? null]);
    if (!r) throw new HttpError(404, 'customer_not_found');
    return r;
  });

  // ---------- Back office: warehouses and stock ----------
  app.get('/api/admin/warehouses', async (req) => {
    await auth(req, 'admin');
    return q(pool, 'select * from warehouses order by id');
  });

  app.patch('/api/admin/warehouses/:id', async (req) => {
    await auth(req, 'admin');
    const b = z.object({ nameEn: z.string().trim().min(2).max(60).optional(), nameAr: z.string().trim().min(2).max(60).optional(), lat: latSchema.optional(), lng: lngSchema.optional() }).parse(req.body);
    const r = await one(pool, `update warehouses set name_en=coalesce($2,name_en), name_ar=coalesce($3,name_ar), lat=coalesce($4,lat), lng=coalesce($5,lng)
      where id=$1 returning *`, [(req.params as any).id, b.nameEn ?? null, b.nameAr ?? null, b.lat ?? null, b.lng ?? null]);
    if (!r) throw new HttpError(404, 'warehouse_not_found');
    return r;
  });

  app.get('/api/admin/stock', async (req) => {
    await auth(req, 'admin');
    const { warehouse } = req.query as { warehouse?: string };
    const s = await getSettings(pool);
    const wh = warehouse ?? (await one(pool, 'select id from warehouses order by id limit 1'))?.id;
    const rows = await stockRows(pool, wh);
    const prods = new Map((await q(pool, 'select id, sku, name_en, name_ar, upp from products')).map((p) => [p.id, p]));
    const ledger = await q(pool, `select l.*, p.sku from stock_ledger l join products p on p.id=l.product_id
      where warehouse_id=$1 order by l.at desc, l.id desc limit 30`, [wh]);
    return {
      warehouse: wh, baseUpp: s.baseUpp, ledger,
      rows: rows.filter((r) => !r.bundle_of).map((r) => { const p = prods.get(r.product_id); return { ...r, ...p, ef: Math.round((s.baseUpp / p.upp) * 1000) / 1000 }; }),
    };
  });

  app.post('/api/admin/stock/adjust', async (req) => {
    await auth(req, 'admin');
    const b = z.object({
      warehouseId: z.string(), productId: z.string(), qty: z.number().int().min(-100000).max(100000).refine((n) => n !== 0),
      reason: z.enum(STOCK_REASONS), note: z.string().max(120).default(''),
    }).parse(req.body);
    const kind = b.reason === 'production_receipt' ? 'receipt' : b.reason === 'damage' || b.reason === 'expiry' ? 'damage' : 'adjustment';
    if (kind === 'receipt' && b.qty < 0) throw new HttpError(400, 'bad_quantity');
    if (kind === 'damage' && b.qty > 0) throw new HttpError(400, 'bad_quantity');
    const onHand = await tx((c) => moveStock(c, b.warehouseId, b.productId, b.qty, kind, `Reason: ${b.reason}${b.note ? ` · ${b.note}` : ''}`));
    return { onHand };
  });

  app.patch('/api/admin/products/:id', async (req) => {
    await auth(req, 'admin');
    const b = z.object({ upp: z.number().int().min(1).max(10000) }).parse(req.body);
    const r = await one(pool, 'update products set upp=$2 where id=$1 returning id, upp', [(req.params as any).id, b.upp]);
    if (!r) throw new HttpError(404, 'product_not_found');
    return r;
  });

  // ---------- Back office: bundles and promotions ----------
  const bundleSchema = z.object({
    nameEn: z.string().trim().min(2).max(60), nameAr: z.string().trim().min(2).max(60),
    bundleOf: z.string(), bundleQty: z.number().int().min(2).max(100), priceBaisa: z.number().int().min(0).max(1000000), active: z.boolean().default(true),
  });

  app.get('/api/admin/offers', async (req) => {
    await auth(req, 'admin');
    const bundles = await q(pool, 'select * from products where bundle_of is not null order by sort');
    const promotions = await q(pool, 'select * from promotions order by id');
    const products = await q(pool, 'select id, sku, name_en, name_ar, price_baisa, bundle_of, active from products order by sort');
    return { bundles, promotions, products };
  });

  app.post('/api/admin/bundles', async (req) => {
    await auth(req, 'admin');
    const b = bundleSchema.parse(req.body);
    const base = await one(pool, 'select * from products where id=$1 and bundle_of is null', [b.bundleOf]);
    if (!base) throw new HttpError(400, 'product_not_found');
    const id = `${base.id}x${b.bundleQty}`;
    if (await one(pool, 'select 1 from products where id=$1', [id])) throw new HttpError(409, 'bundle_exists');
    const sort = (await one(pool, 'select coalesce(max(sort),0)+1 as n from products'))!.n;
    return one(pool, `insert into products (id,sku,name_en,name_ar,desc_en,desc_ar,category,kind,pack_qty,price_baisa,deposit_baisa,subscribable,sort,upp,bundle_of,bundle_qty,active)
      values ($1,$2,$3,$4,$5,$6,'bundle',$7,1,$8,0,false,$9,$10,$11,$12,$13) returning *`,
    [id, `${base.sku}-${b.bundleQty}`, b.nameEn, b.nameAr, `${b.bundleQty} x ${base.name_en}.`, `${b.bundleQty} × ${base.name_ar}.`, base.kind, b.priceBaisa, sort, base.upp, base.id, b.bundleQty, b.active]);
  });

  app.patch('/api/admin/bundles/:id', async (req) => {
    await auth(req, 'admin');
    const b = bundleSchema.omit({ bundleOf: true }).partial().parse(req.body);
    const cur = await one(pool, 'select p.*, base.name_en as base_en, base.name_ar as base_ar from products p join products base on base.id=p.bundle_of where p.id=$1', [(req.params as any).id]);
    if (!cur) throw new HttpError(404, 'product_not_found');
    const qty = b.bundleQty ?? cur.bundle_qty;
    return one(pool, `update products set name_en=$2, name_ar=$3, bundle_qty=$4, price_baisa=$5, active=$6, desc_en=$7, desc_ar=$8 where id=$1 returning *`,
      [cur.id, b.nameEn ?? cur.name_en, b.nameAr ?? cur.name_ar, qty, b.priceBaisa ?? cur.price_baisa, b.active ?? cur.active,
        `${qty} x ${cur.base_en}.`, `${qty} × ${cur.base_ar}.`]);
  });

  const promoSchema = z.object({
    nameEn: z.string().trim().min(2).max(60), nameAr: z.string().trim().min(2).max(60), productId: z.string(),
    buyQty: z.number().int().min(1).max(100), freeQty: z.number().int().min(1).max(100), freeProductId: z.string().nullable().default(null),
    active: z.boolean().default(true),
    startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null), endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  });
  const promoArgs = (b: z.infer<typeof promoSchema>) => [b.nameEn, b.nameAr, b.productId, b.buyQty, b.freeQty, b.freeProductId, b.active, b.startsOn, b.endsOn];

  app.post('/api/admin/promotions', async (req) => {
    await auth(req, 'admin');
    const b = promoSchema.parse(req.body);
    return one(pool, `insert into promotions (name_en,name_ar,product_id,buy_qty,free_qty,free_product_id,active,starts_on,ends_on)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *`, promoArgs(b));
  });

  app.put('/api/admin/promotions/:id', async (req) => {
    await auth(req, 'admin');
    const b = promoSchema.parse(req.body);
    const r = await one(pool, `update promotions set name_en=$2,name_ar=$3,product_id=$4,buy_qty=$5,free_qty=$6,free_product_id=$7,active=$8,starts_on=$9,ends_on=$10
      where id=$1 returning *`, [Number((req.params as any).id), ...promoArgs(b)]);
    if (!r) throw new HttpError(404, 'promotion_not_found');
    return r;
  });

  // ---------- Back office: slots, settings, roster ----------
  app.get('/api/admin/slots', async (req) => {
    await auth(req, 'admin');
    return (await q(pool, 'select * from slot_templates order by start_min, sort')).map((s) => ({ ...s, label: slotLabelOf(s) }));
  });

  app.put('/api/admin/slots', async (req) => {
    await auth(req, 'admin');
    const b = z.array(z.object({ id: z.string().regex(/^s\d{1,2}$/), startMin: z.number().int().min(0).max(1439), endMin: z.number().int().min(1).max(1440), active: z.boolean() }))
      .min(1).max(6).parse(req.body);
    const live = b.filter((x) => x.active).sort((x, y) => x.startMin - y.startMin);
    if (!live.length) throw new HttpError(400, 'need_one_slot');
    for (const x of b) if (x.endMin - x.startMin < 60) throw new HttpError(400, 'slot_too_short');
    for (let i = 1; i < live.length; i++) if (live[i].startMin < live[i - 1].endMin) throw new HttpError(400, 'slots_overlap');
    await tx(async (c) => {
      let n = 0;
      for (const x of b) {
        await q(c, `insert into slot_templates (id,start_min,end_min,active,sort) values ($1,$2,$3,$4,$5)
          on conflict (id) do update set start_min=$2, end_min=$3, active=$4, sort=$5`, [x.id, x.startMin, x.endMin, x.active, n++]);
      }
    });
    return (await q(pool, 'select * from slot_templates order by start_min, sort')).map((s) => ({ ...s, label: slotLabelOf(s) }));
  });

  app.get('/api/admin/settings', async (req) => {
    await auth(req, 'admin');
    return getSettings(pool);
  });

  app.put('/api/admin/settings', async (req) => {
    await auth(req, 'admin');
    const b = z.object({
      baseUpp: z.number().int().min(1).max(10000), serviceMin: z.number().int().min(5).max(60), serviceMax: z.number().int().min(5).max(90),
      truckFactor: z.number().min(1).max(2), roadFactor: z.number().min(1).max(2), maxShiftMin: z.number().int().min(240).max(900), urbanKmh: z.number().min(10).max(80), highwayKmh: z.number().min(30).max(120), urbanKm: z.number().min(0).max(50),
      horizonDays: z.number().int().min(1).max(21), cutoffMin: z.number().int().min(0).max(1440), fewLeft: z.number().int().min(0).max(20),
      deliveryFeeBaisa: z.number().int().min(0).max(20000), freeDeliveryFromBaisa: z.number().int().min(0).max(1000000),
    }).partial().parse(req.body);
    await tx(async (c) => {
      for (const [k, v] of Object.entries(b)) await q(c, `insert into settings (key,value) values ($1,$2) on conflict (key) do update set value=$2`, [k, JSON.stringify(v)]);
    });
    const s = await getSettings(pool);
    if (s.serviceMax < s.serviceMin) throw new HttpError(400, 'service_range');
    return s;
  });

  app.patch('/api/admin/drivers/:id', async (req) => {
    await auth(req, 'admin');
    const b = z.object({
      pallets: z.number().int().min(1).max(30).optional(), active: z.boolean().optional(), warehouseId: z.string().optional(),
      territoryId: z.string().nullable().optional(), // null = auto: the van takes the territory of its first stop each day
    }).parse(req.body);
    if (b.territoryId && !(await one(pool, 'select 1 from territories where id=$1', [b.territoryId]))) throw new HttpError(400, 'territory_not_found');
    const r = await one(pool, `update drivers set pallets=coalesce($2,pallets), active=coalesce($3,active), warehouse_id=coalesce($4,warehouse_id),
      territory_id = case when $5::boolean then $6::text else territory_id end
      where id=$1 returning *`, [Number((req.params as any).id), b.pallets ?? null, b.active ?? null, b.warehouseId ?? null,
      b.territoryId !== undefined, b.territoryId ?? null]);
    if (!r) throw new HttpError(404, 'driver_not_found');
    return r;
  });

  // Territories: which areas each one covers. A van serves one territory per day.
  app.get('/api/admin/territories', async (req) => {
    await auth(req, 'admin');
    const territories = await q(pool, 'select * from territories order by sort, id');
    const areas = await q(pool, 'select id, name_en, name_ar, territory_id from areas where active order by lng');
    return { territories, areas };
  });

  app.patch('/api/admin/areas/:id', async (req) => {
    await auth(req, 'admin');
    const b = z.object({ territoryId: z.string() }).parse(req.body);
    if (!(await one(pool, 'select 1 from territories where id=$1', [b.territoryId]))) throw new HttpError(400, 'territory_not_found');
    const r = await one(pool, 'update areas set territory_id=$2 where id=$1 returning id, territory_id', [(req.params as any).id, b.territoryId]);
    if (!r) throw new HttpError(404, 'area_not_found');
    return r;
  });

  app.get('/api/admin/roster', async (req) => {
    await auth(req, 'admin');
    const { from } = req.query as { from?: string };
    const s = await getSettings(pool);
    const start = from ?? omanToday();
    const days = Array.from({ length: s.horizonDays }, (_, i) => addDays(start, i));
    const drivers = await q(pool, 'select * from drivers order by id');
    const off = await q(pool, 'select day, driver_id, slot_id from driver_off where day between $1 and $2', [days[0], days[days.length - 1]]);
    const load = await q(pool, `select delivery_date as day, driver_id, slot_id, count(*)::int as stops from orders
      where delivery_date between $1 and $2 and status = any($3) and driver_id is not null group by 1,2,3`, [days[0], days[days.length - 1], OPEN_STATUSES]);
    const slots = (await activeSlots(pool)).map((x) => ({ id: x.id, label: slotLabelOf(x) }));
    return { days, drivers, off, load, slots, baseUpp: s.baseUpp };
  });

  app.post('/api/admin/roster', async (req) => {
    await auth(req, 'admin');
    const b = z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), driverId: z.number().int(), slotId: z.string(), off: z.boolean() }).parse(req.body);
    await tx(async (c) => {
      if (b.off) {
        await q(c, 'insert into driver_off (day, driver_id, slot_id) values ($1,$2,$3) on conflict do nothing', [b.day, b.driverId, b.slotId]);
        // Stops already on this van go back to the pool; the next re-plan spreads them over the vans on duty.
        await q(c, `update orders set driver_id=null, stop_seq=null, eta_min=null where delivery_date=$1 and driver_id=$2 and slot_id=$3
          and status in ('placed','confirmed')`, [b.day, b.driverId, b.slotId]);
      } else {
        await q(c, 'delete from driver_off where day=$1 and driver_id=$2 and slot_id=$3', [b.day, b.driverId, b.slotId]);
      }
    });
    return { ok: true };
  });

  // ---------- Back office: planning ----------
  const bucketSchema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), warehouseId: z.string() });

  app.get('/api/admin/plan', async (req) => {
    await auth(req, 'admin');
    return planView(pool, bucketSchema.parse(req.query));
  });

  app.post('/api/admin/plan/replan', async (req) => {
    await auth(req, 'admin');
    const b = bucketSchema.parse(req.body);
    const r = await tx((c) => replanDay(c, b));
    return { ...(await planView(pool, b)), overflow: r.overflow };
  });

  app.post('/api/admin/plan/move', async (req) => {
    await auth(req, 'admin');
    const b = z.object({ orderId: z.number().int(), driverId: z.number().int() }).parse(req.body);
    await tx((c) => moveOrder(c, b.orderId, b.driverId));
    const o = await one(pool, 'select delivery_date, warehouse_id from orders where id=$1', [b.orderId]);
    return planView(pool, { date: o.delivery_date, warehouseId: o.warehouse_id });
  });

  app.post('/api/admin/plan/freeze', async (req) => {
    await auth(req, 'admin');
    const b = bucketSchema.extend({ frozen: z.boolean() }).parse(req.body);
    await tx((c) => setFrozen(c, b, b.frozen));
    return planView(pool, b);
  });

  // Demo only: books sample orders from made-up customers around Muscat, through the same capacity
  // check as real bookings, so the planning board has something to show. Stops when the slot is full.
  app.post('/api/admin/demo/orders', async (req) => {
    await auth(req, 'admin');
    const b = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), slotId: z.string(), count: z.number().int().min(1).max(40).default(12) }).parse(req.body);
    const areas = (await q(pool, `select * from areas where active order by id`));
    const items = [[{ productId: 'r189', qty: 2 }], [{ productId: 'd189', qty: 3 }], [{ productId: 'r189', qty: 4 }, { productId: 'p15', qty: 1 }], [{ productId: 'p05', qty: 2 }], [{ productId: 'r189', qty: 1 }]];
    const made: string[] = [];
    let stop = '';
    const n0 = (await one(pool, `select count(*)::int as n from customers where phone like '+9689990%'`))!.n;
    for (let i = 0; i < b.count && !stop; i++) {
      const k = n0 + i;
      const ar = areas[k % areas.length];
      // Deterministic spread of pins around the area centre (about ±1.5 km).
      const lat = ar.lat + (((k * 37) % 29) - 14) * 0.001;
      const lng = ar.lng + (((k * 53) % 31) - 15) * 0.001;
      try {
        await tx(async (c) => {
          const cu = await one(c, `insert into customers (phone, name, source, ctype) values ($1,$2,'backoffice',$3) returning id`,
            [`+9689990${String(k).padStart(4, '0')}`, `Demo customer ${k + 1}`, k % 4 === 0 ? 'office' : 'home']);
          await q(c, `update customers set code = 'BRZ-C-' || lpad(id::text, 6, '0') where id=$1`, [cu.id]);
          const ad = await one(c, `insert into addresses (customer_id,label,area_id,building,lat,lng,geo_text) values ($1,'Home',$2,$3,$4,$5,$6) returning id`,
            [cu.id, ar.id, `Demo building ${k + 1}`, lat, lng, `${ar.name_en} (demo pin)`]);
          const o = await createOrder(c, { customerId: cu.id, addressId: ad.id, items: items[k % items.length], deliveryDate: b.date, slot: b.slotId, paymentMethod: 'cod', channel: 'backoffice' });
          made.push(o.number);
        });
      } catch (e) {
        if (e instanceof HttpError) stop = e.code; else throw e;
      }
    }
    return { created: made, stoppedBy: stop || null };
  });

  // ---------- Website + back office (built SPA) ----------
  const webDist = process.env.WEB_DIST ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'web', 'dist');
  if (existsSync(webDist)) {
    await app.register(fastifyStatic, { root: webDist });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) return reply.status(404).send({ error: 'not_found' });
      return reply.sendFile('index.html');
    });
  }

  return app;
}

async function refund(c: pg.PoolClient, o: any) {
  if (o.payment_status !== 'paid') return;
  if (o.payment_method === 'wallet') await addWallet(c, o.customer_id, 'refund', o.total_baisa, o.number);
  await q(c, `update orders set payment_status='refunded' where id=$1`, [o.id]);
}

async function cancelOrder(c: pg.PoolClient, o: any, note: string) {
  if (!canMove(o.status, 'cancelled')) throw new HttpError(409, 'cannot_cancel');
  await refund(c, o);
  await q(c, `update orders set status='cancelled', stop_seq=null, eta_min=null where id=$1`, [o.id]);
  if (o.slot_id && o.warehouse_id) {
    await resequence(c, { date: o.delivery_date, warehouseId: o.warehouse_id }, o.driver_id, await getSettings(c));
  }
  await event(c, o.id, 'cancelled', note + (o.payment_status === 'paid' ? ` · ${fmtOmr(o.total_baisa)} refunded` : ''));
}

async function deliverOrder(c: pg.PoolClient, o: any, emptiesCollected: number | undefined, note?: string) {
  const cust = await loadCustomer(c, o.customer_id, true);
  const ret = await one<{ qty: number; deposit: number }>(c, `select coalesce(sum(coalesce(oi.stock_qty, oi.qty)),0)::int as qty,
      coalesce(max(p.deposit_baisa),0)::int as deposit
    from order_items oi join products p on p.id=coalesce(oi.stock_product_id, oi.product_id) where oi.order_id=$1 and p.kind='returnable'`, [o.id]);
  const returnable = ret?.qty ?? 0;
  const depositUnit = ret?.deposit ?? 0;
  const collected = Math.min(emptiesCollected ?? o.empties_expected, cust.bottles_held);
  const s = settleBottles({
    bottlesHeld: cust.bottles_held, depositHeld: cust.deposit_baisa, returnable, collected,
    depositPaidOnOrder: o.deposit_baisa, depositUnit,
  });
  const notes: string[] = [];
  if (note) notes.push(note);
  if (returnable > 0) {
    await q(c, 'update customers set bottles_held=$2, deposit_baisa=$3 where id=$1', [o.customer_id, s.bottlesAfter, s.depositAfter]);
    await q(c, `insert into bottle_ledger (customer_id, order_id, bottles_delta, deposit_delta, bottles_after, deposit_after, note)
      values ($1,$2,$3,$4,$5,$6,$7)`,
    [o.customer_id, o.id, s.bottlesAfter - cust.bottles_held, s.depositAfter - cust.deposit_baisa, s.bottlesAfter, s.depositAfter,
      `${returnable} full delivered, ${collected} empties collected`]);
    notes.push(`${collected} empties collected`);
  }
  let total = o.total_baisa;
  let deposit = o.deposit_baisa;
  if (s.extraDeposit > 0) {
    total += s.extraDeposit;
    deposit += s.extraDeposit;
    notes.push(`Short on empties: extra deposit ${fmtOmr(s.extraDeposit)} collected in cash`);
  }
  await q(c, `update orders set status='delivered', empties_collected=$2, total_baisa=$3, deposit_baisa=$4,
    payment_status = case when payment_method='cod' then 'paid' else payment_status end where id=$1`,
  [o.id, collected, total, deposit]);
  await event(c, o.id, 'delivered', notes.join(' · '));
}

