# Migrations Playbook (Payload + Postgres)

คู่มือลงมือทำเรื่อง schema change / migration สำหรับโปรเจกต์ App — เขียนจากการซ้อมจริงทุกเคส
กฎหลักอยู่ใน [`AGENTS.md`](../AGENTS.md) แล้ว เอกสารนี้คือ **ภาคปฏิบัติ step-by-step + ตัวอย่างหลายเคส**

> สแต็ก: Payload v3.x + `@payloadcms/db-postgres` (Drizzle) + Postgres 17 (Docker container `payload_site_postgres`, port 5433)
> prod รัน migration อัตโนมัติตอน boot ผ่าน `prodMigrations` ใน `payload.config.ts` (deploy = push branch `prd-X.Y.Z` → CI → Docker Compose บน VPS; ดู `deploy/README.md`)

---

## 0. โมเดลความคิด (อ่านก่อนเสมอ)

```
DEV (เครื่องเรา)                          PROD (เซิร์ฟเวอร์)
─────────────────                         ──────────────────
DATABASE_URI = localhost                  creds อยู่ใน secret ของ deploy platform เท่านั้น
Drizzle push (auto-sync)        ≠          prodMigrations รันตอน app boot
treat เป็น sandbox ทิ้งได้                 ข้อมูลจริง — ห้ามหาย
ไม่ต้องรัน migrate                         migration file = สิ่งเดียวที่ไปถึง prod
```

**กฎเหล็ก 3 ข้อ**

1. **push (dev) กับ migrate ห้ามผสมบน DB เดียวกัน** — dev ใช้ push อย่างเดียว, prod ใช้ migration อย่างเดียว
2. **เครื่องเราเข้า prod ไม่ได้** — `DATABASE_URI` ในเครื่อง = localhost เสมอ ไม่มีคำสั่งใดยิงถึง prod
3. **หน้าที่เราคือผลิต migration _file_** — มันรันกับ prod ตอน deploy เท่านั้น

---

## 1. Quick decision — เปลี่ยน schema แล้วต้องทำอะไร?

```
แก้ field/collection/global/block ใน config
        │
        ▼
[1] npm run payload -- generate:types   ← types ใน @/payload-types จะ stale ถ้าไม่ทำ
        │
        ▼
iterate ใน dev (push sync ให้อัตโนมัติ — add/rename/drop ได้อิสระ)
        │
        ▼  feature นิ่งแล้ว / กำลังจะเปิด PR
[2] การเปลี่ยนนี้ destructive ไหม? (ดูตาราง §2)
        │
   ┌────┴─────────────────────────┐
   │ Additive ล้วน                │ Destructive (มีข้อมูลเดิมเสี่ยงหาย)
   ▼                              ▼
migrate:create               migrate:create แล้ว **hand-edit เติม backfill**
→ commit                     → อ่าน SQL → ซ้อมบน rehearsal DB (§7) → ใส่ ack → commit
```

**Definition of done ของ schema change** = ก่อนเปิด PR รัน:

```bash
git diff --name-only main -- src/collections src/globals src/blocks
```

ถ้ามีไฟล์ขึ้นมา → PR นี้ **ต้อง** มีไฟล์ใน `src/migrations/` ด้วย (schema + migration ไปด้วยกันใน PR เดียว)

---

## 2. ตารางตัดสินใจ: ต้อง backfill ไหม?

| การเปลี่ยน                                        | destructive? | ต้อง backfill?                                               | gate (`check:migrations`)              |
| ----------------------------------------------- | ------------ | ----------------------------------------------------------- | -------------------------------------- |
| เพิ่ม collection / table ใหม่                      | ไม่           | ไม่                                                          | ผ่าน                                    |
| เพิ่ม field nullable                              | ไม่           | ไม่                                                          | ผ่าน                                    |
| เพิ่ม field `required` (NOT NULL) บน table ที่มีข้อมูล | ⚠️           | **ใช่** (ใส่ default หรือ backfill ไม่งั้น migration error ตอนรัน) | ผ่าน (ไม่มี DROP) แต่จะ **fail ตอน apply** |
| rename field                                    | ✅           | **ใช่**                                                      | FAIL (DROP COLUMN)                     |
| เปลี่ยน type ของ field                            | ✅           | **ใช่**                                                      | อาจ FAIL                               |
| `array` → `upload hasMany` (และ restructure อื่น) | ✅           | **ใช่ (บางส่วน)** + ยอมรับ loss                                | FAIL (DROP TABLE)                      |
| ลบ field ที่ "ทิ้งได้จริง"                            | ✅           | ไม่ (ack)                                                    | FAIL จนกว่าจะใส่ ack                     |

> **สำคัญ:** "ต้อง backfill ไหม" ตอบได้จาก **migration files ที่ commit แล้ว** (ไฟล์พวกนั้น = โครง prod) ไม่ต้องเปิด prod ดู
> แต่ migration **บอก data shape ไม่ได้** (NULL จริง, ค่าซ้ำ, จำนวนแถว) → field free-form ต้อง verify backfill กับ prod copy ที่ restore มา

---

## 3. คำสั่งที่ใช้

```bash
npm run payload -- generate:types     # sync @/payload-types หลังแก้ config (ทำทุกครั้ง)
npm run migrate:create -- <name>      # สร้างไฟล์ migration (diff config vs snapshot) — เขียนไฟล์อย่างเดียว*
npm run migrate:status                # ดูว่า migration ไหนรันแล้ว (prod-style ledger)
npm run check:migrations              # build gate — block DROP/TRUNCATE ที่ไม่ ack
npm run build                         # = check:migrations && next build
# migrate / migrate:down ไม่มี npm script — เรียกผ่าน payload โดยตรง (ดู §7, §8)
```

> _\*Gotcha:_ `migrate:create` บน dev **boot Payload → push พ่วงด้วย** ก่อนเขียนไฟล์ → dev DB จะถูก sync ตาม config ปัจจุบัน ไม่ใช่คำสั่ง "อ่านอย่างเดียว"

---

## 4. Gotchas ที่ทำให้พลาด (ค้นจากการซ้อมจริง)

1. **`migrate:create` ก็ push** — ดูข้างบน อย่าแปลกใจถ้า dev DB เปลี่ยนหลังรัน
2. **`payload migrate` CLI อ่าน migration จาก _ไดเรกทอรี_ `src/migrations/` ไม่ใช่ `index.ts`**
   - `index.ts` ใช้กับ `prodMigrations` (runtime/prod) เท่านั้น
   - จะ "ปิด" migration สำหรับ CLI ต้อง **ลบไฟล์** การแก้ `index.ts` อย่างเดียว CLI ไม่สนใจ
   - ถ้าไฟล์ในโฟลเดอร์ ≠ รายการใน `index.ts` → **dev (CLI) กับ prod (runtime) จะรันไม่เหมือนกัน** ปกติ `migrate:create` ดูแลให้ sync เอง แต่ถ้า hand-write ต้องคุมเอง
3. **structural change เด้ง TTY prompt** — rename field / `array`→`upload` ทำให้ Drizzle ถาม `create or rename?` ซึ่งไม่มี TTY (agent/CI) จะค้างหรือล้ม → ต้อง **hand-write** หรือรันในเทอร์มินัลจริง
4. **`migrate:create` per save ไม่ใช่ workflow** — ปล่อย push ทำงานระหว่าง dev สร้าง migration **ครั้งเดียวตอนจบ**
5. **migration ที่ deploy แล้ว = immutable** — ห้ามแก้/ลบ/เปลี่ยนชื่อ สร้างใหม่เสมอ
6. **rollback ไม่ใช่ปุ่มกู้ข้อมูล** — `migrate:down` รัน `down()`; ถ้า source column ถูก drop ไปแล้ว down() ก็กู้ค่ากลับไม่ได้

---

## 5. โครง migration file

```ts
import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  // db.execute(sql`...`)        ← raw SQL (เหมาะกับ DDL + bulk UPDATE)
  // payload.update({ ..., req }) ← Local API (ต้องส่ง req เพื่อ join transaction เดียวกัน)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  // ย้อน up() — schema **และ data** (ดู §6 Case C/down)
}
```

- Payload ห่อแต่ละ migration ด้วย **transaction เดียว** → ถ้า `up()` throw = rollback ทั้งก้อน, ledger ไม่ขยับ, DB ไม่เปลี่ยน (พิสูจน์แล้ว — deploy ที่พังจะปลอดภัย)
- backfill ผ่าน Local API ต้องส่ง `req` ทุก call ไม่งั้นมันไม่อยู่ใน transaction เดียวกัน

---

## 6. เคสตัวอย่าง Step-by-step

ทุกเคสสมมุติ collection `playground` ที่มี field `note` (text) และ prod มีข้อมูลอยู่แล้ว

---

### Case A — เพิ่ม field nullable (additive, ไม่ต้อง backfill)

ตัวอย่าง: เพิ่ม `subtitle` (text, optional)

```
1. แก้ config: เพิ่ม { name: 'subtitle', type: 'text' }
2. npm run payload -- generate:types
3. iterate ใน dev (push สร้างคอลัมน์ให้)
4. npm run migrate:create -- add_playground_subtitle
5. เปิดไฟล์ดู → ควรมีแค่ ALTER TABLE ... ADD COLUMN "subtitle" varchar;
6. npm run check:migrations   → ✓ ผ่าน
7. commit ไฟล์ migration + config ใน PR เดียว
```

จบ — ไม่มี data เสี่ยง

---

### Case B — เพิ่ม field `required` บน table ที่มีข้อมูล (ต้อง default หรือ backfill)

ตัวอย่าง: เพิ่ม `status` (text, required)

ปัญหา: auto-gen จะออก `ADD COLUMN "status" varchar NOT NULL;` → **รันบน prod ที่มีแถวอยู่แล้วจะ error** (แถวเก่าไม่มีค่า)

วิธีที่ถูก — hand-edit ให้เพิ่มแบบ nullable + backfill + ค่อยบังคับ NOT NULL:

```ts
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "playground" ADD COLUMN "status" varchar;`)
  await db.execute(sql`UPDATE "playground" SET "status" = 'draft' WHERE "status" IS NULL;`)
  await db.execute(sql`ALTER TABLE "playground" ALTER COLUMN "status" SET NOT NULL;`)
}
```

```
1-3. เหมือน Case A
4. migrate:create -- add_playground_status
5. hand-edit ตามด้านบน (เพิ่ม UPDATE + SET NOT NULL)
6. check:migrations → ✓ (ไม่มี DROP)  ⚠️ แต่ถ้าไม่ backfill จะไม่ fail ตอน build — จะ fail ตอน apply บน prod เท่านั้น ระวัง!
7. ซ้อมบน rehearsal DB (§7) ให้ชัวร์ว่า apply ผ่านกับข้อมูลจริง
8. commit
```

---

### Case C — rename field (ต้อง backfill) → ใช้ expand→contract (zero-downtime)

ตัวอย่าง: rename `note` → `summary` โดยไม่ให้ข้อมูลหาย

ทำไมไม่ทำทีเดียว: ถ้า one-shot `ADD summary; copy; DROP note;` — data ปลอดภัย (atomic) แต่ระหว่าง rolling deploy app instance เก่าที่ยังอ่าน `note` จะพังทันทีที่ note หาย → **มี downtime window**

วิธี zero-downtime = แยก 2 deploy:

**Deploy 1 — EXPAND (additive, ไม่มี downtime):**

```ts
// migration: pg_expand
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "playground" ADD COLUMN "summary" varchar;`)
  await db.execute(sql`UPDATE "playground" SET "summary" = "note";`) // backfill, เก็บ note ไว้
}
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "playground" DROP COLUMN "summary";`)
}
```

→ ตอนนี้ `note` + `summary` อยู่ด้วยกัน ทั้งคู่มีข้อมูล: app เก่า (อ่าน note) + ใหม่ (อ่าน summary) รันพร้อมกันได้
→ แก้โค้ดแอปให้ใช้ `summary` แล้ว ship

**Deploy 2 — CONTRACT (หลังมั่นใจว่าไม่มีโค้ดอ่าน note แล้ว):**

```ts
// migration: pg_contract
// reviewed-destructive: note ถูก backfill เข้า summary ใน pg_expand แล้ว ไม่มีโค้ดอ่าน note → drop ปลอดภัย
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "playground" DROP COLUMN "note";`)
}
export async function down({ db }: MigrateDownArgs): Promise<void> {
  // ⚠️ down() ต้อง backfill ย้อนเอง — ADD เฉยๆ จะได้ note = NULL
  await db.execute(sql`ALTER TABLE "playground" ADD COLUMN "note" varchar;`)
  await db.execute(sql`UPDATE "playground" SET "note" = "summary";`)
}
```

```
Deploy 1: hand-write pg_expand → check:migrations ✓ (additive) → commit → deploy
(แก้โค้ดแอปให้อ่าน summary → deploy)
Deploy 2: hand-write pg_contract + ack → check:migrations ✓ → commit → deploy
```

ถ้าจะทำทีเดียวแบบ atomic (ยอมรับ downtime window สั้นๆ): รวม ADD+UPDATE+DROP ใน up() เดียว + ใส่ ack

---

### Case D — `array` → `upload hasMany` (hand-write บังคับ + backfill บางส่วน + ยอมรับ loss)

ตัวอย่าง: field `gallery` จาก `array [{ image, caption }]` → `upload hasMany`

โครงตารางจริงที่ Payload ใช้ (รู้จากการซ้อม):

- array → ตารางลูก **`playground_gallery`**: `_order, _parent_id, id varchar, image_id→media, caption`
- upload hasMany → ตาราง **`playground_rels`**: `id, order, parent_id, path, media_id→media` (ไม่มีที่เก็บ caption!)

**ทำไม auto-gen ไม่ได้:** `migrate:create` เด้ง TTY prompt `Is playground_rels created or renamed?` และ**ทั้งสองตัวเลือกผิด** (create = rels ว่าง ข้อมูลหาย / rename = คอลัมน์คนละชุด) → **ต้อง hand-write**

```ts
// reviewed-destructive: image refs ย้ายเข้า rels แล้ว; caption ตั้งใจทิ้ง (upload-hasMany ไม่มี field รองรับ)
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`CREATE TABLE "playground_rels" (
    "id" serial PRIMARY KEY NOT NULL,
    "order" integer,
    "parent_id" integer NOT NULL,
    "path" varchar NOT NULL,
    "media_id" integer
  );`)
  // backfill: ย้าย image references + ลำดับ (caption ไม่มีปลายทาง → หาย)
  await db.execute(sql`INSERT INTO "playground_rels" ("order","parent_id","path","media_id")
    SELECT "_order", "_parent_id", 'gallery', "image_id" FROM "playground_gallery";`)
  await db.execute(sql`DROP TABLE "playground_gallery";`)
  // + FK/index ตามที่ Payload คาดหวัง (ดู up() ของ migrate:create รอบ additive เป็น reference)
}
```

```
1. แก้ config: gallery เป็น { type: 'upload', relationTo: 'media', hasMany: true }
2. generate:types
3. ⚠️ อย่าพยายาม migrate:create (มันเด้ง prompt) — hand-write ไฟล์เอง
4. ดูโครง _rels ที่ Payload ต้องการ: ชั่วคราวสร้าง field upload hasMany เปล่าๆ ใน collection อื่น แล้ว migrate:create ดู DDL ของ _rels เป็น reference
5. check:migrations → FAIL (DROP TABLE) → ใส่ ack หลัง verify
6. ซ้อมบน rehearsal DB ว่า refs ย้ายครบ (§7)
7. commit + วางแผน: caption ที่อยากเก็บต้อง export ก่อน หรือยอมรับว่าหาย
```

> caption ที่หาย **seed กลับไม่ได้** ถ้ามันเป็นข้อมูล user — ไม่มี source ตัดสินใจตั้งแต่ขั้นออกแบบ ไม่ใช่ตอน deploy

---

### Case E — ลบ field ที่ทิ้งได้จริง (ack ตรงๆ)

ตัวอย่าง: ลบ `note` ที่ไม่มีใครใช้

```ts
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "playground" DROP COLUMN "note";`)
}
```

```
1-4. แก้ config (ลบ field) → generate:types → migrate:create -- drop_playground_note
5. check:migrations → FAIL
6. ตัดสินใจจริงๆ ว่า note ทิ้งได้ (ไม่มี consumer, ค่าไม่มีประโยชน์)
7. ใส่ comment บนไฟล์: // reviewed-destructive: note ไม่มี consumer ค่าทิ้งได้
8. check:migrations → ✓
```

> **อย่าใส่ ack เพื่อปิดปาก gate** — ใส่ต่อเมื่อข้อมูลถูกจัดการจริง (backfill แล้ว หรือพิสูจน์ว่าว่าง/ใหม่/ทิ้งได้)

---

## 7. การซ้อม prod ก่อนจริง (prod-rehearsal recipe) ⭐

ใช้ก่อน deploy destructive change ทุกครั้ง — รัน `payload migrate` runner **ตัวจริง** (code path เดียวกับ prod boot) บน DB ทิ้งได้ ไม่แตะ dev/prod

```bash
# 1. สร้าง DB พี่น้องในคอนเทนเนอร์เดิม (แยกคำสั่ง DROP/CREATE — รวมบรรทัดเดียวจะ error transaction block)
docker exec payload_site_postgres psql -U app -d app -c "DROP DATABASE IF EXISTS app_prodtest;"
docker exec payload_site_postgres psql -U app -d app -c "CREATE DATABASE app_prodtest;"

# 2. env ชี้ DB ทดสอบ (ยังเป็น localhost → assertLocalDb ผ่าน, secret ไม่รั่ว)
sed 's#:5433/app#:5433/app_prodtest#' .env > .env.migtest

# 3. apply migration จาก 0 (runner จริง ไม่ push)
node --env-file=.env.migtest --import tsx node_modules/.bin/payload migrate

# 4. seed ข้อมูลตัวแทน "prod" (ผ่าน psql หรือ seed script ที่ชี้ .env.migtest)
docker exec payload_site_postgres psql -U app -d app_prodtest -c "INSERT INTO playground (name,note) VALUES ('A','x'),('B','y');"

# 5. เพิ่ม migration ใหม่ (ไฟล์ + index.ts) แล้ว migrate อีกรอบ → จำลอง deploy ถัดไป
node --env-file=.env.migtest --import tsx node_modules/.bin/payload migrate

# 6. verify ข้อมูลถูกย้าย/ไม่หาย + ดู ledger
docker exec payload_site_postgres psql -U app -d app_prodtest -c "SELECT * FROM playground;"
node --env-file=.env.migtest --import tsx node_modules/.bin/payload migrate:status

# 7. ทิ้ง
rm .env.migtest
docker exec payload_site_postgres psql -U app -d app -c "DROP DATABASE IF EXISTS app_prodtest;"
```

> เคล็ด: ถ้าจะ verify backfill กับข้อมูลจริง ให้ restore prod backup เข้า `app_prodtest` แทนการ seed ในขั้นที่ 4
> **อย่าลืม:** CLI อ่านไฟล์จากโฟลเดอร์ — migration ที่ยังไม่อยากให้รันต้อง**ลบไฟล์ออก** ไม่ใช่แค่เอาออกจาก index.ts

---

## 8. Rollback (`migrate:down`) — รู้ก่อนใช้

```bash
node --env-file=.env --import tsx node_modules/.bin/payload migrate:down   # ย้อน batch ล่าสุด
```

- `migrate:down` รัน `down()` ของ **batch ล่าสุด** (1 `migrate` run = 1 batch; ถ้าหลาย migration อยู่ batch เดียวจะย้อนหมด)
- `down()` ต้อง **backfill ย้อนทาง** เอง ไม่ใช่แค่ย้อน schema (ดู Case C/down)
- **บน prod ระวัง:** เป็นการแก้ schema ย้อน + ถ้า source data หายไปแล้ว down() กู้ไม่ได้ → backup ก่อนเสมอ
- migration ที่ deploy แล้วถือว่า immutable — ปกติแก้ปัญหาด้วยการ **สร้าง migration ใหม่ไปข้างหน้า** ดีกว่า migrate:down บน prod

---

## 9. Checklist ก่อนเปิด PR (schema change)

- [ ] `npm run payload -- generate:types` แล้ว typecheck ผ่าน
- [ ] `git diff --name-only main -- src/collections src/globals src/blocks` มีไฟล์ → ต้องมี `src/migrations/` ใน PR นี้ด้วย
- [ ] migration เป็น destructive ไหม → ถ้าใช่ hand-edit เติม backfill + อ่าน SQL ทุกบรรทัด
- [ ] `npm run check:migrations` ผ่าน (ack ใส่เฉพาะเมื่อ data ถูกจัดการจริง)
- [ ] ซ้อมบน rehearsal DB แล้ว (§7) — โดยเฉพาะ field free-form / destructive
- [ ] backup prod ก่อน deploy destructive change
- [ ] migration ไม่เคย deploy = แก้/ลบได้; deploy แล้ว = immutable สร้างใหม่เท่านั้น

---

## อ้างอิง

- กฎเต็ม: [`AGENTS.md`](../AGENTS.md) → "Database & schema changes" + "Production database — hard rules"
- gate: [`scripts/check-migrations.ts`](../scripts/check-migrations.ts)
- prod guard: [`scripts/lib/assert-local-db.ts`](../scripts/lib/assert-local-db.ts)
- Payload docs: database/migrations.mdx, database/postgres.mdx (v3.85)
