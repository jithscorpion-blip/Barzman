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
