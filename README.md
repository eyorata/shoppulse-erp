# ShopPulse ERP — Multi-Tenant Small Business SaaS ERP & POS

A full-stack, multi-tenant SaaS ERP built with **Next.js (React + Tailwind)**, **FastAPI (Python)**, and **PostgreSQL (with Row-Level Security)**.

## Key Features

- **Zero-Friction Business Templates**: Instant onboarding for **Grocery & Mini-Market** (cooking oil, wheat/teff flour, sugar, milk, etc.), **Pharmacy**, **Hardware**, **Clothing**, and **General Retail**.
- **Weekly, Monthly, Yearly & Custom Comparisons**: Pre-aggregated `daily_sales_summary` + interactive comparison chart for revenue, gross profit, margin %, and orders.
- **Actionable Problem Detection**:
  - Stock Health & Expiry Alerts (low stock + expiring within 30 days)
  - Dead Stock / Slow Movers (0 sales in 30 days + capital tied up)
  - Low-Margin Profit Traps (<12% margin)
  - Cash Variance Trend (Shift Close Z-Report shortages/overages)
  - Top & Bottom Performers
- **Fast POS & Offline Resilience**: Barcode/SKU search, Cash / Telebirr / Bank / Credit (Udhar) payments, offline `localStorage` queue with `client_tx_id` idempotency, and Manager PIN void approvals.
- **Append-Only Stock Ledger & Credit/Vendor Ledgers**: Full `stock_movements` audit trail, customer credit balances, and vendor/distributor payables.
- **SaaS Subscription Tiers & Grace Period**: Starter / Growth / Business plans with seat/SKU/vendor meters and a 7-day read-only grace period on overdue payments.

## Quick Start (Docker Compose)

```bash
docker compose up --build
```

- Frontend: http://localhost:3000
- Backend API Docs: http://localhost:8000/docs

## Local Development

### Backend

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --reload --port 8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```
