create extension if not exists "pgcrypto";

-- ── งานที่เปิดรับ ──────────────────────────────────────────
create table if not exists jobs (
  id            uuid primary key default gen_random_uuid(),
  title         text        not null,
  description   text        not null default '',
  price_satang  integer     not null default 0 check (price_satang >= 0),
  is_open       boolean     not null default true,
  slot_limit    integer     check (slot_limit is null or slot_limit > 0), -- null = ไม่จำกัด
  sort_order    integer     not null default 0,
  fields        jsonb       not null default '[]'::jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ── ออร์เดอร์ ─────────────────────────────────────────────
create table if not exists orders (
  id                 uuid primary key default gen_random_uuid(),
  code               text        not null unique,   -- รหัสงาน 6 หลัก เช่น 'K7M2QX'
  job_id             uuid        not null references jobs(id) on delete restrict,
  job_title_snapshot text        not null,          -- กันกรณีแอดมินแก้ชื่องานทีหลัง
  customer_name      text        not null,
  customer_name_norm text        not null,          -- lower + trim + ยุบช่องว่าง สำหรับค้นหา
  contact            text,                          -- ช่องทางติดต่อ (ไม่บังคับ)
  answers            jsonb       not null default '{}'::jsonb,  -- คำตอบที่ไม่ลับ
  secrets            jsonb       not null default '{}'::jsonb,  -- คำตอบที่ลับ (เข้ารหัสแล้ว)
  amount_satang      integer     not null check (amount_satang >= 0),
  status             text        not null default 'awaiting_payment'
                       check (status in ('awaiting_payment','queued','done','cancelled')),
  needs_review       boolean     not null default false, -- ตรวจสลิปอัตโนมัติไม่ได้ ต้องให้แอดมินดู
  slip_retry_after   timestamptz,                        -- SlipOK error 1010 (BBL/SCB delay) ห้ามยิงซ้ำก่อนเวลานี้
  customer_note      text,
  admin_note         text,
  paid_at            timestamptz,
  done_at            timestamptz,
  secrets_purged_at  timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists orders_name_idx    on orders (customer_name_norm);
create index if not exists orders_status_idx  on orders (status);
create index if not exists orders_created_idx on orders (created_at desc);

-- ── บันทึกการตรวจสลิป ──────────────────────────────────────
create table if not exists payments (
  id              uuid primary key default gen_random_uuid(),
  order_id        uuid        not null references orders(id) on delete cascade,
  attempt_no      integer     not null default 1,
  trans_ref       text unique,          -- unique = กันเอาสลิปใบเดิมมาใช้ซ้ำ
  amount_satang   integer,
  sender_name     text,
  receiver_name   text,
  trans_timestamp timestamptz,
  result          text        not null check (result in ('verified','rejected','error','retry_later')),
  slipok_code     integer,              -- error code ดิบจาก SlipOK (1000–1015)
  reject_reason   text,
  raw_response    jsonb,                -- เก็บ response ดิบทุกครั้ง ทั้งผ่านและไม่ผ่าน
  created_at      timestamptz not null default now()
);
create index if not exists payments_order_idx on payments (order_id);

-- ── log การเปิดดูข้อมูลลับ ─────────────────────────────────
create table if not exists secret_access_log (
  id         bigserial primary key,
  order_id   uuid not null references orders(id) on delete cascade,
  ip         text,
  user_agent text,
  created_at timestamptz not null default now()
);

-- ── การตั้งค่าเว็บ ────────────────────────────────────────
create table if not exists settings (
  key        text primary key,
  value      jsonb       not null,
  updated_at timestamptz not null default now()
);

insert into settings (key, value) values
  ('site_name',      '"รับทำงาน"'::jsonb),
  ('announcement',   '""'::jsonb),
  ('payee_name',     '""'::jsonb),
  ('contact_line',   '""'::jsonb)
on conflict do nothing;

alter table jobs              enable row level security;
alter table orders            enable row level security;
alter table payments          enable row level security;
alter table secret_access_log enable row level security;
alter table settings          enable row level security;
