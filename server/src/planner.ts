// Slot capacity and route planning. Pure functions, no database, so they can be unit tested.
//
// Model: each van runs one route per day from the warehouse and back, carrying one load (EF limit).
// Every stop has a time window: the slot the customer booked. The van may wait if it is early, and a
// stop is late if the van cannot arrive before its slot ends. A booking fits a van if, after adding
// it, no stop on that van is late and the day's load stays within the van's EF capacity.
//
// Territories: every stop belongs to a territory (from its area). A van serves one territory per
// day: either the one it is pinned to, or, for an unpinned van, the territory of its first stop.
// Stops of another territory never go on that van, and a territory opens a free van only when its
// own vans are full.
//
// Travel time: real road-network driving times between 25 anchor points (Mapbox Matrix, see
// roadmatrix.ts), times a truck factor, plus a short local leg from each stop to its anchor. Stops
// within 2 km of each other, or sharing an anchor, use the local estimate only. A stop far from every
// anchor falls back to a straight-line estimate. Next step for production: a per-address road matrix
// (live Mapbox Matrix with a cache, or self-hosted OSRM) and a solver (VROOM / OR-Tools).
import { distanceKm } from './logic.ts';
import { ANCHORS, MINUTES } from './roadmatrix.ts';

export type Pt = { lat: number; lng: number };
/**
 * truckFactor: road-matrix minutes x this (a loaded truck is slower than a car).
 * Local legs and the fallback: straight km x roadFactor; the first urbanKm at urbanKmh, the rest at highwayKmh.
 */
export type PlanCfg = { truckFactor: number; roadFactor: number; urbanKmh: number; highwayKmh: number; urbanKm: number; maxShiftMin?: number };
/** winStart / winEnd: the booked slot, in minutes after midnight. */
export type Stop = Pt & { id: number; serviceMin: number; ef: number; winStart: number; winEnd: number; zone?: string | null };
/** zone: the territory the van is pinned to; null or missing means it takes its first stop's territory. */
export type Van = { driverId: number; capEf: number; stops: Stop[]; zone?: string | null };

export type Route = {
  driverId: number;
  capEf: number;
  stops: (Stop & { seq: number; travelMin: number; arriveMin: number; late: boolean })[]; // arriveMin: minutes after midnight
  departMin: number; // leaves the warehouse
  returnMin: number; // back at the warehouse
  driveMin: number;
  ef: number;
  late: number; // stops that cannot be reached inside their slot
};

export const DEFAULT_CFG: PlanCfg = { truckFactor: 1.15, roadFactor: 1.35, urbanKmh: 30, highwayKmh: 80, urbanKm: 10, maxShiftMin: 600 };

/** Straight-line estimate: used for short local legs and as a fallback outside the anchor network. */
export function lineMin(a: Pt, b: Pt, cfg: PlanCfg): number {
  const road = distanceKm(a, b) * cfg.roadFactor;
  const urban = Math.min(road, cfg.urbanKm);
  return (urban / cfg.urbanKmh + (road - urban) / cfg.highwayKmh) * 60;
}

/** Beyond this distance from every anchor, a point is outside the road matrix. */
export const ANCHOR_REACH_KM = 8;
const LOCAL_KM = 2;

function nearAnchors(p: Pt, n = 2) {
  return ANCHORS.map((a, i) => ({ i, km: distanceKm(p, a) })).sort((x, y) => x.km - y.km).slice(0, n);
}

export function travelMin(a: Pt, b: Pt, cfg: PlanCfg): number {
  const direct = distanceKm(a, b);
  if (direct < 1e-6) return 0;
  if (direct < LOCAL_KM) return lineMin(a, b, cfg);
  const A = nearAnchors(a);
  const B = nearAnchors(b);
  if (A[0].km > ANCHOR_REACH_KM || B[0].km > ANCHOR_REACH_KM) return lineMin(a, b, cfg);
  if (A[0].i === B[0].i) return lineMin(a, b, cfg);
  // Best of the two nearest anchors at each end, so a stop between anchors is not sent backwards.
  let best = Infinity;
  for (const x of A) {
    for (const y of B) {
      if (x.i === y.i) continue;
      const t = lineMin(a, ANCHORS[x.i], cfg) + MINUTES[x.i][y.i] * cfg.truckFactor + lineMin(ANCHORS[y.i], b, cfg);
      if (t < best) best = t;
    }
  }
  return Number.isFinite(best) ? best : lineMin(a, b, cfg);
}

/** Service time at the door: base minutes, plus one minute per 4 extra units, capped. */
export function serviceMinutes(units: number, base = 15, max = 20): number {
  return Math.min(max, Math.max(base, base + Math.floor((Math.max(1, units) - 1) / 4)));
}

/** EF of a set of lines. EF per unit = base units per pallet / units per pallet. */
export function orderEf(lines: { qty: number; upp: number }[], baseUpp = 165): number {
  let ef = 0;
  for (const l of lines) ef += (l.qty * baseUpp) / Math.max(1, l.upp);
  return Math.round(ef * 1000) / 1000;
}

function pathLength(from: Pt, order: Stop[], cfg: PlanCfg): number {
  let t = 0;
  let at: Pt = from;
  for (const s of order) { t += travelMin(at, s, cfg); at = s; }
  return t;
}

/** Visit order for one slot's stops, starting from `from`: nearest neighbour, then 2-opt. */
export function sequenceFrom(from: Pt, stops: Stop[], cfg: PlanCfg): Stop[] {
  const left = [...stops];
  const out: Stop[] = [];
  let at: Pt = from;
  while (left.length) {
    let bi = 0;
    let bd = Infinity;
    left.forEach((s, i) => { const d = travelMin(at, s, cfg); if (d < bd || (d === bd && s.id < left[bi].id)) { bd = d; bi = i; } });
    at = left[bi];
    out.push(left.splice(bi, 1)[0]);
  }
  if (out.length < 3) return out;
  let best = pathLength(from, out, cfg);
  for (let pass = 0, improved = true; improved && pass < 20; pass++) {
    improved = false;
    for (let i = 0; i < out.length - 1; i++) {
      for (let k = i + 1; k < out.length; k++) {
        const cand = [...out.slice(0, i), ...out.slice(i, k + 1).reverse(), ...out.slice(k + 1)];
        const len = pathLength(from, cand, cfg);
        if (len + 1e-9 < best) { best = len; out.splice(0, out.length, ...cand); improved = true; }
      }
    }
  }
  return out;
}

/** The van's day: slots in time order, stops sequenced inside each slot, waiting when early. */
export function buildRoute(depot: Pt, van: Van, cfg: PlanCfg): Route {
  const windows = [...new Set(van.stops.map((s) => s.winStart))].sort((a, b) => a - b);
  const order: Stop[] = [];
  let at: Pt = depot;
  for (const w of windows) {
    const seg = sequenceFrom(at, van.stops.filter((s) => s.winStart === w), cfg);
    order.push(...seg);
    if (seg.length) at = seg[seg.length - 1];
  }
  if (!order.length) return { driverId: van.driverId, capEf: van.capEf, stops: [], departMin: 0, returnMin: 0, driveMin: 0, ef: 0, late: 0 };
  // Leave the warehouse just in time to reach the first stop when its slot opens.
  const departMin = order[0].winStart - travelMin(depot, order[0], cfg);
  let t = departMin;
  let drive = 0;
  let ef = 0;
  let late = 0;
  at = depot;
  const stops = order.map((s, i) => {
    const leg = travelMin(at, s, cfg);
    drive += leg;
    const arrive = Math.max(t + leg, s.winStart);
    const isLate = arrive > s.winEnd + 1e-9;
    if (isLate) late++;
    t = arrive + s.serviceMin;
    at = s;
    ef += s.ef;
    return { ...s, seq: i + 1, travelMin: Math.round(leg), arriveMin: Math.round(arrive), late: isLate };
  });
  const back = travelMin(at, depot, cfg);
  drive += back;
  return {
    driverId: van.driverId, capEf: van.capEf, stops,
    departMin: Math.round(departMin), returnMin: Math.round(t + back), driveMin: Math.round(drive),
    ef: Math.round(ef * 1000) / 1000, late,
  };
}

/** A van fits if every stop is on time, the load is within EF, and the driver's day stays within the shift limit. */
export function fits(r: Route, cfg?: PlanCfg): boolean {
  const shiftOk = !cfg?.maxShiftMin || !r.stops.length || r.returnMin - r.departMin <= cfg.maxShiftMin;
  return r.late === 0 && r.ef <= r.capEf + 1e-9 && shiftOk;
}

const zoneOf = (s: Stop) => s.zone ?? '';

/** The territory a van serves today: its pin, else the most common territory among its stops, else none yet. */
export function vanZone(v: Van): string | null {
  if (v.zone) return v.zone;
  if (!v.stops.length) return null;
  const n = new Map<string, number>();
  for (const s of v.stops) n.set(zoneOf(s), (n.get(zoneOf(s)) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
}

/**
 * Vans that may take this stop, best group first: vans already serving its territory, then free
 * unpinned vans. Vans serving another territory are never offered.
 */
export function territoryTiers(vans: Van[], stop: Stop): Van[][] {
  const z = zoneOf(stop);
  const own = vans.filter((v) => vanZone(v) === z);
  const free = vans.filter((v) => vanZone(v) === null);
  return [own, free].filter((g) => g.length);
}

/** Minutes the van spends out of the warehouse; the planner tries to keep this small. */
const dayCost = (r: Route) => (r.stops.length ? r.returnMin - r.departMin : 0);

/**
 * Best van for a new stop. Only vans of the stop's territory count (then free vans, if those are
 * full); among them, the one whose day grows least while every stop stays inside its slot, the load
 * within EF and the day within the shift limit. Null means the slot is full for that territory.
 */
export function bestInsertion(depot: Pt, vans: Van[], stop: Stop, cfg: PlanCfg) {
  for (const group of territoryTiers(vans, stop)) {
    const best = cheapestFit(depot, group, stop, cfg);
    if (best) return best;
  }
  return null;
}

function cheapestFit(depot: Pt, vans: Van[], stop: Stop, cfg: PlanCfg) {
  let best: { driverId: number; addedMin: number; route: Route } | null = null;
  for (const v of vans) {
    const before = dayCost(buildRoute(depot, v, cfg));
    const after = buildRoute(depot, { ...v, stops: [...v.stops, stop] }, cfg);
    if (!fits(after, cfg)) continue;
    const added = dayCost(after) - before;
    if (!best || added < best.addedMin || (added === best.addedMin && v.driverId < best.driverId)) {
      best = { driverId: v.driverId, addedMin: added, route: after };
    }
  }
  return best;
}

/** How many more stops like `stop` still fit (counted up to `max`), for the "few left" label. */
export function countFits(depot: Pt, vans: Van[], stop: Stop, cfg: PlanCfg, max: number): number {
  const work = vans.map((v) => ({ ...v, stops: [...v.stops] }));
  for (let n = 0; n < max; n++) {
    const copy = { ...stop, id: -1000 - n };
    const ins = bestInsertion(depot, work, copy, cfg);
    if (!ins) return n;
    work.find((v) => v.driverId === ins.driverId)!.stops.push(copy);
  }
  return max;
}

/**
 * Full re-plan, one territory at a time (busiest first, so it claims free vans first): earliest slot
 * first, farthest stops first, each into the van of its territory it lengthens least. A stop that
 * fits nowhere goes to the van of its territory where it does least harm and is flagged; with no van
 * for its territory at all it stays unassigned rather than joining another territory. Vans may
 * already carry pinned stops (orders loaded on the van); only `stops` are re-assigned.
 */
export function replan(depot: Pt, vans: Van[], stops: Stop[], cfg: PlanCfg, eligible: (s: Stop) => number[] = () => vans.map((v) => v.driverId)) {
  const work: Van[] = vans.map((v) => ({ ...v, stops: [...v.stops] }));
  const overflow: number[] = [];
  const unassigned: number[] = [];
  const load = new Map<string, number>();
  for (const s of stops) load.set(zoneOf(s), (load.get(zoneOf(s)) ?? 0) + s.serviceMin + 30);
  const ordered = [...stops].sort((a, b) => (load.get(zoneOf(b))! - load.get(zoneOf(a))!) || zoneOf(a).localeCompare(zoneOf(b))
    || a.winStart - b.winStart || distanceKm(depot, b) - distanceKm(depot, a) || a.id - b.id);
  for (const s of ordered) {
    const ok = new Set(eligible(s));
    const onDuty = work.filter((v) => ok.has(v.driverId));
    const ins = bestInsertion(depot, onDuty, s, cfg);
    if (ins) { work.find((v) => v.driverId === ins.driverId)!.stops.push(s); continue; }
    const cands = territoryTiers(onDuty, s)[0] ?? [];
    if (!cands.length) { unassigned.push(s.id); continue; }
    let pick = cands[0];
    let harm = Infinity;
    for (const v of cands) {
      const r = buildRoute(depot, { ...v, stops: [...v.stops, s] }, cfg);
      const h = r.late * 1000 + Math.max(0, r.ef - r.capEf) * 10 + Math.max(0, dayCost(r) - (cfg.maxShiftMin ?? Infinity)) * 5 + dayCost(r);
      if (h < harm) { harm = h; pick = v; }
    }
    pick.stops.push(s);
    overflow.push(s.id);
  }
  return { routes: work.map((v) => buildRoute(depot, v, cfg)), overflow, unassigned };
}
