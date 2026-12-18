import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { pool, q, tx } from './db.ts';

const here = dirname(fileURLToPath(import.meta.url));
const DEMO_PRICE = 1000; // OMR 1.000 for every product in the demo
const DEMO_DEPOSIT = 1000; // OMR 1.000 refundable deposit per returnable bottle

export const areas = [
  { id: 'khuwair', lat: 23.588, lng: 58.428, en: 'Al Khuwair', ar: 'الخوير', route: 'MCT-01', days: [0, 3], slots: ['09:00-12:00', '16:00-19:00'] },
  { id: 'qurum', lat: 23.614, lng: 58.478, en: 'Qurum', ar: 'القرم', route: 'MCT-01', days: [0, 3], slots: ['09:00-12:00', '16:00-19:00'] },
  { id: 'ghubra', lat: 23.594, lng: 58.395, en: 'Al Ghubra', ar: 'الغبرة', route: 'MCT-02', days: [1, 4], slots: ['09:00-12:00', '16:00-19:00'] },
  { id: 'bausher', lat: 23.56, lng: 58.405, en: 'Bausher', ar: 'بوشر', route: 'MCT-02', days: [1, 4], slots: ['09:00-12:00', '16:00-19:00'] },
  { id: 'maabilah', lat: 23.6450, lng: 58.1250, en: 'Al Maabilah', ar: 'المعبيلة', route: 'MCT-03', days: [2, 5], slots: ['09:00-12:00', '16:00-19:00'] },
  { id: 'mawaleh', lat: 23.585, lng: 58.27, en: 'Al Mawaleh', ar: 'الموالح', route: 'MCT-03', days: [2, 5], slots: ['09:00-12:00', '16:00-19:00'] },
  { id: 'seeb', lat: 23.67, lng: 58.19, en: 'Seeb', ar: 'السيب', route: 'MCT-03', days: [2, 5], slots: ['09:00-12:00', '16:00-19:00'] },
  { id: 'ruwi', lat: 23.598, lng: 58.545, en: 'Ruwi', ar: 'روي', route: 'MCT-04', days: [0, 2, 4], slots: ['08:00-11:00', '15:00-18:00'] },
  { id: 'barka', lat: 23.68, lng: 57.88, en: 'Barka', ar: 'بركاء', route: 'BAT-01', days: [1, 5], slots: ['09:00-13:00'] },
];

export const products = [
  {
    id: 'r189', upp: 32, sku: 'BZ-189-RET', category: 'gallon', kind: 'returnable', pack: 1, sub: true, deposit: DEMO_DEPOSIT,
    en: '5 Gallon (18.9L)', ar: '٥ جالون (١٨٫٩ لتر)',
    den: 'Returnable bottle. Refundable deposit on your first bottle, then swap empties with the driver.',
    dar: 'قارورة قابلة للإرجاع. تأمين مسترد على أول قارورة، ثم استبدل الفارغة مع السائق.',
  },
  {
    id: 'd189', upp: 32, sku: 'BZ-189-DIS', category: 'gallon', kind: 'disposable', pack: 1, sub: true, deposit: 0,
    en: '5 Gallon (18.9L) Disposable', ar: '٥ جالون (١٨٫٩ لتر) للاستخدام مرة واحدة',
    den: 'One-way bottle. No deposit, nothing to return. Lightweight and recyclable.',
    dar: 'قارورة لمرة واحدة. بدون تأمين ولا حاجة للإرجاع. خفيفة وقابلة لإعادة التدوير.',
  },
  {
    id: 'b12', upp: 60, sku: 'BZ-12L', category: 'bottle', kind: 'standard', pack: 1, sub: false, deposit: 0,
    en: '12L bottle', ar: 'قارورة ١٢ لتر', den: 'Single bottle with handle.', dar: 'قارورة واحدة بمقبض.',
  },
  {
    id: 'p15', upp: 110, sku: 'BZ-1500x6', category: 'pack', kind: 'standard', pack: 6, sub: false, deposit: 0,
    en: '1.5L bottles', ar: 'قوارير ١٫٥ لتر', den: 'Pack of 6.', dar: 'عبوة من ٦.',
  },
  {
    id: 'p10', upp: 84, sku: 'BZ-1000x12', category: 'pack', kind: 'standard', pack: 12, sub: false, deposit: 0,
    en: '1.0L bottles', ar: 'قوارير ١ لتر', den: 'Pack of 12.', dar: 'عبوة من ١٢.',
  },
  {
    id: 'p05', upp: 98, sku: 'BZ-500x24', category: 'pack', kind: 'standard', pack: 24, sub: false, deposit: 0,
    en: '500ml bottles', ar: 'قوارير ٥٠٠ مل', den: 'Pack of 24.', dar: 'عبوة من ٢٤.',
  },
  {
    id: 'p025', upp: 132, sku: 'BZ-250x30', category: 'pack', kind: 'standard', pack: 30, sub: false, deposit: 0,
    en: '250ml bottles', ar: 'قوارير ٢٥٠ مل', den: 'Pack of 30.', dar: 'عبوة من ٣٠.',
  },
];

// Territories along the coast road, west to east. A van stays inside one territory for the day.
export const TERRITORIES = [
  { id: 'barka', en: 'Barka', ar: 'بركاء', areas: ['barka'] },
  { id: 'seeb', en: 'Seeb and Al Mawaleh', ar: 'السيب والموالح', areas: ['maabilah', 'seeb', 'mawaleh'] },
  { id: 'central', en: 'Al Ghubra, Bausher and Al Khuwair', ar: 'الغبرة وبوشر والخوير', areas: ['ghubra', 'bausher', 'khuwair'] },
  { id: 'east', en: 'Qurum and Ruwi', ar: 'القرم وروي', areas: ['qurum', 'ruwi'] },
];

export const WAREHOUSE = { id: 'rumais', en: 'Rumais warehouse', ar: 'مستودع الرميس', lat: 23.680015, lng: 58.034456 };

// Opening stock. 250ml is deliberately out of stock and 12L low, to show stock-out blocking.
const OPENING_STOCK: Record<string, number> = { r189: 600, d189: 400, b12: 6, p15: 300, p10: 300, p05: 300, p025: 0 };

export const SLOTS = [
  { id: 's1', start: 8 * 60, end: 12 * 60 },
  { id: 's2', start: 12 * 60, end: 16 * 60 },
  { id: 's3', start: 16 * 60, end: 20 * 60 },
];

export const DEFAULT_SETTINGS: Record<string, number> = {
  baseUpp: 165, // EF base: units of the base product per pallet
  serviceMin: 15, serviceMax: 20,
  truckFactor: 1.15, // road-matrix minutes x this for a loaded truck
  roadFactor: 1.35, urbanKmh: 30, highwayKmh: 80, urbanKm: 10, // local legs and fallback
  maxShiftMin: 600, // driver's day, warehouse to warehouse
  horizonDays: 7, cutoffMin: 120, fewLeft: 3,
  deliveryFeeBaisa: 1000, // VAT-inclusive, charged below the free-delivery threshold
  freeDeliveryFromBaisa: 10000, // paid goods (VAT-inclusive, deposit excluded) from OMR 10.000 ship free
};

// Demo bundle and promotions; editable in the back office (seeded once).
export const BUNDLES = [
  { id: 'r189x10', sku: 'BZ-189-RET-10', bundleOf: 'r189', qty: 10, price: 10000, en: '5 Gallon (18.9L) 10-pack', ar: 'عبوة ١٠ × ٥ جالون (١٨٫٩ لتر)' },
];
export const PROMOTIONS = [
  { en: 'Buy 10 get 1 free', ar: 'اشترِ ١٠ واحصل على ١ مجاناً', product: 'r189', buy: 10, free: 1, freeProduct: 'r189' },
  { en: '10-pack + 1 free bottle', ar: 'عبوة ١٠ + قارورة مجانية', product: 'r189x10', buy: 1, free: 1, freeProduct: 'r189' },
];

const drivers = [
  { name: 'Salim (demo)', phone: '+968 9000 1001', van: 'VAN-01', route: 'MCT-01' },
  { name: 'Imran (demo)', phone: '+968 9000 1002', van: 'VAN-02', route: 'MCT-02' },
  { name: 'Hamed (demo)', phone: '+968 9000 1003', van: 'VAN-03', route: 'MCT-03' },
  { name: 'Faisal (demo)', phone: '+968 9000 1004', van: 'VAN-04', route: 'MCT-04' },
  { name: 'Yousuf (demo)', phone: '+968 9000 1005', van: 'VAN-05', route: 'BAT-01' },
  { name: 'Nasser (demo)', phone: '+968 9000 1006', van: 'VAN-06', route: 'SOH-01' },
];

export const DEMO_PHONE = '+96890000001';

export async function migrate() {
  await pool.query(readFileSync(join(here, '..', 'sql', 'schema.sql'), 'utf8'));
}

export async function seed(reset = false) {
  if (reset) {
    await pool.query(`drop table if exists driver_positions, driver_days, support_tickets, promotions, territories, plan_freeze, driver_off, settings, slot_templates, stock_ledger, stock, bottle_ledger, wallet_ledger, order_events, order_items, orders,
      subscriptions, drivers, warehouses, sessions, addresses, customers, products, areas cascade`);
  }
  await migrate();
  await tx(async (c) => {
    for (const a of areas) {
      await c.query(
        `insert into areas (id,name_en,name_ar,route_code,delivery_days,slots,lat,lng) values ($1,$2,$3,$4,$5,$6,$7,$8)
         on conflict (id) do update set name_en=$2,name_ar=$3,route_code=$4,delivery_days=$5,slots=$6,lat=$7,lng=$8`,
        [a.id, a.en, a.ar, a.route, a.days, a.slots, a.lat, a.lng],
      );
    }
    let tSort = 0;
    for (const t of TERRITORIES) {
      await c.query(`insert into territories (id,name_en,name_ar,sort) values ($1,$2,$3,$4) on conflict (id) do nothing`, [t.id, t.en, t.ar, tSort++]);
      // Area-to-territory is editable in the back office, so only fill it where it is still empty.
      await c.query('update areas set territory_id=$1 where id = any($2) and territory_id is null', [t.id, t.areas]);
    }
    let sort = 0;
    for (const p of products) {
      await c.query(
        `insert into products (id,sku,name_en,name_ar,desc_en,desc_ar,category,kind,pack_qty,price_baisa,deposit_baisa,subscribable,sort,upp)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         on conflict (id) do update set sku=$2,name_en=$3,name_ar=$4,desc_en=$5,desc_ar=$6,category=$7,kind=$8,
           pack_qty=$9,price_baisa=$10,deposit_baisa=$11,subscribable=$12,sort=$13,upp=$14`,
        [p.id, p.sku, p.en, p.ar, p.den, p.dar, p.category, p.kind, p.pack, DEMO_PRICE, p.deposit, p.sub, sort++, p.upp],
      );
    }
    for (const b of BUNDLES) {
      const base = products.find((p) => p.id === b.bundleOf)!;
      await c.query(
        `insert into products (id,sku,name_en,name_ar,desc_en,desc_ar,category,kind,pack_qty,price_baisa,deposit_baisa,subscribable,sort,upp,bundle_of,bundle_qty)
         values ($1,$2,$3,$4,$5,$6,'bundle',$7,1,$8,0,false,$9,$10,$11,$12) on conflict (id) do nothing`,
        [b.id, b.sku, b.en, b.ar, `${b.qty} x ${base.en}.`, `${b.qty} × ${base.ar}.`, base.kind, b.price, sort++, base.upp, b.bundleOf, b.qty],
      );
    }
    if (!(await q(c, 'select 1 from promotions limit 1')).length) {
      for (const p of PROMOTIONS) {
        await c.query('insert into promotions (name_en,name_ar,product_id,buy_qty,free_qty,free_product_id) values ($1,$2,$3,$4,$5,$6)',
          [p.en, p.ar, p.product, p.buy, p.free, p.freeProduct]);
      }
    }
    // The warehouse pin is editable in the back office, so only insert it once.
    await c.query(`insert into warehouses (id,name_en,name_ar,lat,lng) values ($1,$2,$3,$4,$5) on conflict (id) do nothing`,
      [WAREHOUSE.id, WAREHOUSE.en, WAREHOUSE.ar, WAREHOUSE.lat, WAREHOUSE.lng]);
    for (const p of products) {
      const r = await q(c, `insert into stock (warehouse_id,product_id,on_hand) values ($1,$2,$3) on conflict do nothing returning on_hand`,
        [WAREHOUSE.id, p.id, OPENING_STOCK[p.id] ?? 0]);
      if (r.length && r[0].on_hand > 0) {
        await c.query(`insert into stock_ledger (warehouse_id,product_id,qty_delta,on_hand_after,kind,reason) values ($1,$2,$3,$3,'receipt','Opening demo stock')`,
          [WAREHOUSE.id, p.id, r[0].on_hand]);
      }
    }
    let sortSlot = 0;
    for (const sl of SLOTS) {
      await c.query(`insert into slot_templates (id,start_min,end_min,sort) values ($1,$2,$3,$4) on conflict (id) do nothing`, [sl.id, sl.start, sl.end, sortSlot++]);
    }
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
      await c.query(`insert into settings (key,value) values ($1,$2) on conflict (key) do nothing`, [k, JSON.stringify(v)]);
    }
    const haveDrivers = await q(c, 'select 1 from drivers limit 1');
    if (!haveDrivers.length) {
      for (const d of drivers) {
        await c.query('insert into drivers (name,phone,van_no,route_code) values ($1,$2,$3,$4)', [d.name, d.phone, d.van, d.route]);
      }
    } else {
      for (const d of drivers) await c.query('update drivers set van_no=$1 where route_code=$2', [d.van, d.route]);
    }
    await c.query('update drivers set warehouse_id=$1 where warehouse_id is null', [WAREHOUSE.id]);
    // Service area is Barka to Muscat only. Areas no longer served stay for old orders but are inactive.
    await c.query('update areas set active = (id = any($1))', [areas.map((a) => a.id)]);
    const demo = await q(c, 'select id from customers where phone=$1', [DEMO_PHONE]);
    if (!demo.length) {
      const [cu] = await q(c,
        `insert into customers (phone,name,wallet_baisa,bottles_held,deposit_baisa) values ($1,'Ahmed',5000,6,6000) returning id`,
        [DEMO_PHONE]);
      await c.query(`insert into addresses (customer_id,label,area_id,building,notes,lat,lng,geo_text) values ($1,'Home','khuwair','Building 12, Way 3021','Flat 4, 2nd floor',23.5893,58.4262,'Way 3021, Al Khuwair, Muscat')`, [cu.id]);
      await c.query(`insert into wallet_ledger (customer_id,kind,amount_baisa,balance_after,ref) values ($1,'topup',5000,5000,'Opening demo balance')`, [cu.id]);
      await c.query(`insert into bottle_ledger (customer_id,bottles_delta,deposit_delta,bottles_after,deposit_after,note) values ($1,6,6000,6,6000,'Opening demo balance')`, [cu.id]);
    }
    await c.query(`update customers set code = 'BRZ-C-' || lpad(id::text, 6, '0') where code is null`);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  seed(process.argv.includes('--reset'))
    .then(() => { console.log('Database ready'); return pool.end(); })
    .catch((e) => { console.error(e); process.exit(1); });
}
