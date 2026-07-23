# SPEC — เว็บรับทำงาน (Work Order Web)

> เอกสารนี้เขียนสำหรับให้ Claude Code อ่านแล้วสร้างโปรเจกต์ได้ทันที
> ทุกอย่างที่ระบุใน `MUST` คือข้อบังคับ ห้ามข้าม ส่วน `SHOULD` ปรับได้ถ้ามีเหตุผลดีกว่า
> ภาษาใน UI ทั้งหมด = ภาษาไทย โค้ด/ตัวแปร/คอมเมนต์ = อังกฤษ

---

## 0. TL;DR

เว็บสำหรับ **เปิดรับงานและรับเงิน** ขนาดเล็ก (ผู้ใช้ ~60 คน) แบ่งเป็น 2 ฝั่ง

| ฝั่ง | ใครใช้ | ทำอะไร |
|---|---|---|
| หน้าหลัก (public) | ลูกค้า | ดูงานที่เปิดรับ → กรอกฟอร์ม → สแกน QR จ่ายเงิน → อัปสลิป → เช็คสถานะ |
| หน้าแอดมิน (private) | เจ้าของเว็บคนเดียว | เพิ่ม/แก้งาน + กำหนดราคา + ออกแบบช่องกรอกเอง, ดูคนที่สั่ง, ดูข้อมูลที่กรอก, ติ๊กว่าเสร็จ |

**สถานะงานมี 3 ขั้น:** `รอจ่าย` → `รอทำ` → `เสร็จ` (มี `ยกเลิก` เป็นสถานะพิเศษ)

**Stack:** FastAPI (Python 3.11) + React 18 + TypeScript (Vite) + Supabase Postgres
**Deploy:** Hugging Face Spaces (Docker SDK, port 7860) — container เดียว FastAPI เสิร์ฟทั้ง API และไฟล์ static ของ React
**จ่ายเงิน:** PromptPay QR สร้างเอง + ตรวจสลิปอัตโนมัติผ่าน SlipOK API (แพ็กฟรี 100 สลิป/เดือน)

---

## 1. ข้อกำหนดหลัก (Requirements)

### 1.1 หน้าแอดมิน
- **R1** อยู่ที่ path ลับ อ่านจาก env `ADMIN_PATH_SLUG` เช่น `/c/8f3ka9` — ห้ามมีลิงก์ไปหน้านี้จากหน้าหลักเด็ดขาด ห้ามอยู่ใน sitemap ตอบ header `X-Robots-Tag: noindex, nofollow`
- **R2** เข้าด้วยรหัสผ่านเดียว (ไม่มีระบบ user) → ได้ JWT เก็บใน httpOnly cookie
- **R3** เพิ่ม/แก้/ลบ/ปิด-เปิด "งานที่รับ" ได้ แต่ละงานมี: ชื่อ, คำอธิบาย, **ราคา (บาท)**, จำนวนที่รับได้ (slot), สถานะเปิด/ปิด
- **R4** **Field Builder** — แต่ละงานกำหนดช่องกรอกเองได้ไม่เหมือนกัน (เพิ่ม/ลบ/เรียงลำดับ/เลือกชนิด/บังคับกรอกไหม)
- **R5** เห็นรายการคนที่สั่งงานเข้ามาทั้งหมด กรองตามงาน/สถานะ/ชื่อได้
- **R6** กดดูรายละเอียดออร์เดอร์แล้วเห็นข้อมูลที่ลูกค้ากรอกครบ **รวมถึงรหัสผ่านที่ถอดรหัสแล้ว**
- **R7** ติ๊กเปลี่ยนสถานะงาน → สะท้อนไปหน้าหลักทันที
- **R8** เห็นสรุป: จำนวนออร์เดอร์แต่ละสถานะ, ยอดเงินที่ได้รับแล้ว, งานไหนมีคนสั่งกี่คน
- **R9** export CSV ได้

### 1.2 หน้าหลัก
- **R10** แสดงรายการงานที่ `is_open = true` เป็นการ์ด พร้อมราคาชัดเจน และจำนวนที่เหลือ
- **R11** กดเลือกงาน → ฟอร์มถูก render จาก field schema ของงานนั้นแบบไดนามิก
- **R12** ส่งฟอร์มแล้วได้ **รหัสงาน 6 หลัก** + หน้าใบสั่งงานที่มี **QR PromptPay ล็อกยอดไว้แล้ว**
- **R13** อัปสลิปในหน้าเดียวกัน → ระบบตรวจอัตโนมัติ → ผ่านแล้วสถานะเปลี่ยนเป็น `รอทำ` เอง
- **R14** หน้า `/status` แสดง **ตาราง** งานทั้งหมด + ช่องค้นหาด้วยชื่อ
- **R15** ห้ามหน้าสาธารณะแสดงคำตอบในฟอร์ม / อีเมล / รหัสผ่าน ของใครทั้งสิ้น ไม่ว่ากรณีใด

### 1.3 ไม่ทำ (Out of scope)
- ไม่มีระบบสมัครสมาชิก/ล็อกอินฝั่งลูกค้า
- ไม่มีการอัปโหลดไฟล์แนบโจทย์ (อัปได้เฉพาะรูปสลิป)
- ไม่มีระบบแจ้งเตือนอีเมล/LINE ในเวอร์ชันแรก (ออกแบบให้เติมได้ทีหลัง)

---

## 2. Tech stack และโครงสร้างโปรเจกต์

### 2.1 Stack
```
Backend   FastAPI 0.115+, Python 3.11, SQLAlchemy 2.0 (async) + asyncpg, Pydantic v2
DB        Supabase Postgres (ต่อตรงผ่าน connection string ไม่ใช้ supabase-js)
Frontend  React 18 + TypeScript + Vite, React Router 6, TanStack Query 5
Styling   Tailwind CSS + CSS variables (ตาม token ในข้อ 9)
Deploy    Docker → Hugging Face Spaces (app_port 7860)
```

**MUST — ห้ามให้ frontend ต่อ Supabase โดยตรง** ทุก query ผ่าน FastAPI เท่านั้น
เพราะ service key ต้องไม่หลุดไปฝั่ง browser

### 2.2 โครงสร้างไฟล์
```
work-order-web/
├─ backend/
│  ├─ app/
│  │  ├─ main.py                 # สร้าง app, mount static, SPA fallback
│  │  ├─ config.py               # Pydantic Settings อ่าน env ทั้งหมด
│  │  ├─ db.py                   # async engine + session dependency
│  │  ├─ models.py               # SQLAlchemy models
│  │  ├─ schemas.py              # Pydantic request/response
│  │  ├─ security.py             # JWT, password hash, AES-GCM encrypt/decrypt
│  │  ├─ deps.py                 # require_admin, rate limiter
│  │  ├─ routers/
│  │  │  ├─ public.py            # /api/jobs, /api/board, /api/settings/public
│  │  │  ├─ orders.py            # /api/orders ...
│  │  │  ├─ admin_auth.py
│  │  │  ├─ admin_jobs.py
│  │  │  ├─ admin_orders.py
│  │  │  └─ admin_settings.py
│  │  ├─ services/
│  │  │  ├─ promptpay.py         # สร้าง payload + PNG
│  │  │  ├─ slipok.py            # เรียก SlipOK API + ตีความผลลัพธ์
│  │  │  ├─ fields.py            # validate คำตอบตาม field schema
│  │  │  ├─ codes.py             # สุ่มรหัสงาน 6 หลัก
│  │  │  └─ purge.py             # ลบข้อมูลลับที่หมดอายุ
│  │  └─ static/                 # build ของ frontend ถูก copy มาที่นี่ (gitignore)
│  ├─ migrations/001_init.sql
│  └─ requirements.txt
├─ frontend/
│  ├─ src/
│  │  ├─ main.tsx
│  │  ├─ App.tsx                 # routes
│  │  ├─ api/client.ts           # fetch wrapper + type
│  │  ├─ lib/format.ts           # formatBaht, formatThaiDate
│  │  ├─ components/
│  │  │  ├─ JobCard.tsx
│  │  │  ├─ DynamicForm.tsx      # render ฟอร์มจาก field schema
│  │  │  ├─ FieldBuilder.tsx     # ฝั่ง admin
│  │  │  ├─ StatusPill.tsx
│  │  │  ├─ OrderTicket.tsx      # การ์ดใบสั่งงาน (signature element)
│  │  │  ├─ SlipUploader.tsx
│  │  │  └─ DataTable.tsx
│  │  ├─ pages/
│  │  │  ├─ Home.tsx
│  │  │  ├─ JobOrder.tsx         # /job/:id
│  │  │  ├─ OrderDetail.tsx      # /o/:code
│  │  │  ├─ StatusBoard.tsx      # /status
│  │  │  └─ admin/
│  │  │     ├─ Login.tsx
│  │  │     ├─ Dashboard.tsx
│  │  │     ├─ JobsAdmin.tsx
│  │  │     ├─ OrdersAdmin.tsx
│  │  │     ├─ OrderDetailAdmin.tsx
│  │  │     └─ SettingsAdmin.tsx
│  │  └─ styles/tokens.css
│  ├─ vite.config.ts             # proxy /api → localhost:8000 ตอน dev
│  └─ package.json
├─ Dockerfile
├─ .env.example
├─ README.md                     # ต้องมี HF front-matter (ดูข้อ 10)
└─ SPEC.md
```

---

## 3. Data model

### 3.1 หลักการ
- **MUST** เก็บเงินเป็น **สตางค์ (integer)** ชื่อคอลัมน์ลงท้าย `_satang` ห้ามใช้ float กับเงินเด็ดขาด
- **MUST** เวลาทุกคอลัมน์เป็น `timestamptz` เก็บ UTC แปลงเป็น `Asia/Bangkok` ตอนแสดงผลเท่านั้น
- **MUST** เปิด RLS ทุกตารางแล้วไม่ต้องสร้าง policy ใด ๆ (backend ใช้ service role ซึ่ง bypass RLS อยู่แล้ว) — เป็นการกันพลาดถ้ามีคนเผลอเอา anon key ไปใช้

### 3.2 SQL (`migrations/001_init.sql`)

```sql
create extension if not exists "pgcrypto";

-- ── งานที่เปิดรับ ──────────────────────────────────────────
create table jobs (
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
create table orders (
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
create index orders_name_idx    on orders (customer_name_norm);
create index orders_status_idx  on orders (status);
create index orders_created_idx on orders (created_at desc);

-- ── บันทึกการตรวจสลิป ──────────────────────────────────────
create table payments (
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
create index payments_order_idx on payments (order_id);

-- ── log การเปิดดูข้อมูลลับ ─────────────────────────────────
create table secret_access_log (
  id         bigserial primary key,
  order_id   uuid not null references orders(id) on delete cascade,
  ip         text,
  user_agent text,
  created_at timestamptz not null default now()
);

-- ── การตั้งค่าเว็บ ────────────────────────────────────────
create table settings (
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
```

### 3.3 Field schema (`jobs.fields`)

array ของ object แบบนี้:

```json
[
  {
    "key": "school_email",
    "label": "อีเมลโรงเรียน",
    "type": "email",
    "required": true,
    "secret": false,
    "placeholder": "student@example.ac.th",
    "help": "อีเมลที่ใช้เข้าระบบ",
    "options": [],
    "max_length": 200
  },
  {
    "key": "school_password",
    "label": "รหัสผ่าน",
    "type": "password",
    "required": true,
    "secret": true,
    "help": "ระบบเข้ารหัสก่อนบันทึก และลบทิ้งอัตโนมัติหลังงานเสร็จ",
    "max_length": 128
  }
]
```

**ชนิดที่รองรับ:** `text` `textarea` `email` `password` `number` `tel` `url` `date` `select` `checkbox`

**กฎ (MUST บังคับใน backend ไม่ใช่แค่ frontend):**
1. `key` — `^[a-z][a-z0-9_]{0,39}$` และห้ามซ้ำภายในงานเดียวกัน
2. `type == "password"` → บังคับ `secret = true` เสมอ ต่อให้ผู้ใช้ส่ง false มาก็ตาม
3. `type == "select"` → ต้องมี `options` อย่างน้อย 1 รายการ
4. คำตอบที่ส่งมามี key ที่ไม่อยู่ใน schema → **ปฏิเสธทั้งออร์เดอร์** (`400`) ห้ามเก็บเงียบ ๆ
5. `required = true` แต่ค่าว่าง → `422` พร้อมบอกว่าช่องไหน
6. ความยาวเกิน `max_length` (ค่าเริ่มต้น 500, textarea 4000) → `422`
7. หนึ่งงานมีได้ไม่เกิน 20 ช่อง

---

## 4. ความปลอดภัยของข้อมูลลับ

> ส่วนนี้สำคัญที่สุดในเอกสาร เพราะระบบเก็บรหัสผ่านของคนอื่น
> ถ้าทำพลาด = รหัสผ่านของคน 60 คนหลุด และเจ้าของเว็บรับผิดตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล

### 4.1 การเข้ารหัส
- **MUST** ค่าที่ `secret = true` ต้องเข้ารหัสด้วย **AES-256-GCM** ก่อนเขียนลง DB เสมอ ห้ามเก็บ plaintext
- key มาจาก env `SECRET_ENC_KEY` (base64 ของ random 32 bytes) — **ห้าม** เก็บ key ไว้ใน DB หรือใน git
  สร้างด้วย: `python -c "import os,base64;print(base64.b64encode(os.urandom(32)).decode())"`
- รูปแบบที่เก็บ: `v1.<nonce_b64url>.<ciphertext_b64url>` (nonce 12 bytes สุ่มใหม่ทุกครั้ง)
- AAD = `f"order_field:{field_key}".encode()`
- ใช้ `cryptography.hazmat.primitives.ciphers.aead.AESGCM`

### 4.2 การเข้าถึง
- **MUST** มีจุดเดียวในระบบทั้งหมดที่ถอดรหัสได้ คือ `GET /api/admin/orders/{id}` และต้องผ่าน `require_admin`
- **MUST** ทุกครั้งที่ถอดรหัส เขียนแถวลง `secret_access_log`
- **MUST** response ทุก endpoint ที่ไม่ใช่ admin ต้องไม่มี key `secrets` และไม่มีค่าใด ๆ ที่ `secret = true`
  → เขียน unit test ยืนยันข้อนี้โดยเฉพาะ
- **MUST** ห้าม log ค่า plaintext ลง stdout / Sentry / error message ใด ๆ
- ฝั่ง UI แอดมิน: ค่ารหัสผ่านซ่อนเป็น `••••••••` ต้องกดปุ่ม "แสดงรหัส" ก่อน แล้วซ่อนอัตโนมัติใน 30 วินาที

### 4.3 การลบทิ้ง
- env `SECRET_RETENTION_DAYS` (ค่าเริ่มต้น `7`)
- งานที่ `status = 'done'` และ `done_at < now() - SECRET_RETENTION_DAYS` → เคลียร์ `secrets = '{}'` แล้วเซ็ต `secrets_purged_at`
- รันสองทาง เพราะ HF Spaces หลับได้:
  1. background task ตอน startup + ทุก 6 ชม.
  2. lazy — เช็คตอนแอดมินล็อกอิน (มี throttle ไม่ให้รันถี่กว่า 1 ชม.)
- แอดมินมีปุ่ม "ลบข้อมูลลับตอนนี้" ต่อออร์เดอร์
- ตั้ง `SECRET_RETENTION_DAYS=0` = ลบทันทีที่กดว่าเสร็จ

### 4.4 ข้อความที่ต้องแสดงในฟอร์ม (MUST)
ถ้างานนั้นมีช่อง `secret` อย่างน้อย 1 ช่อง ต้องแสดงกล่องข้อความนี้เหนือปุ่มส่ง พร้อม checkbox ยินยอมที่ต้องติ๊กก่อนส่งได้:

> **ข้อมูลรหัสผ่านของคุณ**
> รหัสผ่านที่กรอกจะถูกเข้ารหัสก่อนบันทึก ผู้ดูแลเปิดดูได้เฉพาะตอนทำงานให้คุณ และระบบจะลบทิ้งอัตโนมัติภายใน 7 วันหลังงานเสร็จ
> แนะนำให้เปลี่ยนรหัสผ่านหลังรับงานเสร็จทุกครั้ง
> ☐ ฉันเข้าใจและยินยอมให้เก็บข้อมูลนี้

### 4.5 ความปลอดภัยทั่วไป
- แอดมิน: เก็บ `ADMIN_PASSWORD_HASH` (argon2 หรือ bcrypt) ไม่เก็บรหัสดิบ ใช้ `passlib`
- JWT HS256, `JWT_SECRET` จาก env, อายุ 12 ชม., cookie `httpOnly, Secure, SameSite=Lax`
- Rate limit ด้วย `slowapi`:
  | endpoint | limit |
  |---|---|
  | `POST /api/admin/login` | 5/นาที/IP และล็อก 15 นาทีหลังพลาด 10 ครั้ง |
  | `POST /api/orders` | 10/ชม./IP |
  | `POST /api/orders/{code}/slip` | 5/ชม./order และ 20/ชม./IP |
  | `GET /api/orders?name=` | 30/นาที/IP |
- CORS: dev เปิดให้ `localhost:5173` เท่านั้น, prod ไม่ต้องเปิด (same origin)
- Security headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, CSP พื้นฐาน
- `robots.txt` → `Disallow: /` ทั้งหมด (เว็บนี้ไม่ต้องการ SEO)
- **path ลับไม่ใช่ระบบความปลอดภัย** ตัวที่กันจริงคือรหัสผ่าน → ต้องตั้งรหัสยาว ≥ 16 ตัว บังคับเช็คตอน startup ถ้าสั้นกว่านั้นให้ app ไม่ยอมสตาร์ทใน production

---

## 5. Backend API

base path `/api` ทุก response เป็น JSON, error format:
```json
{ "error": { "code": "INVALID_FIELD", "message": "กรุณากรอกอีเมลโรงเรียน", "field": "school_email" } }
```
`message` ต้องเป็นภาษาไทยที่ผู้ใช้อ่านรู้เรื่อง ไม่ใช่ stack trace

### 5.1 Public

| Method | Path | คำอธิบาย |
|---|---|---|
| GET | `/api/settings/public` | ชื่อเว็บ, ประกาศ, ช่องทางติดต่อ |
| GET | `/api/jobs` | งานที่เปิดรับ เรียงตาม `sort_order` |
| GET | `/api/jobs/{id}` | รายละเอียดงาน + field schema |
| POST | `/api/orders` | สร้างออร์เดอร์ |
| GET | `/api/orders/{code}` | ใบสั่งงานตามรหัส |
| POST | `/api/orders/{code}/slip` | อัปสลิป (multipart) |
| GET | `/api/board` | ตารางงานทั้งหมดสำหรับหน้า `/status` |
| GET | `/api/orders?name=...` | ค้นออร์เดอร์ด้วยชื่อ |

**`GET /api/jobs` → 200**
```json
{
  "jobs": [
    {
      "id": "uuid",
      "title": "งาน A",
      "description": "รายละเอียด...",
      "price_satang": 2000,
      "slot_limit": 60,
      "slots_used": 12,
      "slots_left": 48,
      "is_open": true,
      "fields": [ /* field schema */ ]
    }
  ]
}
```
`slots_used` = จำนวนออร์เดอร์ที่ `status != 'cancelled'`

**`POST /api/orders` — request**
```json
{
  "job_id": "uuid",
  "customer_name": "นุกซ์ ตัวอย่าง",
  "contact": "@lineid",
  "customer_note": "",
  "answers": { "school_email": "a@b.c", "school_password": "..." },
  "consent": true
}
```
ขั้นตอนฝั่ง server (MUST ตามลำดับนี้):
1. โหลด job → ถ้า `is_open = false` → `409 JOB_CLOSED`
2. เช็ค slot → เต็ม → `409 JOB_FULL`
3. ถ้ามีช่อง secret แต่ `consent != true` → `422 CONSENT_REQUIRED`
4. validate `answers` ตามกฎข้อ 3.3
5. แยก answers → `answers` (ปกติ) / `secrets` (เข้ารหัสแล้ว)
6. สุ่ม `code` 6 หลักจากชุด `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (ตัด 0/O/1/I/L ออกกันสับสน) ชนแล้วสุ่มใหม่สูงสุด 5 ครั้ง
7. `amount_satang = job.price_satang` (**ล็อกราคาไว้ ณ ตอนสั่ง** ต่อให้แอดมินแก้ราคาทีหลังก็ไม่กระทบ)
8. insert `status = 'awaiting_payment'`
9. สร้าง PromptPay payload + QR PNG (ไม่ต้องเก็บลง DB สร้างสดทุกครั้ง)

**response 201**
```json
{
  "code": "K7M2QX",
  "job_title": "งาน A",
  "customer_name": "นุกซ์ ตัวอย่าง",
  "amount_satang": 2000,
  "status": "awaiting_payment",
  "promptpay": {
    "payload": "00020101021129370016A000000677010111...",
    "qr_png_base64": "iVBORw0KG...",
    "payee_name": "นาย ก."
  },
  "created_at": "2026-07-23T10:00:00Z"
}
```

**`GET /api/orders/{code}` → 200** — เหมือนข้างบนแต่เพิ่ม `payment_attempts` (จำนวนครั้งที่อัปสลิป) และ `needs_review`
ไม่เจอ → `404` พร้อม message "ไม่พบรหัสงานนี้"

**`GET /api/board` → 200** — ตารางสาธารณะ
```json
{
  "rows": [
    { "code": "K7M2QX", "customer_name_masked": "นุกซ์ ต.", "job_title": "งาน A",
      "status": "queued", "created_at": "...", "done_at": null }
  ]
}
```
- **MUST** ชื่อถูก mask: คำแรกเต็ม + อักษรตัวแรกของคำถัดไป + `.` → `"นุกซ์ ตัวอย่าง"` → `"นุกซ์ ต."`
- **MUST** ห้ามมี `answers`, `secrets`, `contact`, `amount` ใน response นี้
- เรียงใหม่สุดก่อน, limit 200

**`GET /api/orders?name=...`** — ค้นด้วยชื่อ
- normalize ชื่อ (lower + trim + ยุบช่องว่าง) แล้ว match แบบ **exact** เท่านั้น ไม่ใช้ `LIKE %...%` (กันคนพิมพ์ตัวอักษรเดียวแล้วดึงทุกคน)
- ต้องยาว ≥ 2 ตัวอักษร ไม่งั้น `422`
- response เหมือน `/api/board` แต่เพิ่ม `amount_satang` และ `code` เต็ม ๆ (ชื่อไม่ mask เพราะผู้ใช้พิมพ์ชื่อตัวเองมาแล้ว)
- ยังคงห้ามมี `answers` / `secrets` เด็ดขาด

### 5.2 Admin — ต้องมี valid JWT ทุก endpoint

| Method | Path | คำอธิบาย |
|---|---|---|
| POST | `/api/admin/login` | `{password}` → set cookie |
| POST | `/api/admin/logout` | ล้าง cookie |
| GET | `/api/admin/me` | เช็คว่ายังล็อกอินอยู่ |
| GET | `/api/admin/stats` | สรุป dashboard |
| GET | `/api/admin/jobs` | ทุกงาน รวมที่ปิดแล้ว |
| POST | `/api/admin/jobs` | สร้างงาน |
| PATCH | `/api/admin/jobs/{id}` | แก้งาน |
| DELETE | `/api/admin/jobs/{id}` | ลบ — ถ้ามีออร์เดอร์อยู่ → `409` ให้ปิดงานแทน |
| GET | `/api/admin/orders` | `?status=&job_id=&q=&page=&per_page=` |
| GET | `/api/admin/orders/{id}` | **รายละเอียดเต็ม + ถอดรหัส secrets** + เขียน access log |
| PATCH | `/api/admin/orders/{id}` | `{status?, admin_note?}` |
| POST | `/api/admin/orders/{id}/mark-paid` | ยืนยันเงินเข้าเอง (กรณีสลิปตรวจไม่ผ่านแต่เงินเข้าจริง) |
| POST | `/api/admin/orders/{id}/purge-secrets` | ลบข้อมูลลับทันที |
| DELETE | `/api/admin/orders/{id}` | ลบออร์เดอร์ |
| GET | `/api/admin/export.csv` | CSV — **ห้ามมีคอลัมน์ secrets** |
| GET | `/api/admin/settings` / PUT | ตั้งค่าเว็บ |

**การเปลี่ยนสถานะ (MUST)**
```
awaiting_payment ──(ตรวจสลิปผ่าน / mark-paid)──▶ queued ──(ติ๊กเสร็จ)──▶ done
       │                                            │
       └──────────────── cancelled ◀────────────────┘
```
- `queued → awaiting_payment` ทำได้ (แอดมินกดถอย)
- `done → queued` ทำได้ แต่ถ้า secrets ถูกลบไปแล้วให้เตือนว่าข้อมูลกู้คืนไม่ได้
- ตอนเข้า `done` → เซ็ต `done_at = now()`
- ตอนเข้า `queued` ครั้งแรก → เซ็ต `paid_at = now()`

**`GET /api/admin/stats` → 200**
```json
{
  "counts": { "awaiting_payment": 5, "queued": 12, "done": 40, "cancelled": 1, "needs_review": 2 },
  "revenue_satang": { "received": 104000, "pending": 10000 },
  "per_job": [ { "job_id": "uuid", "title": "งาน A", "orders": 12, "done": 8, "slots_left": 48 } ],
  "recent": [ /* 10 ออร์เดอร์ล่าสุด */ ]
}
```

---

## 6. ระบบจ่ายเงิน

### 6.1 สร้าง QR PromptPay
- lib: `promptpay` (PyPI)
```python
from promptpay import qrcode
payload = qrcode.generate_payload(settings.PROMPTPAY_ID, amount_baht)   # amount เป็น float บาท
```
- `PROMPTPAY_ID` = เบอร์โทร (`0812345678`) หรือเลขบัตรประชาชน 13 หลัก — อ่านจาก env
- แปลง payload เป็น PNG ด้วย `qrcode[pil]` → base64 ส่งกลับเป็น data URL
- **MUST** ใส่จำนวนเงินลงใน payload เสมอ ผู้ใช้จะได้ไม่กรอกยอดเอง (ลดโอกาสยอดไม่ตรง)
- **MUST** สร้างสดทุก request ห้ามแคชข้าม order
- แสดงยอดเป็นตัวเลขตัวใหญ่ใต้ QR ด้วย เผื่อคนโอนผ่านช่องทางอื่น

### 6.2 ตรวจสลิปด้วย SlipOK

> อ้างอิง **SlipOK API Guide v1.13 (28 ก.พ. 2026)** — ไฟล์ต้นฉบับอยู่ใน `docs/SlipOK_API_Guide.pdf`

**Request**
```
POST https://api.slipok.com/api/line/apikey/{SLIPOK_BRANCH_ID}
Header: x-authorization: {SLIPOK_API_KEY}

▸ multipart/form-data
    files  = <ไฟล์รูปสลิป>        # .jpg .jpeg .png .jfif .webp
    log    = true
    amount = <ยอดบาท>

▸ application/json  (เลือกอย่างใดอย่างหนึ่ง)
    { "files": "<base64>",   "log": true, "amount": 20 }
    { "data":  "<QR string>", "log": true, "amount": 20 }
    { "url":   "<image url>", "log": true, "amount": 20 }
```
- ส่งได้แค่ **หนึ่งใน `files` / `data` / `url`** เท่านั้น
- **MUST ใช้ `https://`** — ตัวอย่าง cURL ในคู่มือเขียน `http://` อย่าลอกตามเด็ดขาด
- **MUST ส่ง `amount`** ทุกครั้ง เพื่อให้ SlipOK เทียบยอดให้อีกชั้น (ยอดไม่ตรงจะได้ error 1013)

**MUST ส่ง `log: true` เสมอ** — เหตุผลมาจากกฎการคิดโควตาของ SlipOK โดยตรง:

| ส่ง `log` | คิดโควตาเมื่อ | ส่งสลิปใบเดิมซ้ำ |
|---|---|---|
| ไม่ส่ง / `false` | สลิปถูกต้อง | **คิดโควตาซ้ำอีกครั้ง** |
| `true` | สลิปถูกต้อง **และ** ตรงบัญชีผู้รับที่ผูกไว้ใน LINE LIFF | **ไม่คิดโควตา** |

แปลว่า `log: true` ได้ทั้งประหยัดโควตา ทั้งได้ระบบกันสลิปซ้ำและตรวจบัญชีปลายทางฟรี
**ข้อบังคับก่อนใช้งานจริง:** ต้องเข้าไปผูกบัญชีรับเงินไว้ใน LINE LIFF ของ SlipOK ก่อน ไม่งั้นจะโดน error 1014 ทุกใบ และเสียโควตาฟรี ๆ

**Response — ผ่าน** HTTP 200
```json
{ "success": true,
  "data": { "success": true, "message": "✅", "transRef": "010092101507665143",
            "transTimestamp": "2020-04-01T03:15:07.000Z", "amount": 20,
            "sender": { "displayName": "...", "account": { "value": "xxx-x-x0209-x" } },
            "receiver": { "displayName": "...", "proxy": { "value": "086xxx0000" },
                          "account": { "value": "xxx-x-x3109-x" } },
            "ref1": "", "ref2": "", "ref3": "" } }
```

**Response — ไม่ผ่าน** HTTP 400 / 401
```json
{ "code": 1013, "message": "ยอดที่ส่งมาไม่ตรงกับยอดสลิป", "data": { ...ข้อมูลสลิป... } }
```
- error `1012` `1013` `1014` **แนบ `data` ของสลิปมาด้วย** → เก็บ `transRef` ไว้ได้
- error `1010` แนบ `data.delay` (นาที), `data.bankCode`, `data.bankName`
- error อื่นมีแค่ `code` + `message`

### 6.3 ตาราง error code → สิ่งที่ระบบต้องทำ

| code | ความหมาย | ระบบทำ | ข้อความถึงลูกค้า | นับ attempt |
|---|---|---|---|---|
| — (200) | ผ่าน | ตรวจซ้ำเองข้อ 6.4 → `queued` | ยืนยันการชำระเงินเรียบร้อย | ✔ |
| 1000 | ส่ง body ไม่ครบ | บั๊กฝั่งเรา → log + `needs_review` | ระบบตรวจขัดข้อง ส่งให้ผู้ดูแลแล้ว | ✘ |
| 1001 | ไม่พบสาขา | `SLIPOK_BRANCH_ID` ผิด → alert แอดมิน | เหมือนบน | ✘ |
| 1002 | API key ไม่ถูกต้อง | ตั้งค่าผิด → alert แอดมิน | เหมือนบน | ✘ |
| 1003 | แพ็กเกจหมดอายุ | `needs_review` + alert แอดมิน | เหมือนบน | ✘ |
| 1004 | ใช้เกินโควตาเกิน 400 บาท | `needs_review` + alert แอดมิน | เหมือนบน | ✘ |
| 1005 | ไฟล์ไม่ใช่ภาพ | `422` | ไฟล์นี้ไม่ใช่รูปภาพ อัปได้เฉพาะ .jpg .png .webp | ✔ |
| 1006 | รูปภาพไม่ถูกต้อง | `422` | อ่านรูปไม่ได้ ลองแคปหน้าจอสลิปใหม่อีกครั้ง | ✔ |
| 1007 | รูปไม่มี QR Code | `422` | ถ่ายให้เห็น QR มุมขวาล่างของสลิปให้ชัด | ✔ |
| 1008 | ไม่ใช่ QR ชำระเงิน | `422` | รูปนี้ไม่ใช่สลิปโอนเงิน | ✔ |
| 1009 | ข้อมูลธนาคารขัดข้อง | **ไม่เสียโควตา** ตั้ง `slip_retry_after = +15 นาที` | ระบบธนาคารขัดข้องชั่วคราว ลองใหม่ในอีก 15 นาที | ✘ |
| 1010 | สลิป BBL/SCB ต้องรอ | อ่าน `data.delay` ตั้ง `slip_retry_after = +delay นาที` | สลิปธนาคาร{bankName} ต้องรออีก {delay} นาทีถึงตรวจได้ กดตรวจอีกครั้งได้ตอน {เวลา} | ✘ |
| 1011 | QR หมดอายุ / ไม่มีรายการจริง | `422` | ตรวจไม่พบรายการโอนนี้ในระบบธนาคาร | ✔ |
| 1012 | สลิปซ้ำ | `422` + บันทึก `transRef` จาก `data` | สลิปนี้ถูกใช้ยืนยันไปแล้วเมื่อ {timestamp} | ✔ |
| 1013 | ยอดไม่ตรง | `422` + อ่านยอดจริงจาก `data.amount` | ยอดในสลิปคือ ฿{x} แต่งานนี้ราคา ฿{y} | ✔ |
| 1014 | บัญชีผู้รับไม่ตรง | `422` | โอนผิดบัญชี กรุณาสแกน QR ในหน้านี้เท่านั้น | ✔ |
| 1015 | ไม่พบข้อมูลแพ็กเกจ | `needs_review` + alert | ระบบตรวจขัดข้อง ส่งให้ผู้ดูแลแล้ว | ✘ |
| timeout / อื่น ๆ | — | `needs_review` | สลิปถูกส่งให้ผู้ดูแลตรวจแล้ว | ✘ |

**ข้อควรระวังจากตัวคู่มือเอง:** ตาราง error ระบุ `1007 = รูปภาพไม่มี QR Code` และ `1011 = QR หมดอายุ` แต่ตัวอย่าง "Invalid QR Verification #2" ในคู่มือกลับใช้ `1007` คู่กับข้อความ "QR Code หมดอายุหรือไม่มีรายการอยู่จริง" → **ห้าม hardcode ข้อความจาก code เพียงอย่างเดียว** ให้ใช้ `message` ที่ SlipOK ส่งกลับมาเป็นข้อความสำรองเสมอ และ handle ทั้งสอง code ในความหมายเดียวกัน (ผู้ใช้ต้องถ่ายสลิปใหม่)

**MUST** — บันทึก `code` ลง `payments.slipok_code` และ response ดิบลง `raw_response` **ทุกครั้ง** ทั้งผ่านและไม่ผ่าน เพราะเป็นหลักฐานเดียวที่มีเวลาลูกค้าทักมาว่าโอนแล้ว

### 6.4 ขั้นตอน `POST /api/orders/{code}/slip` (MUST ตามลำดับนี้)

1. โหลด order → ถ้า `status != 'awaiting_payment'` → `409 ALREADY_PAID`
2. ถ้า `slip_retry_after` ยังไม่ถึงเวลา → `429` พร้อมบอกว่าเหลืออีกกี่นาที (**ไม่ยิง API**)
3. นับ attempt จากตาราง `payments` (นับเฉพาะแถวที่ `result in ('verified','rejected')`) → ถ้า ≥ 5 → ไม่ยิง API, ตั้ง `needs_review = true`, ตอบให้ติดต่อผู้ดูแล
4. **ตรวจไฟล์เองก่อนยิง** (ประหยัดโควตา): นามสกุลตามที่รองรับ + magic bytes จริง + ขนาด ≤ 5 MB
5. เรียก SlipOK ด้วย `httpx.AsyncClient` — connect timeout 5 วิ, read timeout 20 วิ
   - retry ได้ **เฉพาะ network error / timeout** และแค่ 1 ครั้ง
   - **ห้าม retry อัตโนมัติเมื่อได้ HTTP 400** เพราะบาง code กินโควตา
6. map ผลลัพธ์ตามตาราง 6.3
7. ถ้า HTTP 200 → **ต้องตรวจซ้ำเองอีก 4 ข้อ** (คู่มือ SlipOK แนะนำเองในหัวข้อ Remark ว่าฝั่งเราต้องเช็คยอด บัญชีปลายทาง และสลิปซ้ำด้วยตนเอง):
   - a. `round(data.amount * 100) == order.amount_satang` → ไม่ตรง = `AMOUNT_MISMATCH`
   - b. `data.transRef` ยังไม่มีในตาราง `payments` → ซ้ำ = `SLIP_REUSED`
   - c. `data.transTimestamp` อยู่ในช่วง 7 วันล่าสุด → เกิน = `SLIP_TOO_OLD`
   - d. `verify_receiver(data)` ผ่าน (ข้อ 6.5) → ไม่ผ่าน = `WRONG_RECEIVER`
8. ผ่านครบ → insert `payments(result='verified')`, order `status='queued'`, `paid_at=now()`
9. ไม่ผ่าน → insert `payments(result='rejected', slipok_code=..., reject_reason=...)` สถานะคงเดิม ตอบ `422` พร้อมข้อความไทยที่บอกวิธีแก้
10. กรณี alert แอดมิน (1001–1004, 1015) → เซ็ต flag ใน `settings` ให้ dashboard ขึ้นแถบเตือนสีแดง
11. **MUST — ห้ามปฏิเสธลูกค้าเพราะระบบเราหรือ SlipOK พัง** ทุกกรณีที่ไม่ใช่ความผิดของสลิป ให้ตอบ `200` พร้อมข้อความ:
    > ระบบตรวจสลิปอัตโนมัติไม่พร้อมใช้งานชั่วคราว สลิปของคุณถูกส่งให้ผู้ดูแลตรวจแล้ว จะอัปเดตสถานะให้ภายหลัง

### 6.5 `verify_receiver()` — ตามคำแนะนำในคู่มือหัวข้อ Compare Receiver Account

เลขบัญชีที่ SlipOK ส่งกลับมาถูก mask ด้วย `x`/`X` เสมอ และรูปแบบ mask ต่างกันตามธนาคาร จึงต้อง normalize ก่อนเทียบ

```python
def normalize_acct(v: str) -> str:
    """ตัดทุกอย่างที่ไม่ใช่ตัวเลขและไม่ใช่ x/X ออก แล้วทำเป็นตัวพิมพ์เล็ก
    'XXX-X-XX123-4' -> 'xxxxxx1234'"""
    return "".join(c for c in (v or "") if c.isdigit() or c in "xX").lower()

def acct_matches(masked: str, real: str) -> bool:
    m, r = normalize_acct(masked), normalize_acct(real)
    if not m or not r or len(m) != len(r):
        return False
    # ตำแหน่งที่เป็น x ข้ามไป ตำแหน่งที่เป็นเลขต้องตรงกัน
    return all(a == "x" or a == b for a, b in zip(m, r))
```

**ตรวจเลขบัญชี** — เช็คทุก field ที่มีค่า ผ่านอย่างน้อย 1 field ถือว่าผ่าน (คู่มือระบุว่าอาจมีมาแค่ field เดียว):
1. `receiver.account.value` — กรณีผู้รับเป็นบัญชีธนาคาร
2. `receiver.proxy.value` — กรณีผู้รับเป็นพร้อมเพย์
3. `ref1` — กรณีรับผ่าน biller เช่น KPlus Shop / SCB แม่มณี (บัญชีจะเป็นเลขเดียวกันทุกร้าน ต้องแยกด้วย ref1)

**ตรวจชื่อบัญชี** — จาก `receiver.displayName` และ `receiver.name`
- ทั้งสอง field เป็นไทยหรืออังกฤษก็ได้ แล้วแต่ธนาคารส่งมา และอาจมีมาแค่ field เดียว
- **MUST ใช้ substring / startswith ห้ามเทียบเท่ากันตรง ๆ** เพราะชื่อถูกตัดท้าย เช่น "นาย สวัสดีครับ" อาจได้มาเป็น "นาย สวัสดีค"
- normalize ก่อนเทียบ: ยุบช่องว่าง, ตัดคำนำหน้า (นาย/นาง/นางสาว/Mr./Ms.), lowercase

**กติกาสรุป:** ทั้งเลขบัญชีและชื่อต้องผ่านคู่กันถึงนับว่าผ่าน
ถ้า env ที่เกี่ยวข้องเว้นว่างไว้ → ข้ามการตรวจข้อนั้น (ยอมรับได้ เพราะ `log: true` ทำให้ SlipOK เช็คบัญชีปลายทางให้แล้วผ่าน error 1014 อยู่)

### 6.6 โควตา

```
GET https://api.slipok.com/api/line/apikey/{SLIPOK_BRANCH_ID}/quota
Header: x-authorization: {SLIPOK_API_KEY}
```
```json
{ "success": true,
  "data": { "quota": 100, "overQuota": 0, "specialQuota": 0,
            "endDate": "2026-12-31", "specialEndDate": null } }
```

- แสดงเป็นการ์ดในหน้า dashboard ของแอดมิน แคชผลไว้ 10 นาที
- **เตือนสีแดง** เมื่อ `quota < 20` หรือเหลือไม่ถึง 7 วันก่อน `endDate`
- แพ็กฟรี 100 สลิป/เดือน เกินคิด 1 บาท/รายการ และ **ตันเมื่อยอดเกินสะสมถึง 400 บาท** (จะได้ error 1004)
- มาตรการประหยัดโควตาที่ spec นี้บังคับไว้แล้ว: ส่ง `log: true`, กรองไฟล์เองก่อนยิง, ไม่ retry เมื่อ HTTP 400, จำกัด 5 ครั้ง/ออร์เดอร์, บล็อกตอน `slip_retry_after` ยังไม่ถึงเวลา

### 6.7 โหมดไม่มี SlipOK

ถ้าไม่ได้ตั้ง `SLIPOK_API_KEY` หรือ `SLIPOK_ENABLED=false` → ระบบต้องยัง**ทำงานได้ปกติ** โดยข้ามการตรวจอัตโนมัติ ให้ทุกสลิปเข้าโหมด `needs_review` ให้แอดมินกดยืนยันเอง
เขียน `services/slipok.py` เป็น strategy pattern (`SlipOKVerifier` / `ManualVerifier`) ที่สลับได้ด้วย config เดียว

---

## 7. หน้าเว็บฝั่งลูกค้า

### 7.1 `/` หน้าหลัก
```
┌──────────────────────────────────────────────┐
│  [ชื่อเว็บ]                    เช็คสถานะงาน →  │
├──────────────────────────────────────────────┤
│                                              │
│   รับทำงาน                                    │
│   เลือกงาน กรอกข้อมูล จ่ายเงิน แล้วรอรับ         │
│                                              │
│   [ประกาศ ถ้ามี]                              │
├──────────────────────────────────────────────┤
│  ┌────────────┐ ┌────────────┐ ┌───────────┐│
│  │ งาน A       │ │ งาน B       │ │ งาน C  ปิด ││
│  │ คำอธิบาย... │ │ คำอธิบาย... │ │           ││
│  │ ฿20         │ │ ฿35         │ │ ฿50       ││
│  │ เหลือ 48    │ │ เหลือ 12    │ │ เต็มแล้ว   ││
│  │ [ สั่งงาน ]  │ │ [ สั่งงาน ]  │ │           ││
│  └────────────┘ └────────────┘ └───────────┘│
├──────────────────────────────────────────────┤
│  วิธีสั่ง                                      │
│  1 เลือกงาน  2 กรอกข้อมูล  3 สแกนจ่าย + อัปสลิป │
└──────────────────────────────────────────────┘
```
- งานที่ปิด/เต็ม → การ์ดสีจาง ปุ่มกดไม่ได้ แต่ยังแสดงอยู่
- ไม่มีลิงก์ไปหน้าแอดมินทุกจุด

### 7.2 `/job/:id` ฟอร์มสั่งงาน
- ช่องคงที่ที่ทุกงานมี: **ชื่อ** (บังคับ) และ **ช่องทางติดต่อ** (ไม่บังคับ)
- ตามด้วยช่องไดนามิกจาก field schema
- ช่อง `password` → มีปุ่มตาเปิด/ปิด, `autocomplete="off"`, `spellcheck="false"`
- ถ้ามีช่อง secret → แสดงกล่องยินยอมตามข้อ 4.4 (ปุ่มส่ง disabled จนกว่าจะติ๊ก)
- แสดงราคาแบบ sticky ด้านล่างบนมือถือ
- validate ฝั่ง client ก่อนยิง แต่ **ห้ามเชื่อ client** backend validate ซ้ำเสมอ
- ส่งสำเร็จ → `navigate('/o/:code')`

### 7.3 `/o/:code` ใบสั่งงาน
เป็น **signature element** ของเว็บ ทำเป็นการ์ดทรงใบเสร็จ มีรอยปรุประ (dashed line) คั่นระหว่างส่วนหัวกับส่วน QR

```
┌────────────────────────────┐
│  ใบสั่งงาน                  │
│  รหัส  K7M2QX              │  ← mono, ตัวใหญ่, ปุ่มคัดลอก
│  งาน A · นุกซ์ ตัวอย่าง       │
│  ● รอจ่าย                   │
├ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─┤  ← รอยปรุ
│        [  QR CODE  ]       │
│          ฿ 20.00           │
│        พร้อมเพย์ นาย ก.      │
│                            │
│  [ อัปโหลดสลิป ]             │
│  ตรวจอัตโนมัติ เหลือ 5 ครั้ง   │
└────────────────────────────┘
```
- **MUST** เตือนให้บันทึกหน้าจอ/จดรหัสไว้ เพราะไม่มีระบบล็อกอิน
- ตอนอัปสลิป: แสดง spinner + ข้อความ "กำลังตรวจสอบกับธนาคาร..." (SlipOK ตอบใน ~1 วินาที)
- ผ่าน → animation เปลี่ยนสถานะเป็น `รอทำ` + ข้อความ "ยืนยันการชำระเงินแล้ว"
- ไม่ผ่าน → กล่อง error บอกสาเหตุตรง ๆ + วิธีแก้ ไม่ใช่ "เกิดข้อผิดพลาด"
  ตัวอย่างข้อความ:
  - `AMOUNT_MISMATCH` → "ยอดในสลิปคือ ฿15.00 แต่งานนี้ราคา ฿20.00 กรุณาโอนใหม่ให้ตรงยอด"
  - `SLIP_REUSED` → "สลิปนี้ถูกใช้ยืนยันไปแล้ว กรุณาใช้สลิปของรายการล่าสุด"
  - `SLIP_INVALID` → "อ่าน QR บนสลิปไม่ได้ ถ่ายภาพให้เห็น QR มุมขวาล่างชัด ๆ แล้วลองอีกครั้ง"
  - `WRONG_RECEIVER` → "สลิปนี้โอนไปบัญชีอื่น กรุณาสแกน QR ในหน้านี้เท่านั้น"
- **กรณี SlipOK ตอบ 1010 (สลิปกรุงเทพ/ไทยพาณิชย์)** → แสดง countdown "ตรวจได้อีกครั้งใน 07:32" ปุ่มอัปสลิป disabled จนครบเวลา แล้ว enable เอง พร้อมข้อความอธิบายว่าไม่ใช่ความผิดของลูกค้า ธนาคารสองแห่งนี้ส่งข้อมูลช้ากว่าปกติ — **ห้ามให้ลูกค้าอัปซ้ำระหว่างรอ เพราะเปลืองโควตา**
- สถานะ `เสร็จ` → แสดงข้อความรับงาน + `admin_note` ถ้ามี
- **หน้านี้ไม่แสดงคำตอบที่กรอกไป** โดยเฉพาะรหัสผ่าน แสดงแค่ว่า "กรอกข้อมูลครบแล้ว"

### 7.4 `/status` ตารางเช็คสถานะ
```
┌────────────────────────────────────────────┐
│  เช็คสถานะงาน                                │
│  [ ค้นหาด้วยชื่อของคุณ...        ] [ ค้นหา ]  │
├────────────────────────────────────────────┤
│ รหัส    ชื่อ         งาน      สถานะ   วันที่   │
│ K7M2QX  นุกซ์ ต.     งาน A   ● รอทำ  23 ก.ค. │
│ P9X4LM  ฟ้า ส.       งาน B   ● เสร็จ  22 ก.ค. │
└────────────────────────────────────────────┘
```
- โหลดครั้งแรก = `GET /api/board` (ชื่อ mask)
- พิมพ์ชื่อแล้วค้น = `GET /api/orders?name=` (ชื่อเต็มของตัวเอง + ยอดเงิน)
- มือถือ: ตารางแปลงเป็น card list ห้าม scroll แนวนอน
- มี filter ตามสถานะแบบ chip: ทั้งหมด / รอจ่าย / รอทำ / เสร็จ
- empty state: "ยังไม่มีงานในระบบ" หรือ "ไม่พบงานของชื่อนี้ ลองตรวจการสะกดอีกครั้ง"

---

## 8. หน้าแอดมิน

Path: `/{ADMIN_PATH_SLUG}` เช่น `/c/8f3ka9`

### 8.1 Login
หน้าเดียว กล่องเดียว ช่องรหัสผ่านอันเดียว ไม่ต้องมีอะไรบอกว่านี่เว็บอะไร
รหัสผิด → "รหัสผ่านไม่ถูกต้อง" เฉย ๆ ไม่บอกว่าเหลือกี่ครั้ง

### 8.2 Dashboard
- แถวการ์ดสรุป: รอจ่าย / รอทำ / เสร็จ / ต้องตรวจเอง (`needs_review` เด่นเป็นสีเตือน)
- ยอดเงินที่ได้รับแล้ว + ยอดที่ยังค้าง
- **การ์ดโควตา SlipOK**: เหลือกี่สลิป, ใช้เกินไปเท่าไหร่, แพ็กหมดอายุวันไหน (จาก endpoint `/quota` ข้อ 6.6) — แดงเมื่อเหลือ < 20
- **แถบเตือนสีแดงด้านบน** ถ้าเคยเจอ error 1001–1004 หรือ 1015 (API key ผิด / แพ็กหมดอายุ / โควตาตัน) พร้อมบอกว่าต้องไปแก้อะไร
- ตารางต่องาน: ชื่องาน, สั่งแล้วกี่คน, เสร็จกี่คน, เหลือกี่ที่
- 10 ออร์เดอร์ล่าสุด

### 8.3 จัดการงาน + Field Builder
- ตารางงาน drag เรียงลำดับได้ (อัปเดต `sort_order`)
- toggle เปิด/ปิดรับงานได้ทันทีในตาราง
- ฟอร์มแก้งาน: ชื่อ, คำอธิบาย (markdown แบบง่ายหรือ textarea), ราคา (กรอกเป็นบาททศนิยม 2 ตำแหน่ง แปลงเป็นสตางค์), slot limit
- **Field Builder**:
  - ปุ่ม "+ เพิ่มช่องกรอก"
  - แต่ละแถว: ป้ายชื่อ (ไทย) / key (auto-slug จากป้ายชื่อ แก้ได้) / ชนิด (dropdown) / บังคับกรอก (toggle) / ลบ / จับลาก
  - เลือกชนิด `password` → badge สีเตือน "ข้อมูลลับ · เข้ารหัส · ลบอัตโนมัติ" และ toggle `secret` ล็อกเป็นเปิด แก้ไม่ได้
  - **live preview** ของฟอร์มที่ลูกค้าจะเห็น อยู่ข้าง ๆ
  - เตือนถ้าจะแก้ field ของงานที่มีออร์เดอร์แล้ว: "ออร์เดอร์เดิม 12 รายการยังเก็บข้อมูลตามโครงสร้างเก่า" (ข้อมูลเก่าไม่หาย เพราะเก็บเป็น jsonb)

### 8.4 จัดการออร์เดอร์
- ตาราง: รหัส / ชื่อ / งาน / ยอด / สถานะ / วันที่ / ปุ่มจัดการ
- filter: สถานะ (chip), งาน (dropdown), ค้นด้วยชื่อ/รหัส
- **ติ๊กเปลี่ยนสถานะได้จากในตารางเลย** (optimistic update + rollback ถ้า error) — นี่คือ action ที่ใช้บ่อยที่สุด ต้องเร็ว
- bulk action: เลือกหลายแถว → กด "ทำเสร็จแล้ว"
- แถวที่ `needs_review = true` → ไฮไลต์ พร้อมปุ่ม "ยืนยันเงินเข้า"

### 8.5 รายละเอียดออร์เดอร์
- ข้อมูลลูกค้า + คำตอบทุกช่อง
- ช่อง secret แสดงเป็น `••••••••` + ปุ่ม "แสดง" → เผยเป็นข้อความ + ปุ่มคัดลอก → ซ่อนเองใน 30 วิ
  - ใต้ปุ่มเขียนตัวเล็ก: "การเปิดดูถูกบันทึกไว้"
  - ถ้าถูกลบไปแล้ว → "ข้อมูลถูกลบอัตโนมัติเมื่อ 30 ก.ค. 2569"
- ประวัติการตรวจสลิป (ทุก attempt ทั้งผ่านและไม่ผ่าน + เหตุผล)
- ช่องโน้ตแอดมิน (ลูกค้าเห็นตอนงานเสร็จ)
- ปุ่ม: เปลี่ยนสถานะ / ยืนยันเงินเข้าเอง / ลบข้อมูลลับตอนนี้ / ลบออร์เดอร์ (ต้องพิมพ์รหัสงานยืนยัน)

---

## 9. Design system

**ทิศทาง:** เอกสารราชการ/ใบเสร็จที่ถูกจัดระเบียบใหม่ให้สะอาด — ตรงไปตรงมา อ่านง่าย ไม่มีของประดับ ความน่าเชื่อถือมาจากความคมของ typography และการเว้นระยะ ไม่ใช่จาก gradient หรือเงา

**ความกล้าอยู่ที่จุดเดียว:** การ์ดใบสั่งงานที่มีรอยปรุ (perforation) และรหัสงานตัว mono ขนาดใหญ่ ที่เหลือเงียบหมด

### 9.1 Color tokens
```css
:root {
  --ink:        #16181D;  /* ตัวอักษรหลัก, header */
  --ink-soft:   #5A6070;  /* ตัวอักษรรอง */
  --paper:      #F7F6F2;  /* พื้นหลังเว็บ */
  --surface:    #FFFFFF;  /* การ์ด */
  --line:       #E2E0D9;  /* เส้นคั่น, ขอบ */
  --brand:      #7A2E3A;  /* แดงหมึกตรายาง — ปุ่มหลัก, ลิงก์, จุดเน้น */
  --brand-soft: #F5E9EB;

  --wait-pay:   #B45309;  /* รอจ่าย  — ส้มอำพัน */
  --wait-work:  #1D4ED8;  /* รอทำ    — น้ำเงิน */
  --done:       #15803D;  /* เสร็จ   — เขียว */
  --cancelled:  #6B7280;  /* ยกเลิก  — เทา */
  --danger:     #B91C1C;
}
```
- **MUST** ห้ามใช้ `--brand` กับสถานะ และห้ามใช้สีสถานะกับปุ่มทั่วไป — สีบอกความหมายอย่างเดียว
- **MUST** สถานะต้องมีทั้งสีและข้อความเสมอ ห้ามใช้สีสื่อความหมายลำพัง (คนตาบอดสี)

### 9.2 Typography
```
Display / หัวข้อ   Anuphan        700 / 600   (Google Fonts, มีไทย)
Body / UI         IBM Plex Sans Thai  400 / 500 / 600
Mono / ตัวเลข      IBM Plex Mono   500  ← รหัสงาน, ยอดเงิน, วันที่ในตาราง
```
- โหลดผ่าน Google Fonts พร้อม `display=swap` และ preconnect
- Type scale: `12 / 14 / 16 / 20 / 26 / 34 / 44` px
- Line-height ภาษาไทยต้องหลวมกว่าอังกฤษ: body `1.75`, หัวข้อ `1.3`
- **MUST** ยอดเงินและรหัสงานใช้ mono + `font-variant-numeric: tabular-nums` เสมอ ตัวเลขในตารางจะได้ตรงคอลัมน์

### 9.3 Layout
- max-width `1120px` (หน้าหลัก), `680px` (ฟอร์มและใบสั่งงาน)
- spacing scale 4px: `4 8 12 16 24 32 48 64`
- `border-radius`: การ์ด `12px`, ปุ่ม/input `8px`, pill `999px`
- เงา: ใช้แค่ `0 1px 2px rgba(22,24,29,.06)` กับการ์ด ห้ามใส่เงาหนา ๆ
- ขอบ 1px สี `--line` คือตัวแบ่งหลัก ไม่ใช่เงา

### 9.4 Motion
- transition มาตรฐาน `150ms ease-out` กับ hover/focus เท่านั้น
- อนุญาต animation ที่มีความหมาย 2 จุด: ตอนสลิปผ่าน (สถานะเปลี่ยน) และตอนโหลดตาราง (skeleton)
- **MUST** เคารพ `prefers-reduced-motion: reduce` → ปิด animation ทั้งหมด

### 9.5 คุณภาพขั้นต่ำ (MUST)
- Responsive ตั้งแต่ 360px
- focus ring มองเห็นชัด (`outline: 2px solid var(--brand); outline-offset: 2px`)
- ทุก input มี `<label>` ผูก `htmlFor` จริง ไม่ใช่ placeholder แทน label
- contrast อย่างน้อย WCAG AA
- ปุ่มบนมือถือสูงอย่างน้อย 44px
- ทุกปุ่มที่ยิง API มีสถานะ loading และกันกดซ้ำ

### 9.6 เสียงของข้อความ
- ปุ่มบอกสิ่งที่จะเกิดขึ้น: "ส่งคำสั่งงาน" ไม่ใช่ "ยืนยัน", "ทำเสร็จแล้ว" ไม่ใช่ "อัปเดต"
- error บอกว่าเกิดอะไรและต้องทำยังไงต่อ ไม่ต้องขอโทษ
- empty state เป็นคำเชิญให้ทำอะไรสักอย่าง ไม่ใช่แค่ "ไม่มีข้อมูล"
- ใช้ sentence case ทั้งหมด ไม่ต้องมีอัศเจรีย์

---

## 10. Environment variables

`.env.example`
```bash
# ── Database ────────────────────────────────
# ใช้ connection pooler ของ Supabase (พอร์ต 6543, transaction mode)
DATABASE_URL=postgresql+asyncpg://postgres.xxxx:PASSWORD@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres

# ── Admin ───────────────────────────────────
ADMIN_PASSWORD_HASH=$argon2id$v=19$...        # สร้างด้วยสคริปต์ scripts/hash_password.py
ADMIN_PATH_SLUG=c/8f3ka9                      # path ลับ ห้ามขึ้นต้นด้วย /
JWT_SECRET=<random 64 hex>

# ── Encryption ──────────────────────────────
SECRET_ENC_KEY=<base64 ของ 32 random bytes>   # หายแล้วถอดรหัสข้อมูลเดิมไม่ได้อีกเลย
SECRET_RETENTION_DAYS=7

# ── PromptPay ───────────────────────────────
PROMPTPAY_ID=0812345678
PROMPTPAY_PAYEE_NAME=นาย ก. นามสกุล
PROMPTPAY_RECEIVER_ACCOUNT=9999991234         # เลขบัญชี/เบอร์พร้อมเพย์ที่รับเงิน ใช้ตรวจปลายทาง (เว้นว่าง = ข้ามการตรวจ)
PROMPTPAY_RECEIVER_NAME=นาย ก                  # ชื่อบัญชีผู้รับ ใช้ substring check (เว้นว่าง = ข้ามการตรวจ)

# ── SlipOK ──────────────────────────────────
SLIPOK_API_KEY=
SLIPOK_BRANCH_ID=
SLIPOK_ENABLED=true                           # false = ข้ามการตรวจอัตโนมัติ ให้แอดมินตรวจเอง

# ── App ─────────────────────────────────────
ENV=production
PORT=7860
```

**MUST — ตอน startup ให้ตรวจแล้ว fail fast ถ้า:**
- `SECRET_ENC_KEY` ถอด base64 แล้วไม่ได้ 32 bytes
- `ENV=production` แต่ `JWT_SECRET` สั้นกว่า 32 ตัว
- `ADMIN_PASSWORD_HASH` ว่างเปล่า
- `DATABASE_URL` ต่อไม่ติด

---

## 11. Deploy บน Hugging Face Spaces

### 11.1 `README.md` front-matter (HF อ่านส่วนนี้)
```yaml
---
title: Work Order Web
emoji: 🧾
colorFrom: gray
colorTo: red
sdk: docker
app_port: 7860
pinned: false
---
```

### 11.2 `Dockerfile`
```dockerfile
# ── stage 1: build frontend ───────────────
FROM node:20-alpine AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ── stage 2: runtime ──────────────────────
FROM python:3.11-slim
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app

COPY backend/requirements.txt .
RUN pip install -r requirements.txt

COPY backend/ ./
COPY --from=web /web/dist ./app/static

EXPOSE 7860
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "7860", "--workers", "2"]
```

### 11.3 ข้อควรรู้เฉพาะ HF Spaces
- ตั้ง env ทั้งหมดใน **Settings → Variables and secrets** ของ Space (ใส่ค่าที่เป็นความลับใน Secrets ไม่ใช่ Variables)
- **MUST** ห้ามเขียนไฟล์ถาวรลง filesystem ของ container — restart แล้วหาย ทุกอย่างอยู่ใน Supabase
- Space จะ sleep เมื่อไม่มีคนใช้ → request แรกช้า ~20 วิ ให้หน้าเว็บมี skeleton loading ที่ดูดีระหว่างรอ
- background scheduler อาจไม่ทำงานตอน sleep → ต้องมี lazy purge ตามข้อ 4.3
- Space เป็น public = ใครก็ยิง API ได้ → rate limit ตามข้อ 4.5 ไม่ใช่ทางเลือก

### 11.4 Supabase
- ใช้ **Session pooler / Transaction pooler** (พอร์ต 6543) ไม่ใช่ direct connection
- asyncpg กับ transaction pooler ต้องปิด prepared statement:
  ```python
  create_async_engine(
      url,
      pool_size=5, max_overflow=5, pool_pre_ping=True,
      connect_args={"statement_cache_size": 0, "prepared_statement_cache_size": 0},
  )
  ```
- free tier จะ pause โปรเจกต์ถ้าไม่มีการใช้งาน 7 วัน → เตือนเจ้าของเว็บไว้ใน README

### 11.5 รับโหลด 60 คน
- 60 คนไม่ได้เข้าพร้อมกันตลอด แต่ให้เผื่อ peak ~30 concurrent
- uvicorn 2 workers + pool 5 ต่อ worker เพียงพอ
- endpoint ที่หนักสุดคือตรวจสลิป (รอ SlipOK) → ใช้ `httpx.AsyncClient` แบบ async ห้ามใช้ `requests` แบบ blocking

---

## 12. ลำดับการสร้าง (milestones)

ทำทีละขั้น ให้แต่ละขั้นรันได้จริงก่อนไปขั้นถัดไป

| # | ขั้น | เสร็จเมื่อ |
|---|---|---|
| M1 | โครงโปรเจกต์ + Docker + ต่อ Supabase + รัน migration | `GET /api/health` ตอบ 200 และเช็ค DB ได้ |
| M2 | `security.py` (JWT + AES-GCM) + admin login | เข้า/ออกหน้าแอดมินได้ มี unit test encrypt→decrypt |
| M3 | Jobs CRUD + Field Builder + preview | สร้างงานที่มีช่อง password ได้จากหน้าแอดมิน |
| M4 | หน้าหลัก + ฟอร์มไดนามิก + สร้างออร์เดอร์ | สั่งงานได้ ได้รหัส 6 หลัก secrets ใน DB เป็น ciphertext |
| M5 | PromptPay QR | สแกน QR ด้วยแอปธนาคารจริงแล้วยอดขึ้นถูกต้อง |
| M6 | SlipOK + สถานะ | อัปสลิปจริงแล้วสถานะเปลี่ยนเป็น `รอทำ` เอง |
| M7 | ตาราง `/status` + ค้นด้วยชื่อ | ผ่าน test ว่าไม่มี secrets หลุด |
| M8 | หน้าจัดการออร์เดอร์ + ติ๊กเสร็จ + stats + CSV | ครบ flow ตั้งแต่สั่งจนเสร็จ |
| M9 | Design polish + responsive + a11y | ใช้บนมือถือ 360px ได้ลื่น |
| M10 | Purge job + rate limit + security headers + deploy | ขึ้น HF Spaces แล้วใช้งานได้จริง |

---

## 13. Definition of done — checklist

### ฟังก์ชัน
- [ ] แอดมินสร้างงานพร้อมช่องกรอกแบบกำหนดเองได้ และตั้งราคาได้
- [ ] ลูกค้าเห็นเฉพาะงานที่เปิด สั่งงานแล้วได้รหัส + QR ที่ล็อกยอด
- [ ] อัปสลิปจริง → ตรวจอัตโนมัติ → สถานะเป็น `รอทำ` โดยไม่ต้องมีคนกด
- [ ] สลิปใบเดิมอัปซ้ำ → ถูกปฏิเสธ (ทั้งจาก error 1012 และจาก unique `trans_ref` ของเราเอง)
- [ ] ยอดไม่ตรง → ถูกปฏิเสธพร้อมบอกยอดที่ถูก
- [ ] สลิปจากบัญชีอื่น → ถูกปฏิเสธ (error 1014 หรือ `verify_receiver` ไม่ผ่าน)
- [ ] จำลอง error 1010 → หน้าเว็บขึ้น countdown และกดอัปซ้ำไม่ได้จนครบเวลา
- [ ] จำลอง error 1009 / timeout → ไม่นับ attempt และไม่ทำให้ลูกค้าเสียสิทธิ์
- [ ] การ์ดโควตาในหน้า dashboard แสดงเลขตรงกับ LINE LIFF ของ SlipOK
- [ ] แอดมินติ๊กเสร็จ → หน้า `/status` อัปเดต
- [ ] ค้นด้วยชื่อแล้วเจองานตัวเอง
- [ ] งานเต็ม slot แล้วสั่งไม่ได้

### ความปลอดภัย
- [ ] เปิด DB ดูตรง ๆ แล้ว **อ่านรหัสผ่านลูกค้าไม่ออก**
- [ ] ยิง `/api/board`, `/api/orders?name=`, `/api/orders/{code}` แล้ว **ไม่มีข้อมูลลับหลุดแม้แต่ field เดียว** (มี automated test)
- [ ] เข้า `/api/admin/*` โดยไม่มี cookie → `401` ทุก endpoint
- [ ] เดารหัสแอดมินผิด 10 ครั้ง → ถูกล็อก
- [ ] ตั้ง `SECRET_RETENTION_DAYS=0` แล้วกดเสร็จ → secrets กลายเป็น `{}` ทันที
- [ ] เปิดดูรหัสผ่าน → มีแถวใน `secret_access_log`
- [ ] grep ทั้ง repo ไม่เจอ secret จริงหลุดใน git

### คุณภาพ
- [ ] ใช้บนมือถือ 360px ได้ทุกหน้า ไม่มี horizontal scroll
- [ ] ทุก error message เป็นภาษาไทยที่คนทั่วไปอ่านเข้าใจ
- [ ] SlipOK ล่ม → เว็บยังใช้งานได้ ออร์เดอร์เข้า `needs_review`
- [ ] Supabase ล่ม → หน้าเว็บแสดง error ที่สุภาพ ไม่ใช่หน้าขาว

---

## 14. เรื่องที่ต้องเตือนเจ้าของเว็บ (ใส่ใน README ด้วย)

1. **การเก็บรหัสผ่านของคนอื่นมีความเสี่ยงที่ลดได้แต่ตัดไม่ขาด** ระบบเข้ารหัสและลบอัตโนมัติแล้ว แต่ถ้า `SECRET_ENC_KEY` กับ database หลุดพร้อมกัน รหัสของทุกคนหลุดหมด ทางที่ปลอดภัยกว่าเสมอคือไม่เก็บเลย ถ้าเลี่ยงได้ควรเลี่ยง
2. **ตาม พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล** ผู้เก็บข้อมูลต้องแจ้งวัตถุประสงค์ ขอความยินยอม เก็บเท่าที่จำเป็น และลบเมื่อหมดความจำเป็น — spec นี้ทำครบทั้ง 4 ข้อแล้ว อย่าถอดออก
3. **ตั้งรหัสแอดมินให้ยาว** อย่างน้อย 16 ตัว และอย่าใช้รหัสซ้ำกับที่อื่น
4. **ต้องผูกบัญชีรับเงินใน LINE LIFF ของ SlipOK ก่อนเปิดใช้จริง** ไม่งั้นสลิปทุกใบจะโดน error 1014 และเสียโควตาฟรี ๆ — ทำครั้งเดียวจบ แต่ลืมไม่ได้
5. **SlipOK แพ็กฟรี 100 สลิป/เดือน** เกินคิด 1 บาท/รายการ และตันที่ยอดเกิน 400 บาท ดูโควตาได้จาก endpoint `/quota` ซึ่ง spec นี้ทำเป็นการ์ดในหน้า dashboard แล้ว
6. **สำรอง `SECRET_ENC_KEY` ไว้ที่ปลอดภัย** ทำหายแล้วข้อมูลเดิมกู้ไม่ได้เลย
7. เอกสาร SlipOK ที่ spec นี้อ้างอิงคือ **v1.13 (28 ก.พ. 2026)** ตามไฟล์ `docs/SlipOK_API_Guide.pdf` — ถ้าเวลาผ่านไปนาน ให้เช็ค changelog ที่ `https://slipok.com/api-documentation/` ว่ามี error code ใหม่เพิ่มไหม (v1.13 เองก็เพิ่ม error status ใหม่จาก v1.12)
8. **ลูกค้าที่ใช้ธนาคารกรุงเทพกับไทยพาณิชย์จะต้องรอสักครู่ก่อนตรวจสลิปได้** เป็นข้อจำกัดฝั่งธนาคาร ไม่ใช่บั๊ก ควรเขียนบอกไว้ในหน้าเว็บด้วย
