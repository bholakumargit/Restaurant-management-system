# Restaurant MERN (`restaurant-mern`)

Full-stack restaurant operations, POS, kitchen display, staff scheduling, and traffic-forecasting application built with **MongoDB**, **Express**, **React (Vite)**, and **Node.js**.

---

## Features

- **Authentication & RBAC:** JWT Bearer authentication (`bcryptjs` 12-round password hashing), rate-limited login (`10` attempts / `15m`), and 6 staff roles (`admin`, `manager`, `chef`, `waiter`, `cleaner`, `cashier`).
- **Floor Map & Cleaning Queue:** Live table status (`available`, `occupied`, `dirty`, `cleaning`, `reserved`), party-size table suggestions, guest seating, and a dedicated cleaning queue with wait-time urgency indicators.
- **Orders & Kitchen Display (KDS):** Menu picker with search, category, and seasonal pricing filters; draft orders with kitchen notes; atomic item status transitions (`pending` → `preparing` → `ready` → `served`); chef assignment (manual or least-loaded on-duty chef).
- **Billing & 80mm Receipts:** Paise-accurate tax & service charge calculation (`5%` food tax, `18%` beverage tax, `10%` service charge, proportional pre-tax discounts), atomic daily bill numbers (`BILL-YYYYMMDD-0001`), payment collection (`cash`, `card`, `upi`, `other`), and thermal-style `80mm` print view.
- **Menu & Seasonal Pricing:** Dish CRUD, availability toggles with reasons, archive/restore, and seasonal date windows with `%` or fixed-price discounts.
- **Staff Scheduling & Attendance:** Weekly roster grid, bulk shift assignment, atomic self check-in/check-out, automatic absent/auto-close background jobs, workload tracking, and monthly attendance reports.
- **Analytics & Traffic Forecasting:** Live floor metrics, period-over-period overview, revenue trends, weekday×hour heatmaps, peak/quiet hours, seasonal dish lift analysis, and exponentially decayed traffic/staffing forecasts.

---

## Project Structure

```text
restaurant-mern/
├── .gitignore
├── README.md
├── client/                     # Vite + React 19 + React Router + Axios
│   ├── src/
│   │   ├── components/         # Layout, ProtectedRoute, Modal, Table*, Bill*
│   │   ├── config/             # navigation.js, restaurant.js
│   │   ├── context/            # AuthContext.jsx
│   │   ├── hooks/              # useNow.js, usePolling.js
│   │   ├── pages/              # Dashboard, Tables, Cleaning, Orders, Kitchen, Billing, Menu, Staff, MyShift
│   │   ├── styles/             # index.css (cream/terracotta theme + dark mode + 80mm print)
│   │   └── utils/              # format.js, time.js
└── server/                     # Express + Mongoose (ES modules)
    └── src/
        ├── config/             # db.js, rates.js, attendance.js, forecast.js
        ├── controllers/        # auth, user, table, menu, order, bill, shift, staff, analytics, health
        ├── middleware/         # auth.js (protect, authorize), errorMiddleware.js
        ├── models/             # User, Table, MenuItem, Order, Bill, Shift, Counter
        ├── routes/             # /api/auth, /api/users, /api/tables, /api/menu, /api/orders, /api/bills, /api/shifts, /api/staff, /api/analytics
        └── utils/              # token.js, billing.js, billNumber.js, tableState.js, shiftTime.js, workload.js, shiftJobs.js, trafficData.js, seed.js
```

---

## Prerequisites

- **Node.js** 18+ (tested on Node 26)
- **MongoDB** running locally (e.g. `mongodb://127.0.0.1:27017/restaurant_mern`)

---

## Environment Setup

### 1. Server (`restaurant-mern/server/.env`)

Copy `server/.env.example` to `server/.env`:

```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/restaurant_mern
CLIENT_URL=http://localhost:5173
JWT_SECRET=restaurant_mern_dev_jwt_secret_change_in_prod
JWT_EXPIRES_IN=7d
TZ=Asia/Kolkata
```

### 2. Client (`restaurant-mern/client/.env`)

Copy `client/.env.example` to `client/.env`:

```env
VITE_API_URL=http://localhost:5000/api
```

---

## Installation & Seeding

```bash
# Install server dependencies and seed sample data
cd restaurant-mern/server
npm install
npm run seed

# Install client dependencies
cd ../client
npm install
```

The seed script populates:
- **6 staff accounts** (password for all seeded accounts: `Password123!`):
  - `admin@restaurant.local` (`admin`)
  - `manager@restaurant.local` (`manager`)
  - `chef@restaurant.local` (`chef`)
  - `waiter@restaurant.local` (`waiter`)
  - `cleaner@restaurant.local` (`cleaner`)
  - `cashier@restaurant.local` (`cashier`)
- **6 tables** (`T1`–`T6`), **12 menu items** (including 3 seasonal items), **460 settled orders & paid bills** across 12 weeks, and **228 shifts** (30 past days + today + 7 upcoming days).

---

## Running Locally

Start the backend and frontend in separate terminals:

```bash
# Terminal 1 — Backend API (default http://localhost:5000)
cd restaurant-mern/server
npm run dev

# Terminal 2 — Frontend Client (default http://localhost:5173)
cd restaurant-mern/client
npm run dev
```

To build the client for production:

```bash
cd restaurant-mern/client
npm run build
```

---

## API Overview

| Prefix | Purpose |
| :--- | :--- |
| `GET /api/health` | API and MongoDB connection status |
| `/api/auth` | Login (rate-limited), current user (`/me`), password update |
| `/api/users` | Staff directory, create/update/deactivate, admin password reset |
| `/api/tables` | Floor map, seat/reserve, cleaning queue, suggest best-fit table |
| `/api/menu` | Menu CRUD, seasonal pricing windows, availability toggles, archive/restore |
| `/api/orders` | Create orders, add/void items, kitchen board, atomic status updates, chef assignment |
| `/api/bills` | Generate bills, discounts, reopen order, atomic payment, today summary |
| `/api/shifts` | Self check-in/out, on-duty status, weekly roster, bulk assign, attendance correction |
| `/api/staff` | Monthly attendance aggregation report, live chef/waiter workload |
| `/api/analytics` | Live floor metrics, revenue overview & trends, heatmap, peak hours, seasonal lift, traffic forecast |
