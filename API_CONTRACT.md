# Dalss Stock Book — API contract

Base URL: `/api` (backend on port `5000`, Vite dev server proxies `/api`).
All responses are JSON. Errors: `{ "error": "<code>", "message": "<english text>", "field": "<optional field name>" }`
with a proper HTTP status. Auth: `Authorization: Bearer <jwt>` on everything except `GET /api/health`,
`GET /api/auth/users`, `POST /api/auth/login`.

Roles: `manager`, `storekeeper`, `cook`.
Bilingual names are always `{ "en": "Onion", "ta": "வெங்காயம்" }`.
Money is in rupees (Number, 2 decimals). Dates are ISO strings. "Day" boundaries use Asia/Kolkata (IST).

## Models

- **User** `{ _id, name, role, color, lang: "en"|"ta", active }` (pin stored as bcrypt hash `pinHash`, never returned)
- **Item** `{ _id, name:{en,ta}, category: "meat"|"vegetables"|"groceries"|"dairy", unit: "kg"|"g"|"L"|"ml"|"pcs"|"pack", stock:Number, reorderLevel:Number, lastPrice:Number (price per unit), photo:String (emoji or url), active, low:Boolean (virtual: stock < reorderLevel) }`
- **Supplier** `{ _id, name, phone, notes, active }`
- **Dish** `{ _id, name:{en,ta}, photo:String (emoji or url), recipe:[{ item:<Item populated: _id,name,unit>, qty:Number /* per ONE portion, in item unit */ }], active }`
- **Entry** `{ _id, type:"purchase"|"usage"|"dish"|"wastage"|"adjustment", clientId:String (unique, for offline idempotency), user:{_id,name}, date, supplier:{_id,name}|null, dish:{_id,name,photo}|null, portions:Number|null, reason:"spoiled"|"spilled"|"returned"|null, note:String, lines:[{ item:{_id,name,unit,category}, qty:Number, unitPrice:Number, amount:Number }], total:Number, voided:Boolean, createdAt }`
  - purchase: stock += qty, `unitPrice` = price entered, item.lastPrice updated.
  - usage / wastage: stock -= qty, `unitPrice` = item.lastPrice at that moment (cost).
  - dish: lines generated server-side from recipe × portions, stock -= each.
  - adjustment: manual count correction; line.qty = signed difference (new - old).
  - Stock is allowed to go negative (never block a cook), but the response includes `warnings`.

## Endpoints

### Health
- `GET /api/health` → `{ ok: true, db: "connected"|"disconnected" }`

### Auth
- `GET /api/auth/users` → `[{ _id, name, role, color, lang }]` (active users, for name tiles)
- `POST /api/auth/login` `{ userId, pin }` → `{ token, user }` ; 401 `{error:"bad_pin"}`. 5 wrong tries → 429 for 1 minute.
- `GET /api/auth/me` → `{ user }`
- `PATCH /api/auth/me` `{ lang }` → `{ user }`

### Users (manager)
- `GET /api/users` → all users ; `POST /api/users` `{name, role, pin, color, lang}` ; `PUT /api/users/:id` (pin optional) ; `DELETE /api/users/:id` → soft (active=false)

### Items
- `GET /api/items?category=&includeInactive=` → `Item[]` sorted by category then name.en (any role)
- `POST /api/items` (manager) `{ name:{en,ta}, category, unit, reorderLevel, lastPrice, photo, stock? }`
- `PUT /api/items/:id` (manager) ; `DELETE /api/items/:id` (manager, soft)
- `POST /api/items/:id/count` (manager) `{ count, note }` → creates `adjustment` entry, returns `{ item, entry }`

### Suppliers
- `GET /api/suppliers` (any role) ; `POST` / `PUT /:id` / `DELETE /:id` (manager, soft)

### Dishes
- `GET /api/dishes` (any role, recipe items populated) ; `POST` / `PUT /:id` / `DELETE /:id` (manager, soft)

### Entries
- `POST /api/entries` (any role; `purchase` allowed for storekeeper/cook/manager)
  ```json
  { "type":"purchase", "clientId":"uuid", "date":"optional ISO (offline time)",
    "supplier":"id?", "dish":"id?", "portions":20, "reason":"spoiled?", "note":"",
    "lines":[{ "item":"id", "qty":2.5, "unitPrice":40 }] }
  ```
  → 201 `{ entry, items:[updated Item...], warnings:[{item, message}] }`.
  If `clientId` already exists → 200 with the existing entry (idempotent, `duplicate:true`).
  Validation errors → 400 with `field`.
- `GET /api/entries?type=&from=&to=&limit=` → `Entry[]` newest first (default: today, own + all for manager; cooks/storekeepers see all of today's entries too — it is a shared kitchen book)
- `POST /api/entries/:id/undo` → reverses stock, sets voided. Allowed only by same user (or manager) and only within **30 seconds** of createdAt (manager: any time). 410 `{error:"undo_expired"}` after that.

### Reports (manager)
- `GET /api/reports/dashboard?from=&to=` →
  ```json
  { "stockValue": 12345.5, "todaySpend": 2300, "rangeSpend": 15000, "itemsCount": 54,
    "lowStock":[Item...], "spendByDay":[{ "date":"2026-12-12", "amount": 1200 }...] /* 7 days ending `to` (default today) */,
    "todayUsedCost": 900, "todayWasteCost": 120, "recent":[Entry... last 8] }
  ```
- `GET /api/reports/stock?category=&from=&to=` → `[{ item:Item, bought, used, wasted, left }]` (bought/used/wasted are quantities in range; used includes dish deductions; left = current stock)
- `GET /api/reports/daily-cost?from=&to=` →
  `{ days:[{ date, bought, used, wasted, byCategory:{ meat:{bought,used,wasted}, vegetables:{...}, groceries:{...}, dairy:{...} } }], totals:{bought,used,wasted} }` (amounts in ₹)
- `GET /api/reports/supplier-prices?item=` → `[{ date, item:{_id,name,unit}, supplier:{_id,name}, unitPrice, qty }]` newest first (purchase lines, non-voided)
