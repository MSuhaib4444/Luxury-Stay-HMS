# Luxury Stay HMS

A full-stack, multi-branch Hotel Management System (HMS) built for **LuxuryStay Hospitality** using MongoDB Atlas, Express, React (Vite), and Node.js. It brings together a public booking website, a self-service guest portal, and a role-based staff operations console supporting multi-currency properties, real-time room and service updates, billing, analytics, and governance.

---

## Tech Stack

- **Frontend:** React 19, Vite 6, Tailwind CSS v4, React Router, TanStack Query, Zustand, React Hook Form + Zod, Framer Motion, Recharts, Socket.IO Client
- **Backend:** Node.js (v20+), Express, MongoDB Atlas (Mongoose), Socket.IO, Zod, JWT + 2FA, Winston, PDFKit, ExcelJS, Nodemailer, Node-Cron, Swagger UI

---

## Getting Started

### Prerequisites

- **Node.js** v20 or higher
- **npm** v9 or higher
- **Git**
- A **MongoDB Atlas** (or local MongoDB) connection string

### 1. Clone the Repository

```bash
git clone <repository-url>
cd luxury-stay-hms
```

### 2. Install Dependencies

This project uses npm workspaces (`client` and `server`). Install all dependencies from the repository root:

```bash
npm install
```

### 3. Configure Environment Variables

Copy the example environment file and populate your values:

```bash
cp server/.env.example server/.env
```

*(On Windows PowerShell: `Copy-Item server\.env.example server\.env`)*

Open `server/.env` and set at least `MONGODB_URI`, `JWT_ACCESS_SECRET`, and `JWT_REFRESH_SECRET` (never commit `.env` files).

| Variable | Description | Default |
| --- | --- | --- |
| `NODE_ENV` | Runtime mode (`development` or `production`) | `development` |
| `PORT` | Express API port | `5000` |
| `CLIENT_URL` | Allowed CORS origin(s) for the frontend | `http://localhost:5173` |
| `MONGODB_URI` | MongoDB Atlas connection URI *(required)* | — |
| `JWT_ACCESS_SECRET` | Secret key for signing access tokens *(required)* | — |
| `JWT_REFRESH_SECRET` | Secret key for signing refresh tokens *(required)* | — |
| `ACCESS_TOKEN_TTL` | Access token lifetime | `15m` |
| `REFRESH_TOKEN_TTL` | Refresh token lifetime | `7d` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Outbound SMTP email configuration | — |
| `PAYMENT_MODE` | Payment provider mode (`simulated` built-in provider) | `simulated` |
| `PAYMENT_SIM_LATENCY_MS` | Artificial latency for simulated card payments | `1500` |
| `PAYMENT_3DS_CODE` | OTP code that approves simulated 3-D Secure challenges | `123456` |
| `ENABLE_JOBS` | Enable scheduled background cron jobs (`true` / `false`) | `false` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Initial Super Admin credentials for `npm run create-admin` | — |
| `SEED_DEMO_PASSWORD` | Password assigned to all seeded demo accounts | `LuxuryStay#2026` |

*(Optional)* Enable the bundled pre-commit hook to prevent accidental `.env` or MongoDB URI commits:

```bash
git config core.hooksPath .githooks
```

### 4. Seed Dummy Data

Populate the database with three multi-currency branches (**Dubai `DXB` / AED**, **Karachi `KHI` / PKR**, **Lahore `LHE` / PKR**), 15 room types, 120 physical rooms, staff across all roles, guest profiles, 6 months of historical stays, invoices, housekeeping/maintenance activity, and a live operational state for today:

```bash
npm run seed
```

To wipe all application collections and rebuild the dataset from scratch:

```bash
npm run seed:reset
```

> **Note:** Both seed commands refuse to run when `NODE_ENV=production` unless `--allow-production` is passed. Alternatively, if you want a clean database with only a Super Admin account, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `server/.env` and run `npm run create-admin`.

### 5. Where to Find Dummy Credentials

Every time `npm run seed` or `npm run seed:reset` completes, it generates two up-to-date credential and walkthrough guides directly from the live database:

- **`DEMO-ACCESS.md`** — Full Markdown table of every seeded staff and guest account, branch assignment, landing route, and simulated test card numbers.

**Quick-Start Demo Logins** (sign in at `http://localhost:5173/login`; default password is `LuxuryStay#2026` or your `SEED_DEMO_PASSWORD`):

| Role | Email | Branch | Landing Route |
| --- | --- | --- | --- |
| Super Admin | `admin@luxurystay.example` | All Branches | `/console/dashboard` |
| Branch Manager | `manager.khi@luxurystay.example` | KHI | `/console/dashboard` |
| Receptionist | `reception1.khi@luxurystay.example` | KHI | `/console/front-desk` |
| Housekeeping Supervisor | `hk.supervisor.khi@luxurystay.example` | KHI | `/console/housekeeping` |
| Maintenance Technician | `technician2.dxb@luxurystay.example` | DXB | `/console/maintenance` |
| Accountant | `accountant.khi@luxurystay.example` | KHI | `/console/finance` |
| Service Staff | `roomservice.dxb@luxurystay.example` | DXB | `/console/services` |
| Guest (In-House) | `rashid.almansoori@guestmail.example` | Guest Portal | `/portal` |

**Simulated Payment Test Cards** (no external gateway required):
- **Approved:** `4242 4242 4242 4242` or `5555 5555 5555 4444`
- **Declined:** `4000 0000 0000 0002`
- **3-D Secure Challenge:** `4000 0000 0000 3220` (enter OTP `123456` to approve)
- **Insufficient Funds:** `4000 0000 0000 9995`
- **Expired Card:** `4000 0000 0000 0069`

### 6. Run the Project

Start both the React client and Express API concurrently in development mode:

```bash
npm run dev
```

- **Frontend App:** [http://localhost:5173](http://localhost:5173)
- **Backend API:** [http://localhost:5000/api/v1/health](http://localhost:5000/api/v1/health)
- **API Documentation (Swagger / OpenAPI):** [http://localhost:5000/api/docs](http://localhost:5000/api/docs)

---

## Key Features

### Public Website & Online Booking
- Multi-branch property showcase, room detail galleries, offers, services, FAQ, contact enquiries, and legal pages.
- Real-time availability search and multi-step booking wizard with timed inventory holds, add-on extras, promo code validation, and simulated card / Pay-at-Hotel checkout.

### Guest Self-Service Portal & Loyalty
- Personal dashboard for upcoming, in-house, and past stays with downloadable confirmation PDFs and `.ics` calendar invites.
- Digital pre-check-in (arrival time, preferences, ID document upload), live folio viewing and online invoice settlement, in-room dining/service ordering, issue reporting, post-stay reviews, and tiered loyalty points tracking/redemption.
- Self-service GDPR privacy controls (data export, consent management, and erasure requests).

### Front Desk & Reservations
- Interactive drag-and-resize reservation tape chart, arrivals/departures/in-house day lists, and multi-room staff reservation wizard.
- Guided check-in and check-out workflows, walk-in check-ins, room changes, stay extensions, early departures, late check-out approvals, shift handovers, and printable registration cards.

### Rooms, Inventory & Live Room Rack
- Room type catalog with amenities, occupancy rules, and branch-level physical room inventory (including bulk room creation).
- Real-time Socket.IO room rack tracking all 8 room statuses (`Available`, `Ready`, `Reserved`, `Occupied`, `Dirty`, `Cleaning`, `Maintenance`, `Out of Order`) with transition validation.

### Dynamic Pricing, Rate Plans & Promotions
- Multi-currency rate plans, seasonal/event overrides, weekend/length-of-stay/early-bird/loyalty rate rules, corporate negotiated rates, and promo codes (with usage and date limits).
- Interactive quote calculator and automated occupancy-based dynamic pricing suggestions with manager approval workflow.

### Billing, Invoicing & Night Audit
- Guest folios with itemized charges, adjustments, split/partial payments, pre-authorizations, and immutable finalized PDF/HTML tax invoices with credit notes.
- Refund approval queue, cashier shift cash-ups, corporate city ledger aging, and end-of-day Night Audit (room charge posting, no-show sweep, unpaid folio flagging, and business day lock/reopen).

### Housekeeping, Maintenance & Guest Services
- **Housekeeping:** Supervisor dispatch board, mobile housekeeper checklists, room inspection pass/reject flow, supply inventory with low-stock alerts, deep-clean schedules, and lost-and-found log.
- **Maintenance:** Ticket board with SLA countdowns, technician work logs, parts/cost tracking, preventive maintenance schedules, and room impact (`Maintenance` / `Out of Order`) integration.
- **Guest Services:** Department queues (In-Room Dining, Spa, Laundry, Transport/Chauffeur dispatch), service catalog manager, and scheduled wake-up call board.

### Feedback, Notifications & Analytics
- **Feedback & Reputation:** Tokenized post-stay review invitations, NPS gauge, sentiment/theme breakdown, moderation, public replies, and complaint follow-up tracking.
- **Notifications:** Real-time Socket.IO notification bell, customizable email templates with live preview, broadcast announcements, and per-user preferences.
- **Reports & Forecasting:** Executive KPI dashboard, occupancy heatmaps, booking funnel, anomaly detection, 180-day occupancy forecasting with walk-forward backtesting, and CSV/Excel/PDF report exports.

### Multi-Branch Administration, Security & Governance
- Role-Based Access Control (RBAC) with granular permissions matrix, branch-scoped staff access, JWT access/refresh token rotation, optional email 2FA, idle timeout, and Do-Not-Rent guest flagging + duplicate guest profile merging.
- Immutable audit log explorer, GDPR privacy request queue, automated gzip + SHA-256 database backups/restore, data retention policies, and maintenance-mode banner controls.

---

## Available Scripts

| Script | Scope | Description |
| --- | --- | --- |
| `npm run dev` | Root | Runs `client` (port `5173`) and `server` (port `5000`) concurrently |
| `npm run build` | Root | Builds the production React bundle in `client/dist` |
| `npm run lint` | Root | Runs ESLint across both workspaces |
| `npm run format` | Root | Formats source files with Prettier |
| `npm run format:check` | Root | Verifies formatting without modifying files |
| `npm run create-admin` | Root | Bootstraps an initial Super Admin from `server/.env` |
| `npm run seed` | Root | Seeds multi-branch demo data and generates `docs/DEMO-ACCESS.*` |
| `npm run seed:reset` | Root | Clears collections and re-seeds demo data cleanly |
| `npm run dev --workspace=client` | Client | Starts only the Vite dev server |
| `npm run dev --workspace=server` | Server | Starts only the Express API with Nodemon |

---

## Project Structure

```text
luxury-stay-hms/
├── client/                 # React + Vite frontend
│   ├── public/             # Static media assets
│   └── src/
│       ├── app/            # App entry, layouts, auth store, route guards
│       ├── features/       # Modular domain features (public, portal, front-desk, billing, etc.)
│       ├── shared/         # Reusable UI primitives, HTTP client, motion toolkit, tokens
│       └── styles/         # Tailwind v4 theme tokens and global styles
├── server/                 # Node.js + Express backend
│   └── src/
│       ├── config/         # Environment validation, MongoDB connection, permissions, settings schema
│       ├── controllers/    # HTTP request handlers
│       ├── docs/           # OpenAPI / Swagger configuration
│       ├── events/         # Domain event bus and cross-module listeners
│       ├── jobs/           # Scheduled cron jobs
│       ├── middleware/     # Auth, RBAC, validation, security, logging, error handling
│       ├── models/         # Mongoose schemas
│       ├── routes/         # Express routers and route-level OpenAPI docs
│       ├── seed/           # Multi-step demo seeder and DEMO-ACCESS generator
│       ├── services/       # Business logic, payments, PDF/Excel exports, forecasting
│       ├── sockets/        # Socket.IO namespaces and branch/user rooms
│       ├── utils/          # Audit, CSV, ICS, JWT, money, redaction, response helpers
│       └── validators/     # Zod request validation schemas
├── LICENSE                 # Apache License 2.0
└── package.json            # Monorepo workspace scripts
```

---

## License

This project is licensed under the **Apache License 2.0** — see the [LICENSE](LICENSE) file for full details.

## Author

This project is made entirely by Muhammad Suhiab Raza.
