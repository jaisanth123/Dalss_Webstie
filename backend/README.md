# Dalss Time Park — Stock Book Backend

Node.js + Express + MongoDB API for the Dalss Time Park Restaurant and Cafe kitchen stock book.

## Quick start (with your own MongoDB)

```bash
cd backend
cp .env.example .env
# Edit .env and paste your MONGODB_URI
npm install
npm run seed        # loads demo staff, items, suppliers, dishes & 10-day history
npm run dev         # starts API on http://localhost:5000
```

Low-stock emails are optional. Set `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASS`, and `MAIL_FROM` for your SMTP provider, plus `LOW_STOCK_EMAIL_TO` for the manager. `LOW_STOCK_DIGEST_TIME` controls the daily summary time in IST (default `09:00`). Keep SMTP credentials private and never commit `.env`.

## Instant demo (no MongoDB installed)

```bash
npm run dev:mem     # boots an in-memory MongoDB and seeds demo data automatically
```

## Demo PINs

| Name | Role | PIN | Default language |
| --- | --- | --- | --- |
| Dalss Owner | Manager | `1234` | English |
| Murugan | Store keeper | `2222` | Tamil |
| Lakshmi | Cook | `3333` | Tamil |
| Ravi | Cook | `4444` | Tamil |

## Production

Build the frontend (`cd ../Frontend && npm run build`) and run `npm start` in `backend/`. Express automatically serves `Frontend/dist` with SPA fallback.
