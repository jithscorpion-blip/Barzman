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
  { id: 'sohar', lat: 24.347, lng: 56.709, en: 'Sohar', ar: 'صحار', route: 'SOH-01', days: [0, 3], slots: ['09:00-13:00', '16:00-19:00'] },
];

export const products = [
  {
    id: 'r189', sku: 'BZ-189-RET', category: 'gallon', kind: 'returnable', pack: 1, sub: true, deposit: DEMO_DEPOSIT,
    en: '18.9L returnable', ar: '١٨٫٩ لتر قابلة للإرجاع',
    den: '5 gallon. Refundable deposit on your first bottle, then swap empties with the driver.',
    dar: '٥ جالون. تأمين مسترد على أول قارورة، ثم استبدل الفارغة مع السائق.',
  },
  {
    id: 'd189', sku: 'BZ-189-DIS', category: 'gallon', kind: 'disposable', pack: 1, sub: true, deposit: 0,
    en: '18.9L disposable', ar: '١٨٫٩ لتر للاستخدام مرة واحدة',
    den: '5 gallon. No deposit, nothing to return. Lightweight and recyclable.',
    dar: '٥ جالون. بدون تأمين ولا حاجة للإرجاع. خفيفة وقابلة لإعادة التدوير.',
  },
  {
    id: 'b12', sku: 'BZ-12L', category: 'bottle', kind: 'standard', pack: 1, sub: false, deposit: 0,
    en: '12L bottle', ar: 'قارورة ١٢ لتر', den: 'Single bottle with handle.', dar: 'قارورة واحدة بمقبض.',
  },
  {
    id: 'p15', sku: 'BZ-1500x6', category: 'pack', kind: 'standard', pack: 6, sub: false, deposit: 0,
    en: '1.5L bottles', ar: 'قوارير ١٫٥ لتر', den: 'Pack of 6.', dar: 'عبوة من ٦.',
  },
  {
    id: 'p10', sku: 'BZ-1000x12', category: 'pack', kind: 'standard', pack: 12, sub: false, deposit: 0,
    en: '1.0L bottles', ar: 'قوارير ١ لتر', den: 'Pack of 12.', dar: 'عبوة من ١٢.',
  },
  {
    id: 'p05', sku: 'BZ-500x24', category: 'pack', kind: 'standard', pack: 24, sub: false, deposit: 0,
    en: '500ml bottles', ar: 'قوارير ٥٠٠ مل', den: 'Pack of 24.', dar: 'عبوة من ٢٤.',
  },
  {
    id: 'p025', sku: 'BZ-250x30', category: 'pack', kind: 'standard', pack: 30, sub: false, deposit: 0,
    en: '250ml bottles', ar: 'قوارير ٢٥٠ مل', den: 'Pack of 30.', dar: 'عبوة من ٣٠.',
  },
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
    await pool.query(`drop table if exists bottle_ledger, wallet_ledger, order_events, order_items, orders,
      subscriptions, drivers, sessions, addresses, customers, products, areas cascade`);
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
    let sort = 0;
    for (const p of products) {
      await c.query(
        `insert into products (id,sku,name_en,name_ar,desc_en,desc_ar,category,kind,pack_qty,price_baisa,deposit_baisa,subscribable,sort)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         on conflict (id) do update set sku=$2,name_en=$3,name_ar=$4,desc_en=$5,desc_ar=$6,category=$7,kind=$8,
           pack_qty=$9,price_baisa=$10,deposit_baisa=$11,subscribable=$12,sort=$13`,
        [p.id, p.sku, p.en, p.ar, p.den, p.dar, p.category, p.kind, p.pack, DEMO_PRICE, p.deposit, p.sub, sort++],
      );
    }
    const haveDrivers = await q(c, 'select 1 from drivers limit 1');
    if (!haveDrivers.length) {
      for (const d of drivers) {
        await c.query('insert into drivers (name,phone,van_no,route_code) values ($1,$2,$3,$4)', [d.name, d.phone, d.van, d.route]);
      }
    } else {
      for (const d of drivers) await c.query('update drivers set van_no=$1 where route_code=$2', [d.van, d.route]);
    }
    const demo = await q(c, 'select id from customers where phone=$1', [DEMO_PHONE]);
    if (!demo.length) {
      const [cu] = await q(c,
        `insert into customers (phone,name,wallet_baisa,bottles_held,deposit_baisa) values ($1,'Ahmed',5000,6,6000) returning id`,
        [DEMO_PHONE]);
      await c.query(`insert into addresses (customer_id,label,area_id,building,notes,lat,lng,geo_text) values ($1,'Home','khuwair','Building 12, Way 3021','Flat 4, 2nd floor',23.5893,58.4262,'Way 3021, Al Khuwair, Muscat')`, [cu.id]);
      await c.query(`insert into wallet_ledger (customer_id,kind,amount_baisa,balance_after,ref) values ($1,'topup',5000,5000,'Opening demo balance')`, [cu.id]);
      await c.query(`insert into bottle_ledger (customer_id,bottles_delta,deposit_delta,bottles_after,deposit_after,note) values ($1,6,6000,6,6000,'Opening demo balance')`, [cu.id]);
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  seed(process.argv.includes('--reset'))
    .then(() => { console.log('Database ready'); return pool.end(); })
    .catch((e) => { console.error(e); process.exit(1); });
}
