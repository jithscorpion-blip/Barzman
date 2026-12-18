import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestInsertion, buildRoute, countFits, DEFAULT_CFG, orderEf, replan, sequenceFrom, serviceMinutes, travelMin, type Stop } from './planner.ts';

const depot = { lat: 23.680015, lng: 58.034456 }; // Rumais
const S1 = [8 * 60, 12 * 60] as const;
const S2 = [12 * 60, 16 * 60] as const;
const stop = (id: number, lat: number, lng: number, ef = 5.156, w: readonly [number, number] = S1): Stop => ({ id, lat, lng, ef, serviceMin: 15, winStart: w[0], winEnd: w[1] });

test('EF = 165 / units per pallet; a full pallet is 165', () => {
  assert.equal(orderEf([{ qty: 32, upp: 32 }]), 165);
  assert.equal(orderEf([{ qty: 1, upp: 32 }]), 5.156);
  assert.equal(orderEf([{ qty: 1, upp: 84 }]), 1.964);
});

test('service time grows with order size between 15 and 20 minutes', () => {
  assert.equal(serviceMinutes(1), 15);
  assert.equal(serviceMinutes(4), 15);
  assert.equal(serviceMinutes(5), 16);
  assert.equal(serviceMinutes(40), 20);
});

test('travel time follows the road matrix, not a straight line', () => {
  const khuwair = { lat: 23.588, lng: 58.428 };
  const t = travelMin(depot, khuwair, DEFAULT_CFG);
  // Mapbox: Rumais to Al Khuwair 45 min by car; x1.15 for a loaded truck.
  assert.ok(Math.abs(t - (2704.7 / 60) * 1.15) < 1, `Rumais to Al Khuwair ${t} min`);
  // Directional: Ruwi -> Rumais is not the same as Rumais -> Ruwi.
  const ruwi = { lat: 23.598, lng: 58.545 };
  assert.notEqual(Math.round(travelMin(depot, ruwi, DEFAULT_CFG)), Math.round(travelMin(ruwi, depot, DEFAULT_CFG)));
  assert.ok(travelMin(depot, { lat: 23.681, lng: 58.035 }, DEFAULT_CFG) < 1);
});

test('sequence visits nearby stops together; the van leaves in time to be there when the slot opens', () => {
  const s = [stop(1, 23.614, 58.478), stop(2, 23.67, 58.19), stop(3, 23.588, 58.428), stop(4, 23.585, 58.27)];
  assert.equal(sequenceFrom(depot, s, DEFAULT_CFG)[0].id, 2); // Seeb is closest to Rumais
  const r = buildRoute(depot, { driverId: 1, capEf: 1320, stops: s }, DEFAULT_CFG);
  assert.equal(r.stops.length, 4);
  assert.equal(r.stops[0].arriveMin, 8 * 60);
  assert.ok(r.departMin < 8 * 60);
  assert.ok(r.stops.every((x, i) => i === 0 || x.arriveMin > r.stops[i - 1].arriveMin));
  assert.equal(r.late, 0);
});

test('one van runs the whole day: afternoon stops come after morning stops, waiting if early', () => {
  const r = buildRoute(depot, { driverId: 1, capEf: 1320, stops: [stop(1, 23.614, 58.478, 5, S2), stop(2, 23.588, 58.428, 5, S1)] }, DEFAULT_CFG);
  assert.deepEqual(r.stops.map((x) => x.id), [2, 1]);
  assert.equal(r.stops[1].arriveMin, 12 * 60); // waits for the 12-4 slot to open
});

test('insertion refuses when the day load (EF) or the slot time runs out', () => {
  const qurum = (id: number) => stop(id, 23.614, 58.478, 60);
  const vans = [{ driverId: 1, capEf: 165, stops: [qurum(1), qurum(2)] }];
  assert.equal(bestInsertion(depot, vans, qurum(3), DEFAULT_CFG), null); // 180 EF > 165
  assert.ok(bestInsertion(depot, vans, stop(3, 23.614, 58.478, 5), DEFAULT_CFG));
  // 4 hours of 15-minute drops in one place: about 16 fit, not 30.
  const n = countFits(depot, [{ driverId: 1, capEf: 9999, stops: [] }], stop(9, 23.614, 58.478, 1), DEFAULT_CFG, 30);
  assert.ok(n >= 14 && n <= 17, `fits ${n}`);
});

test('replan spreads stops over eligible vans and reports stops with no van on duty', () => {
  const s = Array.from({ length: 30 }, (_, i) => stop(i + 1, 23.58 + (i % 6) * 0.004, 58.30 + i * 0.008));
  s.push(stop(99, 23.6, 58.4, 5, S2));
  const vans = [{ driverId: 1, capEf: 1320, stops: [] }, { driverId: 2, capEf: 1320, stops: [] }];
  const r = replan(depot, vans, s, DEFAULT_CFG, (x) => (x.winStart === S2[0] ? [] : [1, 2]));
  assert.deepEqual(r.unassigned, [99]);
  assert.equal(r.routes.reduce((a, x) => a + x.stops.length, 0), 30);
  assert.ok(r.routes.every((x) => x.stops.length > 0));
});

test('territories: a van never mixes territories, and a territory opens a free van only when its own are full', () => {
  const z = (id: number, lat: number, lng: number, zone: string) => ({ ...stop(id, lat, lng, 5), zone });
  const vans = [{ driverId: 1, capEf: 1320, stops: [z(1, 23.67, 58.19, 'seeb')] }, { driverId: 2, capEf: 1320, stops: [] }, { driverId: 3, capEf: 1320, stops: [], zone: 'east' }];
  // A Seeb stop goes on the Seeb van, even though the free van is just as close.
  assert.equal(bestInsertion(depot, vans, z(2, 23.672, 58.192, 'seeb'), DEFAULT_CFG)?.driverId, 1);
  // A Ruwi stop goes on the van pinned to the east, not the Seeb van.
  assert.equal(bestInsertion(depot, vans, z(3, 23.598, 58.545, 'east'), DEFAULT_CFG)?.driverId, 3);
  // A Ghubra stop has no van yet, so it claims the free van.
  assert.equal(bestInsertion(depot, vans, z(4, 23.594, 58.395, 'central'), DEFAULT_CFG)?.driverId, 2);
  // With no free van left, another territory's stop does not fit at all.
  assert.equal(bestInsertion(depot, [vans[0], vans[2]], z(5, 23.594, 58.395, 'central'), DEFAULT_CFG), null);
});

test('replan keeps each van inside one territory', () => {
  const zones = [['seeb', 23.67, 58.19], ['central', 23.594, 58.395], ['east', 23.605, 58.51]] as const;
  const s = Array.from({ length: 24 }, (_, i) => { const [zone, lat, lng] = zones[i % 3]; return { ...stop(i + 1, lat + (i % 4) * 0.003, lng + (i % 5) * 0.003, 5), zone }; });
  const vans = [1, 2, 3, 4].map((driverId) => ({ driverId, capEf: 1320, stops: [] }));
  const r = replan(depot, vans, s, DEFAULT_CFG);
  assert.equal(r.unassigned.length, 0);
  for (const route of r.routes) assert.ok(new Set(route.stops.map((x) => x.zone)).size <= 1, `van ${route.driverId} mixes territories`);
  assert.equal(r.routes.reduce((a, x) => a + x.stops.length, 0), 24);
});
