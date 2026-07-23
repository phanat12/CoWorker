---
title: Work Order Web
emoji: 🧾
colorFrom: gray
colorTo: red
sdk: docker
app_port: 7860
pinned: false
---

# เว็บรับทำงาน (Work Order Web)

เว็บสำหรับเปิดรับงานและรับเงินขนาดเล็ก แบ่งเป็นหน้าลูกค้า (public) และหน้าแอดมิน (secret path)
สร้างตาม [`SPEC.md`](SPEC.md)

- **Stack:** FastAPI (Python 3.11) + React 18 + TypeScript (Vite) + Supabase Postgres
- **จ่ายเงิน:** PromptPay QR + ตรวจสลิปอัตโนมัติผ่าน SlipOK
- **Deploy:** Hugging Face Spaces (Docker, port 7860) — container เดียวเสิร์ฟทั้ง API และ React build

---

## โครงสร้าง

```
backend/    FastAPI + SQLAlchemy async + services (promptpay, slipok, fields, purge)
frontend/   React + Vite + Tailwind
Dockerfile  build frontend → เสิร์ฟจาก FastAPI static
```

---

## รันในเครื่อง (development)

ต้องมี Python 3.11 และ Node 20

### 1. เตรียม env
```bash
cp .env.example backend/.env      # แล้วแก้ค่าให้ครบ
python backend/scripts/hash_password.py 'รหัสแอดมินยาวอย่างน้อย16ตัว'   # เอาผลไปใส่ ADMIN_PASSWORD_HASH
python -c "import os,base64;print(base64.b64encode(os.urandom(32)).decode())"  # ใส่ SECRET_ENC_KEY
```

### 2. รัน migration
รัน `backend/migrations/001_init.sql` บน Supabase (SQL editor) หรือ psql

### 3. Backend
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 4. Frontend
```bash
cd frontend
npm install
npm run dev            # http://localhost:5173 (proxy /api → :8000)
```

หน้าแอดมินอยู่ที่ `http://localhost:5173/<ADMIN_PATH_SLUG>` (ค่าเริ่มต้น `c/dev-admin`)

### 5. ทดสอบ
```bash
cd backend
pytest
```

---

## Deploy บน Hugging Face Spaces

1. สร้าง Space แบบ **Docker SDK**
2. push โค้ดทั้ง repo (README front-matter ด้านบนตั้ง `app_port: 7860` ให้แล้ว)
3. ตั้ง env ทั้งหมดใน **Settings → Variables and secrets** (ค่าลับใส่ใน *Secrets*)
4. รัน `migrations/001_init.sql` บน Supabase ครั้งเดียว

Build จะ compile frontend แล้ว copy ไป `backend/app/static` ให้อัตโนมัติ

---

## ⚠️ เรื่องที่เจ้าของเว็บต้องรู้

1. **การเก็บรหัสผ่านของคนอื่นมีความเสี่ยงที่ลดได้แต่ตัดไม่ขาด** — ระบบเข้ารหัส (AES-256-GCM) และลบอัตโนมัติแล้ว
   แต่ถ้า `SECRET_ENC_KEY` กับ database หลุดพร้อมกัน รหัสของทุกคนหลุดหมด **ถ้าเลี่ยงการเก็บรหัสผ่านได้ ควรเลี่ยง**
2. **พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล (PDPA)** — spec ทำครบ 4 ข้อ (แจ้งวัตถุประสงค์ / ขอความยินยอม / เก็บเท่าที่จำเป็น / ลบเมื่อหมดความจำเป็น) **อย่าถอดออก**
3. **ตั้งรหัสแอดมินยาวอย่างน้อย 16 ตัว** และอย่าใช้ซ้ำกับที่อื่น — ใน production ถ้า `JWT_SECRET` สั้นกว่า 32 ตัว แอปจะไม่ยอมสตาร์ท
4. **ต้องผูกบัญชีรับเงินใน LINE LIFF ของ SlipOK ก่อนเปิดใช้จริง** ไม่งั้นสลิปทุกใบโดน error 1014 และเสียโควตาฟรี ๆ
5. **SlipOK แพ็กฟรี 100 สลิป/เดือน** เกินคิด 1 บาท/รายการ ตันที่ยอดเกินสะสม 400 บาท — ดูโควตาได้ที่การ์ดในหน้า dashboard
6. **สำรอง `SECRET_ENC_KEY` ไว้ที่ปลอดภัย** ทำหายแล้วข้อมูลเดิมกู้ไม่ได้เลย
7. **Supabase free tier** จะ pause โปรเจกต์ถ้าไม่มีการใช้งาน 7 วัน
8. **ลูกค้าธนาคารกรุงเทพ/ไทยพาณิชย์** ต้องรอสักครู่ก่อนตรวจสลิปได้ (ข้อจำกัดฝั่งธนาคาร ไม่ใช่บั๊ก) — หน้าเว็บแจ้งไว้แล้ว
9. เอกสาร SlipOK ที่อ้างอิงคือ **v1.13 (28 ก.พ. 2026)** — เช็ค changelog ที่ https://slipok.com/api-documentation/ เป็นระยะ

---

## หมายเหตุด้านความปลอดภัยที่ระบบบังคับไว้

- ข้อมูล `secret` เข้ารหัสก่อนลง DB เสมอ ถอดได้จุดเดียว (`GET /api/admin/orders/{id}`) และเขียน access log ทุกครั้ง
- endpoint สาธารณะทุกตัวไม่มี `answers` / `secrets` / `contact` หลุด (มี automated test `tests/test_no_secret_leak.py`)
- rate limit, security headers, robots disallow, และ fail-fast config validation เปิดใช้แล้ว
- โหมดไม่มี SlipOK (`SLIPOK_ENABLED=false`) ระบบยังทำงานได้ ทุกสลิปเข้า `needs_review` ให้แอดมินยืนยันเอง
