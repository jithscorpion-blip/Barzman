-- Barzman demo schema. Money is stored in baisa (1 OMR = 1000 baisa).
-- Wallet balance, bottle deposit and bottles-in-hand are kept as three separate ledgers.

create table if not exists areas (
  id            text primary key,
  name_en       text not null,
  name_ar       text not null,
  route_code    text not null,
  delivery_days int[] not null,          -- 0 = Sunday ... 6 = Saturday
  slots         text[] not null          -- e.g. {'09:00-12:00','16:00-19:00'}
);

create table if not exists products (
  id            text primary key,         -- short code, also the image key
  sku           text not null unique,
  name_en       text not null,
  name_ar       text not null,
  desc_en       text not null,
  desc_ar       text not null,
  category      text not null check (category in ('gallon','bottle','pack')),
  kind          text not null check (kind in ('returnable','disposable','standard')),
  pack_qty      int  not null default 1,
  price_baisa   int  not null,
  deposit_baisa int  not null default 0,  -- per returnable bottle, refundable
  subscribable  boolean not null default false,
  sort          int  not null default 0,
  active        boolean not null default true
);

create table if not exists customers (
  id            serial primary key,
  phone         text not null unique,
  name          text not null default '',
  lang          text not null default 'en',
  wallet_baisa  int  not null default 0,
  bottles_held  int  not null default 0,  -- returnable 18.9L bottles at the customer
  deposit_baisa int  not null default 0,  -- refundable deposit held for those bottles
  created_at    timestamptz not null default now()
);

create table if not exists addresses (
  id            serial primary key,
  customer_id   int not null references customers(id) on delete cascade,
  label         text not null default 'Home',
  area_id       text not null references areas(id),
  building      text not null default '',
  notes         text not null default '',
  is_default    boolean not null default true
);

create table if not exists sessions (
  token         text primary key,
  customer_id   int references customers(id) on delete cascade,
  role          text not null check (role in ('customer','admin')),
  created_at    timestamptz not null default now()
);

create table if not exists drivers (
  id            serial primary key,
  name          text not null,
  phone         text not null,
  van_no        text not null,
  route_code    text not null
);

create table if not exists subscriptions (
  id              serial primary key,
  customer_id     int not null references customers(id) on delete cascade,
  address_id      int not null references addresses(id),
  product_id      text not null references products(id),
  qty             int not null check (qty between 1 and 50),
  frequency       text not null check (frequency in ('weekly','biweekly','monthly')),
  delivery_day    int not null check (delivery_day between 0 and 6),
  slot            text not null,
  payment_method  text not null check (payment_method in ('wallet','card','cod')),
  card_last4      text,
  status          text not null default 'active' check (status in ('active','paused','cancelled')),
  next_date       date not null,
  created_at      timestamptz not null default now()
);

create table if not exists orders (
  id              serial primary key,
  number          text not null unique,
  customer_id     int not null references customers(id),
  address_id      int not null references addresses(id),
  subscription_id int references subscriptions(id),
  driver_id       int references drivers(id),
  channel         text not null default 'app' check (channel in ('app','web','backoffice','subscription')),
  status          text not null default 'placed'
                  check (status in ('placed','confirmed','loaded','out_for_delivery','delivered','cancelled','failed')),
  delivery_date   date not null,
  slot            text not null,
  payment_method  text not null check (payment_method in ('wallet','card','cod')),
  payment_status  text not null default 'pending' check (payment_status in ('pending','paid','refunded')),
  card_last4      text,
  goods_baisa     int not null,
  deposit_baisa   int not null default 0,
  total_baisa     int not null,
  empties_expected int not null default 0,
  empties_collected int,
  new_bottles     int not null default 0,
  created_at      timestamptz not null default now()
);

create table if not exists order_items (
  id          serial primary key,
  order_id    int not null references orders(id) on delete cascade,
  product_id  text not null references products(id),
  qty         int not null check (qty > 0),
  unit_baisa  int not null,
  line_baisa  int not null
);

create table if not exists order_events (
  id          serial primary key,
  order_id    int not null references orders(id) on delete cascade,
  status      text not null,
  note        text not null default '',
  at          timestamptz not null default now()
);

-- Wallet ledger: top-ups, payments, refunds (cash value only).
create table if not exists wallet_ledger (
  id            serial primary key,
  customer_id   int not null references customers(id) on delete cascade,
  kind          text not null check (kind in ('topup','payment','refund','adjustment')),
  amount_baisa  int not null,             -- + credit, - debit
  balance_after int not null,
  ref           text not null default '',
  at            timestamptz not null default now()
);

-- Bottle ledger: every change to bottles held and deposit held.
create table if not exists bottle_ledger (
  id             serial primary key,
  customer_id    int not null references customers(id) on delete cascade,
  order_id       int references orders(id),
  bottles_delta  int not null,
  deposit_delta  int not null,
  bottles_after  int not null,
  deposit_after  int not null,
  note           text not null default '',
  at             timestamptz not null default now()
);

create index if not exists orders_customer_idx on orders(customer_id, created_at desc);
create index if not exists orders_status_idx on orders(status, delivery_date);

-- v2: map-captured addresses
alter table areas add column if not exists lat double precision;
alter table areas add column if not exists lng double precision;
alter table addresses add column if not exists lat double precision;
alter table addresses add column if not exists lng double precision;
alter table addresses add column if not exists geo_text text not null default '';
alter table addresses add column if not exists archived boolean not null default false;

-- v3: areas can be switched off (kept for old orders)
alter table areas add column if not exists active boolean not null default true;

-- v3: customer master, warehouses and stock, editable slots, capacity planning
alter table customers add column if not exists code text;
alter table customers add column if not exists ctype text not null default 'home';
alter table customers add column if not exists status text not null default 'active';
alter table customers add column if not exists pay_terms text not null default 'prepaid';
alter table customers add column if not exists credit_limit_baisa int not null default 0;
alter table customers add column if not exists notes text not null default '';
alter table customers add column if not exists source text not null default 'app';
alter table customers add column if not exists ns_customer_id text;  -- empty until NetSuite integration
alter table customers drop constraint if exists customers_ctype_chk;
alter table customers add constraint customers_ctype_chk check (ctype in ('home','office','b2b'));
alter table customers drop constraint if exists customers_status_chk;
alter table customers add constraint customers_status_chk check (status in ('active','on_hold','closed'));
alter table customers drop constraint if exists customers_terms_chk;
alter table customers add constraint customers_terms_chk check (pay_terms in ('prepaid','cod','credit'));

-- Units per pallet. EF (equivalency factor) = base units per pallet / upp, so 1 pallet = base EF.
alter table products add column if not exists upp int not null default 165;

create table if not exists warehouses (
  id        text primary key,
  name_en   text not null,
  name_ar   text not null,
  lat       double precision not null,
  lng       double precision not null,
  active    boolean not null default true
);

create table if not exists stock (
  warehouse_id text not null references warehouses(id),
  product_id   text not null references products(id),
  on_hand      int  not null default 0,
  primary key (warehouse_id, product_id)
);

-- Every stock movement. Reserved stock is not a movement: it is open orders not yet loaded.
create table if not exists stock_ledger (
  id            serial primary key,
  warehouse_id  text not null references warehouses(id),
  product_id    text not null references products(id),
  qty_delta     int  not null,
  on_hand_after int  not null,
  kind          text not null check (kind in ('receipt','adjustment','damage','dispatch','return')),
  reason        text not null default '',
  order_id      int references orders(id),
  at            timestamptz not null default now()
);

create table if not exists slot_templates (
  id        text primary key,
  start_min int  not null check (start_min between 0 and 1440),
  end_min   int  not null check (end_min between 0 and 1440),
  active    boolean not null default true,
  sort      int  not null default 0,
  check (end_min > start_min)
);

create table if not exists settings (
  key   text primary key,
  value jsonb not null
);

alter table drivers add column if not exists warehouse_id text references warehouses(id);
alter table drivers add column if not exists pallets int not null default 8;
alter table drivers add column if not exists active boolean not null default true;

-- Roster exceptions: a driver is on duty for every active slot unless marked off here.
create table if not exists driver_off (
  day       date not null,
  driver_id int  not null references drivers(id) on delete cascade,
  slot_id   text not null,
  primary key (day, driver_id, slot_id)
);

alter table orders add column if not exists slot_id text;
alter table orders add column if not exists warehouse_id text references warehouses(id);
alter table orders add column if not exists ef numeric(10,3) not null default 0;
alter table orders add column if not exists service_min int not null default 15;
alter table orders add column if not exists stop_seq int;
alter table orders add column if not exists eta_min int;            -- planned arrival, minutes after midnight Oman time
alter table orders add column if not exists stock_dispatched boolean not null default false;
alter table subscriptions add column if not exists slot_id text;

-- A frozen run no longer re-plans or takes bookings; its load sheet is final.
create table if not exists plan_freeze (
  day          date not null,
  slot_id      text not null,
  warehouse_id text not null,
  frozen_at    timestamptz not null default now(),
  primary key (day, slot_id, warehouse_id)
);
create index if not exists orders_plan_idx on orders(delivery_date, slot_id, warehouse_id);

-- v4: territories. Each area belongs to one territory; a van serves one territory per day, either
-- the one it is pinned to or (unpinned) the territory of its first stop.
create table if not exists territories (
  id      text primary key,
  name_en text not null,
  name_ar text not null,
  sort    int  not null default 0
);
alter table areas add column if not exists territory_id text references territories(id);
alter table drivers add column if not exists territory_id text references territories(id);

-- v5: delivery fee, promotions and bundles
alter table products drop constraint if exists products_category_check;
alter table products add constraint products_category_check check (category in ('gallon','bottle','pack','bundle'));
-- A bundle is sold as one item and ships as bundle_qty units of bundle_of (stock is kept on bundle_of).
alter table products add column if not exists bundle_of text references products(id);
alter table products add column if not exists bundle_qty int;
alter table products drop constraint if exists products_bundle_chk;
alter table products add constraint products_bundle_chk check ((bundle_of is null and bundle_qty is null) or (bundle_of is not null and bundle_qty between 2 and 100));

-- Buy buy_qty of product_id, get free_qty of free_product_id (null = same product) free.
create table if not exists promotions (
  id              serial primary key,
  name_en         text not null,
  name_ar         text not null,
  product_id      text not null references products(id),
  buy_qty         int  not null check (buy_qty between 1 and 100),
  free_qty        int  not null check (free_qty between 1 and 100),
  free_product_id text references products(id),
  active          boolean not null default true,
  starts_on       date,
  ends_on         date
);

alter table orders add column if not exists delivery_fee_baisa int not null default 0;
alter table order_items add column if not exists is_free boolean not null default false;
alter table order_items add column if not exists promo_id int references promotions(id);
alter table order_items add column if not exists stock_product_id text references products(id);
alter table order_items add column if not exists stock_qty int;
update order_items set stock_product_id = product_id, stock_qty = qty where stock_product_id is null;

-- v6: customer help requests ("report a problem"). Topic from a fixed list, note optional except for "other".
create table if not exists support_tickets (
  id              serial primary key,
  number          text unique,
  customer_id     int  not null references customers(id),
  order_id        int  references orders(id),
  topic           text not null,
  note            text not null default '',
  status          text not null default 'open' check (status in ('open','in_progress','resolved')),
  resolution_note text not null default '',
  created_at      timestamptz not null default now(),
  resolved_at     timestamptz
);
create index if not exists support_status_idx on support_tickets(status, created_at);

-- v7: driver app. The driver's phone is the tracking source.
alter table sessions drop constraint if exists sessions_role_check;
alter table sessions add constraint sessions_role_check check (role in ('customer','admin','driver'));
alter table sessions add column if not exists driver_id int references drivers(id) on delete cascade;
alter table drivers add column if not exists pin text not null default '1234';     -- demo PIN
alter table drivers add column if not exists last_lat double precision;
alter table drivers add column if not exists last_lng double precision;
alter table drivers add column if not exists last_speed double precision;          -- m/s from the phone
alter table drivers add column if not exists last_at timestamptz;

create table if not exists driver_positions (
  id        bigserial primary key,
  driver_id int not null references drivers(id) on delete cascade,
  at        timestamptz not null default now(),
  lat       double precision not null,
  lng       double precision not null,
  speed     double precision,
  accuracy  double precision
);
create index if not exists driver_positions_idx on driver_positions(driver_id, at desc);

-- One row per driver and working day: load check, route start, blind cash day close.
create table if not exists driver_days (
  day                 date not null,
  driver_id           int  not null references drivers(id) on delete cascade,
  load_checked_at     timestamptz,
  load_check          jsonb,             -- [{productId, expected, counted}]
  load_mismatch       boolean not null default false,
  started_at          timestamptz,
  closed_at           timestamptz,
  cash_declared_baisa int,               -- what the driver counted (entered blind)
  cash_expected_baisa int,               -- sum of cash recorded at the stops
  empties_returned    int,
  primary key (day, driver_id)
);

alter table orders add column if not exists pod_kind text not null default 'none';
alter table orders drop constraint if exists orders_pod_chk;
alter table orders add constraint orders_pod_chk check (pod_kind in ('none','photo','signature'));
alter table orders add column if not exists pod_data text;                  -- small JPEG data URL or SVG signature path
alter table orders add column if not exists cash_collected_baisa int;
alter table orders add column if not exists partial boolean not null default false;
alter table orders add column if not exists arrived_at timestamptz;
alter table order_items add column if not exists delivered_qty int;
