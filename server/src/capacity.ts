// Database side of slot capacity, stock reservation and route planning.
import type pg from 'pg';
import { HttpError, one, q, type Db } from './db.ts';
import { addDays, distanceKm, omanToday } from './logic.ts';
import {
  bestInsertion, buildRoute, countFits, orderEf, replan, serviceMinutes, territoryTiers, vanZone, type PlanCfg, type Pt, type Stop, type Van,
} from './planner.ts';
import { DEFAULT_SETTINGS } from './seed.ts';

export type Settings = typeof DEFAULT_SETTINGS;
export type SlotT = { id: string; start_min: number; end_min: number; active: boolean; sort: number };
export const OPEN_STATUSES = ['placed', 'confirmed', 'loaded', 'out_for_delivery'];

export async function getSettings(db: Db): Promise<Settings> {
  const rows = await q<{ key: string; value: number }>(db, 'select key, value from settings');
  const s: Record<string, number> = { ...DEFAULT_SETTINGS };
  for (const r of rows) if (typeof r.value === 'number') s[r.key] = r.value;
  return s as Settings;
}

export const cfgOf = (s: Settings): PlanCfg => ({ truckFactor: s.truckFactor, roadFactor: s.roadFactor, urbanKmh: s.urbanKmh, highwayKmh: s.highwayKmh, urbanKm: s.urbanKm, maxShiftMin: s.maxShiftMin });

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const slotLabelOf = (s: { start_min: number; end_min: number }) => `${hhmm(s.start_min)}-${hhmm(s.end_min)}`;

export async function activeSlots(db: Db): Promise<SlotT[]> {
  return q(db, 'select * from slot_templates where active order by start_min, sort');
}

/** Minutes after midnight, Oman time. */
export function omanNowMin(now = new Date()): number {
  const d = new Date(now.getTime() + 4 * 3600_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** A slot stops taking bookings `cutoffMin` before it starts. */
export function slotClosed(date: string, slot: { start_min: number }, cutoffMin: number, now = new Date()): boolean {
  const today = omanToday(now);
  if (date < today) return true;
  if (date > today) return false;
  return omanNowMin(now) > slot.start_min - cutoffMin;
}

export function bookingDates(s: Settings, now = new Date()): string[] {
  const today = omanToday(now);
  return Array.from({ length: s.horizonDays }, (_, i) => addDays(today, i));
}

/** Pin of an address (its own map pin, or the centre of its area for older addresses) and its territory. */
export async function addressPoint(db: Db, addressId: number): Promise<Pt & { zone: string | null }> {
  const a = await one(db, `select coalesce(a.lat, ar.lat) as lat, coalesce(a.lng, ar.lng) as lng, ar.territory_id
    from addresses a join areas ar on ar.id=a.area_id where a.id=$1`, [addressId]);
  if (!a || a.lat == null) throw new HttpError(400, 'address_not_found');
  return { lat: a.lat, lng: a.lng, zone: a.territory_id };
}

export async function nearestWarehouse(db: Db, p: Pt) {
  const ws = await q(db, 'select * from warehouses where active');
  if (!ws.length) throw new HttpError(500, 'no_warehouse');
  return ws.reduce((b, w) => (distanceKm(p, w) < distanceKm(p, b) ? w : b));
}

// ---------- Stock ----------

/**
 * On hand, reserved (open orders not yet loaded) and available, per stock product. Bundles hold no
 * stock of their own: a bundle row shows how many bundles the base product's available stock makes.
 */
export async function stockRows(db: Db, warehouseId: string, lock = false) {
  if (lock) await q(db, 'select 1 from stock where warehouse_id=$1 for update', [warehouseId]);
  const rows = await q<{ product_id: string; on_hand: number; reserved: number; available: number; bundle_of: string | null; bundle_qty: number | null }>(db, `
    select p.id as product_id, p.bundle_of, p.bundle_qty, coalesce(s.on_hand,0)::int as on_hand, coalesce(r.qty,0)::int as reserved,
      (coalesce(s.on_hand,0) - coalesce(r.qty,0))::int as available
    from products p
    left join stock s on s.product_id=p.id and s.warehouse_id=$1
    left join (select coalesce(oi.stock_product_id, oi.product_id) as product_id, sum(coalesce(oi.stock_qty, oi.qty)) as qty
      from order_items oi join orders o on o.id=oi.order_id
      where o.warehouse_id=$1 and o.status in ('placed','confirmed') and not o.stock_dispatched group by 1) r
      on r.product_id=p.id
    order by p.sort`, [warehouseId]);
  const base = new Map(rows.map((r) => [r.product_id, r]));
  return rows.map((r) => (r.bundle_of
    ? { ...r, on_hand: 0, reserved: 0, available: Math.floor(Math.max(0, base.get(r.bundle_of)?.available ?? 0) / (r.bundle_qty ?? 1)) }
    : r));
}

export async function moveStock(db: Db, warehouseId: string, productId: string, delta: number, kind: string, reason: string, orderId: number | null = null) {
  const r = await one<{ on_hand: number }>(db, `insert into stock (warehouse_id, product_id, on_hand) values ($1,$2,$3)
    on conflict (warehouse_id, product_id) do update set on_hand = stock.on_hand + $3 returning on_hand`, [warehouseId, productId, delta]);
  await q(db, `insert into stock_ledger (warehouse_id, product_id, qty_delta, on_hand_after, kind, reason, order_id)
    values ($1,$2,$3,$4,$5,$6,$7)`, [warehouseId, productId, delta, r!.on_hand, kind, reason, orderId]);
  return r!.on_hand;
}

/** Stock leaves the warehouse when the order is loaded on the van. */
export async function dispatchStock(db: Db, o: { id: number; number: string; warehouse_id: string | null; stock_dispatched: boolean }) {
  if (!o.warehouse_id || o.stock_dispatched) return;
  for (const i of await q(db, 'select coalesce(stock_product_id, product_id) as product_id, sum(coalesce(stock_qty, qty))::int as qty from order_items where order_id=$1 group by 1', [o.id])) {
    await moveStock(db, o.warehouse_id, i.product_id, -i.qty, 'dispatch', o.number, o.id);
  }
  await q(db, 'update orders set stock_dispatched=true where id=$1', [o.id]);
}

/** A failed delivery comes back to the warehouse. */
export async function returnStock(db: Db, o: { id: number; number: string; warehouse_id: string | null; stock_dispatched: boolean }) {
  if (!o.warehouse_id || !o.stock_dispatched) return;
  for (const i of await q(db, 'select coalesce(stock_product_id, product_id) as product_id, sum(coalesce(stock_qty, qty))::int as qty from order_items where order_id=$1 group by 1', [o.id])) {
    await moveStock(db, o.warehouse_id, i.product_id, i.qty, 'return', `${o.number} failed delivery`, o.id);
  }
}

// ---------- Slots and planning ----------
// Planning is per day and warehouse: each van runs one route for the day, and each stop must be
// reached inside the slot the customer booked.

type Day = { date: string; warehouseId: string };
const dayKey = (d: Day) => `${d.date}|${d.warehouseId}`;

async function isFrozen(db: Db, d: Day) {
  return !!(await one(db, `select 1 from plan_freeze where day=$1 and warehouse_id=$2 and slot_id='day'`, [d.date, d.warehouseId]));
}

/** Vans, their duty per slot and the stops already booked on each, for one day. */
export async function dayState(db: Db, d: Day, s: Settings) {
  const wh = await one(db, 'select * from warehouses where id=$1', [d.warehouseId]);
  if (!wh) throw new HttpError(400, 'warehouse_not_found');
  const slots = await q<SlotT>(db, 'select * from slot_templates order by start_min');
  const drivers = await q(db, 'select * from drivers where active and warehouse_id=$1 order by id', [d.warehouseId]);
  const offRows = await q(db, 'select driver_id, slot_id from driver_off where day=$1', [d.date]);
  const off = new Set(offRows.map((o) => `${o.driver_id}|${o.slot_id}`));
  const orders = await q(db, `select o.id, o.driver_id, o.ef, o.service_min, o.status, o.slot_id, ar.territory_id,
      coalesce(a.lat, ar.lat) as lat, coalesce(a.lng, ar.lng) as lng
    from orders o join addresses a on a.id=o.address_id join areas ar on ar.id=a.area_id
    where o.delivery_date=$1 and o.warehouse_id=$2 and o.status = any($3) order by o.id`, [d.date, d.warehouseId, OPEN_STATUSES]);
  const slotById = new Map(slots.map((x) => [x.id, x]));
  const toStop = (o: any): Stop => {
    const sl = slotById.get(o.slot_id) ?? { start_min: 8 * 60, end_min: 20 * 60 };
    return { id: o.id, lat: o.lat, lng: o.lng, ef: Number(o.ef), serviceMin: o.service_min, winStart: sl.start_min, winEnd: sl.end_min, zone: o.territory_id };
  };
  const onDuty = (driverId: number, slotId: string) => !off.has(`${driverId}|${slotId}`);
  const vans: Van[] = drivers.map((dr) => ({
    driverId: dr.id, capEf: dr.pallets * s.baseUpp, zone: dr.territory_id,
    // A stop stays on its van only if that driver is on duty for the stop's slot.
    stops: orders.filter((o) => o.driver_id === dr.id && onDuty(dr.id, o.slot_id)).map(toStop),
  }));
  const onVan = new Set(vans.flatMap((v) => v.stops.map((x) => x.id)));
  const unassigned = orders.filter((o) => !onVan.has(o.id));
  const vansFor = (slotId: string) => vans.filter((v) => onDuty(v.driverId, slotId));
  return { depot: { lat: wh.lat, lng: wh.lng } as Pt, wh, slots, slotById, drivers, orders, vans, unassigned, toStop, onDuty, vansFor };
}

/** Writes visit order and planned arrival times for one van's day. */
export async function resequence(db: Db, d: Day, driverId: number | null, s: Settings) {
  if (!driverId) return;
  const st = await dayState(db, d, s);
  const v = st.vans.find((x) => x.driverId === driverId);
  if (!v) return;
  const r = buildRoute(st.depot, v, cfgOf(s));
  for (const x of r.stops) await q(db, 'update orders set stop_seq=$2, eta_min=$3 where id=$1', [x.id, x.seq, x.arriveMin]);
}

export type SlotStatus = 'open' | 'few' | 'full' | 'closed';

/** Bookable dates and slots for an address and cart, each with an auto-closing status. */
export async function availability(db: Db, addressId: number, lines: { productId: string; qty: number }[]) {
  const s = await getSettings(db);
  const cfg = cfgOf(s);
  const point = await addressPoint(db, addressId);
  const wh = await nearestWarehouse(db, point);
  const draft = await draftStop(db, point, lines, s);
  const slots = await activeSlots(db);
  const days = [];
  for (const date of bookingDates(s)) {
    const d = { date, warehouseId: wh.id };
    const frozen = await isFrozen(db, d);
    const st = frozen ? null : await dayState(db, d, s);
    const out = [];
    for (const sl of slots) {
      let status: SlotStatus = 'open';
      let left = 0;
      if (frozen || !st || slotClosed(date, sl, s.cutoffMin)) status = 'closed';
      else {
        const stop = { ...draft, winStart: sl.start_min, winEnd: sl.end_min };
        left = countFits(st.depot, st.vansFor(sl.id), stop, cfg, s.fewLeft + 1);
        status = left === 0 ? 'full' : left <= s.fewLeft ? 'few' : 'open';
      }
      out.push({ id: sl.id, label: slotLabelOf(sl), status, dropsLeft: left });
    }
    days.push({ date, slots: out });
  }
  return { warehouse: { id: wh.id, name_en: wh.name_en, name_ar: wh.name_ar }, days };
}

async function draftStop(db: Db, point: Pt & { zone?: string | null }, lines: { productId: string; qty: number }[], s: Settings): Promise<Stop> {
  const upp = new Map((await q(db, 'select id, upp from products')).map((p) => [p.id, p.upp]));
  const valid = lines.filter((l) => upp.has(l.productId));
  const units = valid.reduce((a, l) => a + l.qty, 0) || 1;
  return {
    id: -1, lat: point.lat, lng: point.lng, zone: point.zone ?? null, winStart: 0, winEnd: 1440,
    ef: orderEf(valid.map((l) => ({ qty: l.qty, upp: upp.get(l.productId)! })), s.baseUpp),
    serviceMin: serviceMinutes(units, s.serviceMin, s.serviceMax),
  };
}

/**
 * Called inside the order transaction. Picks the van, or refuses with slot_full / slot_closed.
 * `force` (subscription runs) books even when full and leaves the overflow to the dispatcher.
 */
export async function reserveSlot(c: pg.PoolClient, o: {
  addressId: number; date: string; slotId: string; lines: { productId: string; qty: number }[]; force?: boolean; skipHorizon?: boolean;
}) {
  const s = await getSettings(c);
  const slot = await one<SlotT>(c, 'select * from slot_templates where id=$1 and active', [o.slotId]);
  if (!slot) throw new HttpError(400, 'slot_not_available');
  const point = await addressPoint(c, o.addressId);
  const wh = await nearestWarehouse(c, point);
  const d = { date: o.date, warehouseId: wh.id };
  if (!o.force) {
    if (!o.skipHorizon && !bookingDates(s).includes(o.date)) throw new HttpError(409, 'slot_closed');
    if (slotClosed(o.date, slot, s.cutoffMin) || (await isFrozen(c, d))) throw new HttpError(409, 'slot_closed');
  }
  // One booking at a time per day and warehouse, so two customers cannot take the last space.
  await c.query('select pg_advisory_xact_lock(hashtext($1))', [dayKey(d)]);
  const st = await dayState(c, d, s);
  const stop = { ...(await draftStop(c, point, o.lines, s)), winStart: slot.start_min, winEnd: slot.end_min };
  const vans = st.vansFor(slot.id);
  const ins = vans.length ? bestInsertion(st.depot, vans, stop, cfgOf(s)) : null;
  if (!ins && !o.force) throw new HttpError(409, 'slot_full');
  let driverId = ins?.driverId ?? null;
  // Forced (subscription) booking with no space: the least busy van of its territory, else a free van, else none.
  const sameZone = territoryTiers(vans, stop)[0] ?? [];
  if (!driverId && sameZone.length) driverId = sameZone.reduce((a, v) => (v.stops.length < a.stops.length ? v : a)).driverId;
  return { day: d, warehouseId: wh.id, slotLabel: slotLabelOf(slot), driverId, ef: stop.ef, serviceMin: stop.serviceMin, settings: s };
}

/** Planning board for one day: a run per van with stops, arrival times, EF load and late flags. */
export async function planView(db: Db, d: Day) {
  const s = await getSettings(db);
  const st = await dayState(db, d, s);
  const cfg = cfgOf(s);
  const info = new Map((await q(db, `select o.id, o.number, o.status, o.slot_id, o.slot, o.ef, o.service_min, o.driver_id,
      coalesce(a.lat, ar.lat) as lat, coalesce(a.lng, ar.lng) as lng, cu.name as customer_name, cu.code as customer_code,
      ar.name_en as area_en, ar.name_ar as area_ar, ar.territory_id,
      (select string_agg(p.name_en || ' x' || oi.qty, ', ') from order_items oi join products p on p.id=oi.product_id where oi.order_id=o.id) as summary
    from orders o join addresses a on a.id=o.address_id join areas ar on ar.id=a.area_id join customers cu on cu.id=o.customer_id
    where o.delivery_date=$1 and o.warehouse_id=$2 and o.status = any($3)`, [d.date, d.warehouseId, OPEN_STATUSES])).map((r) => [r.id, r]));
  const active = st.slots.filter((x) => x.active);
  const terr = new Map((await q(db, 'select * from territories')).map((x) => [x.id, { id: x.id, name_en: x.name_en, name_ar: x.name_ar }]));
  const days = new Map((await q(db, 'select * from driver_days where day=$1', [d.date])).map((x) => [x.driver_id, x]));
  const fresh = (at: any) => at && Date.now() - new Date(at).getTime() < 15 * 60_000;
  const runs = st.vans.map((v) => {
    const dr = st.drivers.find((x) => x.id === v.driverId)!;
    const r = buildRoute(st.depot, v, cfg);
    const zone = vanZone(v);
    return {
      driverId: dr.id, driverName: dr.name, vanNo: dr.van_no, capEf: v.capEf, ef: r.ef,
      // Live position from the driver's phone (last 15 minutes) and the driver app's day state.
      live: fresh(dr.last_at) ? { lat: dr.last_lat, lng: dr.last_lng, at: dr.last_at } : null,
      loadChecked: !!days.get(dr.id)?.load_checked_at, loadMismatch: !!days.get(dr.id)?.load_mismatch,
      started: !!days.get(dr.id)?.started_at, closed: !!days.get(dr.id)?.closed_at,
      cashVarianceBaisa: days.get(dr.id)?.closed_at ? days.get(dr.id).cash_declared_baisa - days.get(dr.id).cash_expected_baisa : null,
      territoryId: zone || null, territoryPinned: !!dr.territory_id, territory: zone ? terr.get(zone) ?? null : null,
      mixed: v.stops.filter((x) => (x.zone ?? '') !== (zone ?? '')).length,
      departMin: r.departMin, returnMin: r.returnMin, driveMin: r.driveMin, late: r.late,
      overShift: Math.max(0, r.returnMin - r.departMin - s.maxShiftMin), maxShiftMin: s.maxShiftMin,
      overEf: Math.max(0, Math.round((r.ef - v.capEf) * 10) / 10),
      offSlots: active.filter((x) => !st.onDuty(dr.id, x.id)).map((x) => slotLabelOf(x)),
      stops: r.stops.map((x) => ({ ...info.get(x.id), seq: x.seq, travelMin: x.travelMin, etaMin: x.arriveMin, late: x.late })),
    };
  });
  // Load sheet in physical units: bundles opened, free promotion units included.
  const loadSheet = await q(db, `select o.driver_id, p.id as product_id, p.sku, p.name_en, p.name_ar, sum(coalesce(oi.stock_qty, oi.qty))::int as qty
    from orders o join order_items oi on oi.order_id=o.id join products p on p.id=coalesce(oi.stock_product_id, oi.product_id)
    where o.delivery_date=$1 and o.warehouse_id=$2 and o.status = any($3)
    group by o.driver_id, p.id, p.sku, p.name_en, p.name_ar, p.sort order by o.driver_id, p.sort`, [d.date, d.warehouseId, OPEN_STATUSES]);
  const bySlot = active.map((x) => ({ id: x.id, label: slotLabelOf(x), orders: st.orders.filter((o) => o.slot_id === x.id).length }));
  return {
    date: d.date, warehouse: st.wh, frozen: await isFrozen(db, d), runs, slots: bySlot,
    unassigned: st.unassigned.map((o) => info.get(o.id)), loadSheet,
  };
}

/** Re-assigns every order not yet loaded across the vans on duty, then re-sequences each van's day. */
export async function replanDay(c: pg.PoolClient, d: Day) {
  if (await isFrozen(c, d)) throw new HttpError(409, 'plan_frozen');
  await c.query('select pg_advisory_xact_lock(hashtext($1))', [dayKey(d)]);
  const s = await getSettings(c);
  const st = await dayState(c, d, s);
  const movable = new Set(st.orders.filter((o) => o.status === 'placed' || o.status === 'confirmed').map((o) => o.id));
  const slotOf = new Map(st.orders.map((o) => [o.id, o.slot_id]));
  const pinned: Van[] = st.vans.map((v) => ({ ...v, stops: v.stops.filter((x) => !movable.has(x.id)) }));
  const stops = st.orders.filter((o) => movable.has(o.id)).map(st.toStop);
  const res = replan(st.depot, pinned, stops, cfgOf(s), (x) => st.vansFor(slotOf.get(x.id)).map((v) => v.driverId));
  for (const r of res.routes) {
    for (const x of r.stops) await q(c, 'update orders set driver_id=$2, stop_seq=$3, eta_min=$4 where id=$1', [x.id, r.driverId, x.seq, x.arriveMin]);
  }
  for (const id of res.unassigned) await q(c, 'update orders set driver_id=null, stop_seq=null, eta_min=null where id=$1', [id]);
  return { overflow: res.overflow, unassigned: res.unassigned };
}

export async function moveOrder(c: pg.PoolClient, orderId: number, driverId: number) {
  const o = await one(c, 'select * from orders where id=$1 for update', [orderId]);
  if (!o || !o.slot_id || !o.warehouse_id) throw new HttpError(404, 'order_not_found');
  const d = { date: o.delivery_date, warehouseId: o.warehouse_id };
  if (await isFrozen(c, d)) throw new HttpError(409, 'plan_frozen');
  if (!['placed', 'confirmed'].includes(o.status)) throw new HttpError(409, 'already_loaded');
  const s = await getSettings(c);
  // A van stays inside one territory: refuse a move onto a van that serves another one.
  const st = await dayState(c, d, s);
  const van = st.vans.find((v) => v.driverId === driverId);
  if (!van) throw new HttpError(404, 'driver_not_found');
  const mine = st.orders.find((x) => x.id === orderId)?.territory_id ?? '';
  const vz = vanZone({ ...van, stops: van.stops.filter((x) => x.id !== orderId) });
  if (vz !== null && vz !== mine) throw new HttpError(409, 'territory_mismatch');
  await q(c, 'update orders set driver_id=$2 where id=$1', [orderId, driverId]);
  await resequence(c, d, o.driver_id, s);
  await resequence(c, d, driverId, s);
}

export async function setFrozen(c: pg.PoolClient, d: Day, frozen: boolean) {
  if (frozen) await q(c, `insert into plan_freeze (day, slot_id, warehouse_id) values ($1,'day',$2) on conflict do nothing`, [d.date, d.warehouseId]);
  else await q(c, `delete from plan_freeze where day=$1 and warehouse_id=$2 and slot_id='day'`, [d.date, d.warehouseId]);
}
