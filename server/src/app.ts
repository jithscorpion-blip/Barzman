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
  advance, canMove, fmtOmr, nearestArea, nextDeliveryDates, nextOnWeekday, omanToday, quote, settleBottles, testCharge,
  type QuoteProduct, type Status,
} from './logic.ts';

const DEMO_OTP = '1234';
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
  const rows = await q<QuoteProduct & { active: boolean }>(db, 'select id, price_baisa, deposit_baisa, kind, active from products');
  return new Map(rows.filter((r) => r.active).map((r) => [r.id, r]));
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
  slot: string;
  paymentMethod: 'wallet' | 'card' | 'cod';
  card?: { number: string };
  cardLast4?: string | null; // card already on file (subscriptions)
  channel: 'app' | 'web' | 'backoffice' | 'subscription';
  subscriptionId?: number;
  skipSlotCheck?: boolean;
  walletFallbackToCod?: boolean;
};

async function createOrder(c: pg.PoolClient, o: CreateOrder) {
  const cust = await loadCustomer(c, o.customerId, true);
  const addr = await one(c, `select a.*, ar.delivery_days, ar.slots, ar.route_code from addresses a
    join areas ar on ar.id = a.area_id where a.id=$1 and a.customer_id=$2 and not a.archived`, [o.addressId, o.customerId]);
  if (!addr) throw new HttpError(400, 'address_not_found');
  if (!o.skipSlotCheck) {
    const dates = nextDeliveryDates(addr.delivery_days, omanToday(), 8);
    if (!dates.includes(o.deliveryDate)) throw new HttpError(400, 'date_not_on_route');
    if (!addr.slots.includes(o.slot)) throw new HttpError(400, 'slot_not_available');
  }
  const cat = await catalogMap(c);
  // Bottles already promised to undelivered orders cannot be swapped twice.
  const pending = await one<{ n: number }>(c, `select coalesce(sum(empties_expected),0)::int as n from orders
    where customer_id=$1 and status in ('placed','confirmed','loaded','out_for_delivery')`, [o.customerId]);
  let qt;
  try {
    qt = quote(o.items, cat, Math.max(0, cust.bottles_held - (pending?.n ?? 0)));
  } catch {
    throw new HttpError(400, 'bad_items');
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

  const driver = await one<{ id: number }>(c, 'select id from drivers where route_code=$1 order by id limit 1', [addr.route_code]);
  const ord = await one<{ id: number }>(c, `insert into orders
    (number, customer_id, address_id, subscription_id, driver_id, channel, delivery_date, slot, payment_method, payment_status,
     card_last4, goods_baisa, deposit_baisa, total_baisa, empties_expected, new_bottles)
    values ('tmp-' || gen_random_uuid(), $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id`,
  [o.customerId, o.addressId, o.subscriptionId ?? null, driver?.id ?? null, o.channel, o.deliveryDate, o.slot, method,
    paymentStatus, last4, qt.goods_baisa, qt.deposit_baisa, qt.total_baisa, qt.empties_expected, qt.new_bottles]);
  const number = `BZ-${o.deliveryDate.slice(2).replaceAll('-', '')}-${String(ord!.id).padStart(4, '0')}`;
  await q(c, 'update orders set number=$2 where id=$1', [ord!.id, number]);
  for (const l of qt.lines) {
    await q(c, 'insert into order_items (order_id, product_id, qty, unit_baisa, line_baisa) values ($1,$2,$3,$4,$5)',
      [ord!.id, l.productId, l.qty, l.unit_baisa, l.line_baisa]);
  }
  if (method === 'wallet' && paymentStatus === 'paid') {
    await addWallet(c, o.customerId, 'payment', -qt.total_baisa, number);
  }
  await event(c, ord!.id, 'placed', note);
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
  o.items = await q(db, `select oi.*, p.name_en, p.name_ar, p.kind from order_items oi join products p on p.id=oi.product_id
    where order_id=$1 order by oi.id`, [id]);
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
  const addresses = await q(db, `select a.*, ar.name_en as area_en, ar.name_ar as area_ar, ar.route_code, ar.delivery_days, ar.slots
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

  app.get('/api/catalog', async () => {
    const products = await q(pool, 'select * from products where active order by sort');
    const areas = await q(pool, 'select * from areas order by name_en');
    return { products, areas };
  });

  app.get('/api/areas/:id/slots', async (req) => {
    const { id } = req.params as { id: string };
    const a = await one(pool, 'select * from areas where id=$1', [id]);
    if (!a) throw new HttpError(404, 'area_not_found');
    return { area: a, dates: nextDeliveryDates(a.delivery_days, omanToday(), 6), slots: a.slots };
  });

  // ---------- Customer auth (demo OTP) ----------
  app.post('/api/auth/otp', async (req) => {
    const { phone } = z.object({ phone: phoneSchema }).parse(req.body);
    return { sent: true, phone: normalizePhone(phone), demoCode: DEMO_OTP };
  });

  app.post('/api/auth/verify', async (req) => {
    const b = z.object({ phone: phoneSchema, code: z.string(), name: z.string().max(60).optional() }).parse(req.body);
    if (b.code.trim() !== DEMO_OTP) throw new HttpError(400, 'wrong_code');
    const phone = normalizePhone(b.phone);
    return tx(async (c) => {
      let cu = await one<{ id: number }>(c, 'select id from customers where phone=$1', [phone]);
      if (!cu) cu = await one(c, 'insert into customers (phone, name) values ($1,$2) returning id', [phone, b.name ?? '']);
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
      const area = await one(pool, 'select id from areas where id=$1', [areaId]);
      if (!area) throw new HttpError(400, 'area_not_found');
      return areaId;
    }
    if (lat == null || lng == null) throw new HttpError(400, 'area_required');
    const n = nearestArea(await q(pool, 'select * from areas'), { lat, lng });
    if (!n || !n.covered) throw new HttpError(400, 'outside_area');
    return n.area.id as string;
  }

  app.get('/api/areas/nearest', async (req) => {
    const p = z.object({ lat: z.coerce.number(), lng: z.coerce.number() }).parse(req.query);
    const n = nearestArea(await q(pool, 'select * from areas'), p);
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

  app.post('/api/quote', async (req) => {
    const a = await auth(req, 'customer');
    const b = z.object({ items: itemsSchema }).parse(req.body);
    const cust = await loadCustomer(pool, a.customerId!);
    const pending = await one<{ n: number }>(pool, `select coalesce(sum(empties_expected),0)::int as n from orders
      where customer_id=$1 and status in ('placed','confirmed','loaded','out_for_delivery')`, [a.customerId]);
    try {
      return quote(b.items, await catalogMap(pool), Math.max(0, cust.bottles_held - (pending?.n ?? 0)));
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
      const addr = await one(c, `select a.id, ar.delivery_days, ar.slots from addresses a join areas ar on ar.id=a.area_id
        where a.id=$1 and a.customer_id=$2 and not a.archived`, [b.addressId, a.customerId]);
      if (!addr) throw new HttpError(400, 'address_not_found');
      if (!addr.delivery_days.includes(b.deliveryDay)) throw new HttpError(400, 'day_not_on_route');
      if (!addr.slots.includes(b.slot)) throw new HttpError(400, 'slot_not_available');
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
        payment_method,card_last4,next_date) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
      [a.customerId, b.addressId, b.productId, b.qty, b.frequency, b.deliveryDay, b.slot, b.paymentMethod, last4, advance(first, b.frequency)]);
      // The first delivery is booked straight away so the customer sees it under orders.
      const order = await createOrder(c, {
        customerId: a.customerId!, addressId: b.addressId, items: [{ productId: b.productId, qty: b.qty }],
        deliveryDate: first, slot: b.slot, paymentMethod: b.paymentMethod, cardLast4: last4, channel: 'subscription',
        subscriptionId: s!.id, skipSlotCheck: true, walletFallbackToCod: true,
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

  app.get('/api/admin/summary', async (req) => {
    await auth(req, 'admin');
    const today = omanToday();
    const byStatus = await q(pool, `select status, count(*)::int as n from orders group by status`);
    const due = await one(pool, `select count(*)::int as orders, coalesce(sum(total_baisa),0)::int as value,
      coalesce(sum(empties_expected),0)::int as empties from orders where delivery_date=$1 and status not in ('cancelled','failed')`, [today]);
    const customers = await one(pool, `select count(*)::int as n, coalesce(sum(bottles_held),0)::int as bottles,
      coalesce(sum(deposit_baisa),0)::int as deposit, coalesce(sum(wallet_baisa),0)::int as wallet from customers`);
    const subs = await one(pool, `select count(*)::int as n from subscriptions where status='active'`);
    return { today, byStatus, due, customers, activeSubscriptions: subs?.n ?? 0 };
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
        o.total_baisa, o.deposit_baisa, o.empties_expected, o.empties_collected, o.created_at,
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
    return q(pool, `select c.id, c.name, c.phone, c.wallet_baisa, c.bottles_held, c.deposit_baisa, c.created_at,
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
    for (const s of subs) {
      await tx(async (c) => {
        const o = await createOrder(c, {
          customerId: s.customer_id, addressId: s.address_id, items: [{ productId: s.product_id, qty: s.qty }],
          deliveryDate: s.next_date, slot: s.slot, paymentMethod: s.payment_method, cardLast4: s.card_last4,
          channel: 'subscription', subscriptionId: s.id, skipSlotCheck: true, walletFallbackToCod: true,
        });
        await q(c, 'update subscriptions set next_date=$2 where id=$1', [s.id, advance(s.next_date, s.frequency)]);
        created.push(o.number);
      });
    }
    return { created };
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
  await q(c, `update orders set status='cancelled' where id=$1`, [o.id]);
  await event(c, o.id, 'cancelled', note + (o.payment_status === 'paid' ? ` · ${fmtOmr(o.total_baisa)} refunded` : ''));
}

async function deliverOrder(c: pg.PoolClient, o: any, emptiesCollected: number | undefined, note?: string) {
  const cust = await loadCustomer(c, o.customer_id, true);
  const ret = await one<{ qty: number; deposit: number }>(c, `select coalesce(sum(oi.qty),0)::int as qty,
      coalesce(max(p.deposit_baisa),0)::int as deposit
    from order_items oi join products p on p.id=oi.product_id where oi.order_id=$1 and p.kind='returnable'`, [o.id]);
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

