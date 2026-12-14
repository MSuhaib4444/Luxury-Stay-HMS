# Luxury Stay HMS — Demo & Examiner Access

Demo accounts and seeded test data for non-production use only (generated directly from the live database records).

## PART 1 - LOGIN CREDENTIALS

- **Login Page:** [http://localhost:5173/login](http://localhost:5173/login)
- **API Documentation (Swagger / OpenAPI):** [http://localhost:5000/api/docs](http://localhost:5000/api/docs) (`/api/docs`)
- **Demo Payment Test Cards:** Use `4242 4242 4242 4242` or `5555 5555 5555 4444` for approved payments, `4000 0000 0000 0002` for declined, `4000 0000 0000 3220` for 3-D Secure (`123456` succeeds), `4000 0000 0000 9995` for insufficient funds, and `4000 0000 0000 0069` for expired card.

| Role                    | Full Name          | Email                                  | Password          | Branch       | Landing Page            | Capabilities                                                                                                           |
| ----------------------- | ------------------ | -------------------------------------- | ----------------- | ------------ | ----------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Super Admin             | Ibrahim Sheikh     | `admin@luxurystay.example`             | `LuxuryStay#2026` | All Branches | `/console/dashboard`    | Full multi-branch control: system settings, roles, audit logs, GDPR privacy, backups and all operations.               |
| Branch Manager          | Khalid Al Suwaidi  | `manager.dxb@luxurystay.example`       | `LuxuryStay#2026` | DXB          | `/console/dashboard`    | Oversees branch KPIs, pricing approvals, high-value refunds, complaint follow-ups and team schedules.                  |
| Branch Manager          | Farhan Siddiqui    | `manager.khi@luxurystay.example`       | `LuxuryStay#2026` | KHI          | `/console/dashboard`    | Oversees branch KPIs, pricing approvals, high-value refunds, complaint follow-ups and team schedules.                  |
| Branch Manager          | Omar Butt          | `manager.lhe@luxurystay.example`       | `LuxuryStay#2026` | LHE          | `/console/dashboard`    | Oversees branch KPIs, pricing approvals, high-value refunds, complaint follow-ups and team schedules.                  |
| Receptionist            | Layla Haddad       | `reception1.dxb@luxurystay.example`    | `LuxuryStay#2026` | DXB          | `/console/front-desk`   | Manages reservations, room assignments, front desk check-in/check-out, folios and wake-up calls.                       |
| Receptionist            | Rohan Mehta        | `reception2.dxb@luxurystay.example`    | `LuxuryStay#2026` | DXB          | `/console/front-desk`   | Manages reservations, room assignments, front desk check-in/check-out, folios and wake-up calls.                       |
| Receptionist            | Sana Malik         | `reception1.khi@luxurystay.example`    | `LuxuryStay#2026` | KHI          | `/console/front-desk`   | Manages reservations, room assignments, front desk check-in/check-out, folios and wake-up calls.                       |
| Receptionist            | Danish Qureshi     | `reception2.khi@luxurystay.example`    | `LuxuryStay#2026` | KHI          | `/console/front-desk`   | Manages reservations, room assignments, front desk check-in/check-out, folios and wake-up calls.                       |
| Receptionist            | Ayesha Chaudhry    | `reception1.lhe@luxurystay.example`    | `LuxuryStay#2026` | LHE          | `/console/front-desk`   | Manages reservations, room assignments, front desk check-in/check-out, folios and wake-up calls.                       |
| Receptionist            | Hassan Raza        | `reception2.lhe@luxurystay.example`    | `LuxuryStay#2026` | LHE          | `/console/front-desk`   | Manages reservations, room assignments, front desk check-in/check-out, folios and wake-up calls.                       |
| Housekeeping Supervisor | Maria Santos       | `hk.supervisor.dxb@luxurystay.example` | `LuxuryStay#2026` | DXB          | `/console/housekeeping` | Assigns housekeeping shifts, inspects finished rooms, and manages linen supplies and deep-clean plans.                 |
| Housekeeping Supervisor | Rubina Fatima      | `hk.supervisor.khi@luxurystay.example` | `LuxuryStay#2026` | KHI          | `/console/housekeeping` | Assigns housekeeping shifts, inspects finished rooms, and manages linen supplies and deep-clean plans.                 |
| Housekeeping Supervisor | Nadia Perveen      | `hk.supervisor.lhe@luxurystay.example` | `LuxuryStay#2026` | LHE          | `/console/housekeeping` | Assigns housekeeping shifts, inspects finished rooms, and manages linen supplies and deep-clean plans.                 |
| Housekeeping Staff      | Joseph Reyes       | `housekeeper1.dxb@luxurystay.example`  | `LuxuryStay#2026` | DXB          | `/console/housekeeping` | Completes assigned cleaning checklists, updates room status, logs DND skips and flags repairs.                         |
| Housekeeping Staff      | Anjali Perera      | `housekeeper2.dxb@luxurystay.example`  | `LuxuryStay#2026` | DXB          | `/console/housekeeping` | Completes assigned cleaning checklists, updates room status, logs DND skips and flags repairs.                         |
| Housekeeping Staff      | Sunil Fernando     | `housekeeper3.dxb@luxurystay.example`  | `LuxuryStay#2026` | DXB          | `/console/housekeeping` | Completes assigned cleaning checklists, updates room status, logs DND skips and flags repairs.                         |
| Housekeeping Staff      | Grace Mwangi       | `housekeeper4.dxb@luxurystay.example`  | `LuxuryStay#2026` | DXB          | `/console/housekeeping` | Completes assigned cleaning checklists, updates room status, logs DND skips and flags repairs.                         |
| Housekeeping Staff      | Shabana Bibi       | `housekeeper1.khi@luxurystay.example`  | `LuxuryStay#2026` | KHI          | `/console/housekeeping` | Completes assigned cleaning checklists, updates room status, logs DND skips and flags repairs.                         |
| Housekeeping Staff      | Imtiaz Hussain     | `housekeeper2.khi@luxurystay.example`  | `LuxuryStay#2026` | KHI          | `/console/housekeeping` | Completes assigned cleaning checklists, updates room status, logs DND skips and flags repairs.                         |
| Housekeeping Staff      | Nasreen Akhtar     | `housekeeper3.khi@luxurystay.example`  | `LuxuryStay#2026` | KHI          | `/console/housekeeping` | Completes assigned cleaning checklists, updates room status, logs DND skips and flags repairs.                         |
| Housekeeping Staff      | Kamran Ali         | `housekeeper4.khi@luxurystay.example`  | `LuxuryStay#2026` | KHI          | `/console/housekeeping` | Completes assigned cleaning checklists, updates room status, logs DND skips and flags repairs.                         |
| Housekeeping Staff      | Saima Kausar       | `housekeeper1.lhe@luxurystay.example`  | `LuxuryStay#2026` | LHE          | `/console/housekeeping` | Completes assigned cleaning checklists, updates room status, logs DND skips and flags repairs.                         |
| Housekeeping Staff      | Tariq Mehmood      | `housekeeper2.lhe@luxurystay.example`  | `LuxuryStay#2026` | LHE          | `/console/housekeeping` | Completes assigned cleaning checklists, updates room status, logs DND skips and flags repairs.                         |
| Housekeeping Staff      | Rabia Khatoon      | `housekeeper3.lhe@luxurystay.example`  | `LuxuryStay#2026` | LHE          | `/console/housekeeping` | Completes assigned cleaning checklists, updates room status, logs DND skips and flags repairs.                         |
| Housekeeping Staff      | Waqas Ahmed        | `housekeeper4.lhe@luxurystay.example`  | `LuxuryStay#2026` | LHE          | `/console/housekeeping` | Completes assigned cleaning checklists, updates room status, logs DND skips and flags repairs.                         |
| Maintenance Technician  | Vikram Nair        | `technician1.dxb@luxurystay.example`   | `LuxuryStay#2026` | DXB          | `/console/maintenance`  | Handles assigned repair tickets, logs parts and labour, and updates room maintenance status.                           |
| Maintenance Technician  | Ahmed Nasser       | `technician2.dxb@luxurystay.example`   | `LuxuryStay#2026` | DXB          | `/console/maintenance`  | Handles assigned repair tickets, logs parts and labour, and updates room maintenance status.                           |
| Maintenance Technician  | Arif Mehmood       | `technician1.khi@luxurystay.example`   | `LuxuryStay#2026` | KHI          | `/console/maintenance`  | Handles assigned repair tickets, logs parts and labour, and updates room maintenance status.                           |
| Maintenance Technician  | Zubair Shaikh      | `technician2.khi@luxurystay.example`   | `LuxuryStay#2026` | KHI          | `/console/maintenance`  | Handles assigned repair tickets, logs parts and labour, and updates room maintenance status.                           |
| Maintenance Technician  | Adeel Anwar        | `technician1.lhe@luxurystay.example`   | `LuxuryStay#2026` | LHE          | `/console/maintenance`  | Handles assigned repair tickets, logs parts and labour, and updates room maintenance status.                           |
| Maintenance Technician  | Shahid Iqbal       | `technician2.lhe@luxurystay.example`   | `LuxuryStay#2026` | LHE          | `/console/maintenance`  | Handles assigned repair tickets, logs parts and labour, and updates room maintenance status.                           |
| Accountant              | Priya Menon        | `accountant.dxb@luxurystay.example`    | `LuxuryStay#2026` | DXB          | `/console/finance`      | Manages folios, cash-ups, bank transfers, corporate city ledger, invoices, credit notes, refunds and night audit.      |
| Accountant              | Mehwish Rizvi      | `accountant.khi@luxurystay.example`    | `LuxuryStay#2026` | KHI          | `/console/finance`      | Manages folios, cash-ups, bank transfers, corporate city ledger, invoices, credit notes, refunds and night audit.      |
| Accountant              | Fiza Naveed        | `accountant.lhe@luxurystay.example`    | `LuxuryStay#2026` | LHE          | `/console/finance`      | Manages folios, cash-ups, bank transfers, corporate city ledger, invoices, credit notes, refunds and night audit.      |
| Service Staff           | Fatima Al Zaabi    | `concierge.dxb@luxurystay.example`     | `LuxuryStay#2026` | DXB          | `/console/services`     | Manages Spa, Laundry, Transport service requests, dispatch and wake-up calls.                                          |
| Service Staff           | Mohammed Salem     | `roomservice.dxb@luxurystay.example`   | `LuxuryStay#2026` | DXB          | `/console/services`     | Manages In-Room Dining and Room Service kitchen orders and delivery.                                                   |
| Service Staff           | Hina Soomro        | `concierge.khi@luxurystay.example`     | `LuxuryStay#2026` | KHI          | `/console/services`     | Manages Spa, Laundry, Transport service requests, dispatch and wake-up calls.                                          |
| Service Staff           | Bilal Ahmed        | `roomservice.khi@luxurystay.example`   | `LuxuryStay#2026` | KHI          | `/console/services`     | Manages In-Room Dining and Room Service kitchen orders and delivery.                                                   |
| Service Staff           | Maria Tariq        | `concierge.lhe@luxurystay.example`     | `LuxuryStay#2026` | LHE          | `/console/services`     | Manages Spa, Laundry, Transport service requests, dispatch and wake-up calls.                                          |
| Service Staff           | Junaid Sheikh      | `roomservice.lhe@luxurystay.example`   | `LuxuryStay#2026` | LHE          | `/console/services`     | Manages In-Room Dining and Room Service kitchen orders and delivery.                                                   |
| Guest                   | Hamza Qureshi      | `hamza.qureshi@guestmail.example`      | `LuxuryStay#2026` | Guest Portal | `/portal`               | Regular guest with past stays: Four completed stays at Karachi and Lahore, one feedback review and an invoice archive. |
| Guest                   | Eleanor Whitfield  | `eleanor.whitfield@guestmail.example`  | `LuxuryStay#2026` | Guest Portal | `/portal`               | Gold loyalty guest: Frequent traveller across all three cities with a Gold loyalty tier and points to redeem.          |
| Guest                   | Zainab Farooqui    | `zainab.farooqui@guestmail.example`    | `LuxuryStay#2026` | Guest Portal | `/portal`               | Guest with an upcoming booking: Confirmed Lahore stay in the next fortnight, ready for portal pre-check-in.            |
| Guest                   | Rashid Al Mansoori | `rashid.almansoori@guestmail.example`  | `LuxuryStay#2026` | Guest Portal | `/portal`               | Guest currently in-house: Checked in at Dubai with an open folio, a room-service order and a wake-up call.             |
| Guest                   | Imran Baig         | `imran.baig@guestmail.example`         | `LuxuryStay#2026` | Guest Portal | `/portal`               | Guest with an unpaid invoice: Checked out of Karachi with an approved balance override; the invoice is still due.      |

---

## PART 2 - WHAT WAS SEEDED

LuxuryStay Hospitality operates three multi-currency boutique properties configured with branch-specific taxes, service charges, cancellation/deposit policies, seasonal rate calendars, real photography, and 6 months of operational history leading into a live today operational state.

### Branches

- **LuxuryStay Marina Dubai (`DXB`)** — Dubai, United Arab Emirates | Currency: `AED` | Timezone: `Asia/Dubai`
- **LuxuryStay Seaview Karachi (`KHI`)** — Karachi, Pakistan | Currency: `PKR` | Timezone: `Asia/Karachi`
- **LuxuryStay Haveli Lahore (`LHE`)** — Lahore, Pakistan | Currency: `PKR` | Timezone: `Asia/Karachi`

### Seeded Record Counts & Date Range

- **History & Booking Window:** `2026-06-04` through `2027-01-03` (6 months of historical stays + today + upcoming reservations)
- **Inventory:** **3** branches, **15** room types, **120** physical rooms (Available: **75**, Occupied: **24**, Ready: **3**, Dirty: **6**, Maintenance: **2**, Cleaning: **6**, Reserved: **3**, Out of Order: **1**)
- **People:** **40** staff accounts across all 8 staff roles, **80** guest profiles across 10 nationalities (5 duplicate-match groups ready for merge review)
- **Reservations:** **260** bookings (Checked-out: **180**, Cancelled: **15**, No-show: **4**, Checked-in: **24**, Confirmed: **37**)
- **Finance & Billing:** **44** finalised invoices, **6** credit notes, **7** refunds (**1** pending manager approval)
- **Feedback & Reputation:** **44** reviews (rating distribution 5★–1★: 1: **2**, 2: **4**, 3: **3**, 4: **12**, 5: **23**), with **4** open complaint follow-up task(s)
- **Operations:** **21** maintenance tickets (Closed: **9**, Verified: **6**, In Progress: **2**, New: **3**, Waiting for Parts: **1**), **59** housekeeping tasks (Inspected: **47**, Rejected: **1**, Pending: **3**, In Progress: **3**, Completed: **3**, Assigned: **2**), **28** guest service requests, **1** scheduled wake-up call(s) due soon
- **Loyalty & Revenue:** **75** loyalty accounts (Platinum: **31**, Gold: **3**, Silver: **41**), **8** promo codes, **2** corporate accounts, **10** pending dynamic pricing suggestion(s), and **689** unread notifications

### Data Quality & Deliberate Test Cases

- **Authentic Demand Patterns:** Six months of stays exhibit summer off-peak, autumn shoulder, and winter peak seasonality, Friday/Saturday weekend uplifts, varied booking lead times (1–75 days), cancellations, and no-shows—providing sufficient data for the seasonal decomposition occupancy forecast and walk-forward backtest.
- **Today Live Operational State:** Includes arrivals due today, in-house stays, departures due today (with a pending late check-out request in Karachi), rooms across all 8 statuses, **2 Maintenance rooms** (KHI Room 404, LHE Room 306), **1 Out-of-Order block** (DXB Room 1104), a wake-up call due soon (DXB Room 801 (Scheduled)), a pending refund approval, and pending dynamic pricing suggestions.
- **Promo Codes:** Expired (EIDMUBARAK, SUMMER2026), Exhausted (FLASH500 (20/20)), Active (DUBAI200, LONGSTAY12, VIPGUEST20, WELCOME10, YEAREND25).
- **Corporate Accounts:** INDUS (Indus Petrochemicals Ltd, 12% off); GULFCR (Gulf Crescent Logistics, 15% off).
- **Flagged Do-Not-Rent Guest:** Gareth Holloway (gareth.holloway@guestmail.example) (blocked from new check-ins and online reservations).
- **Guest Portal Personas:**
  - Regular guest with past stays: `hamza.qureshi@guestmail.example`
  - Gold loyalty guest: `eleanor.whitfield@guestmail.example`
  - Guest with upcoming booking (ready for pre-check-in): `zainab.farooqui@guestmail.example`
  - Guest currently in-house (open folio, service order, wake-up call): `rashid.almansoori@guestmail.example`
  - Guest with unpaid finalised invoice: `imran.baig@guestmail.example`

### Three 5-Minute Examiner Walkthroughs

1. **Front Desk Check-In, Room Turnover & Maintenance Impact (5 min)**
   - Sign in as Karachi Receptionist (`reception1.khi@luxurystay.example`) -> lands on `/console/front-desk`.
   - Open an Arrival Due Today, inspect candidate rooms, capture ID & keycards, and complete Check-In.
   - Sign in as Housekeeping Staff (`housekeeper1.khi@luxurystay.example`) on `/console/housekeeping` to complete a Dirty room checklist, then sign in as Supervisor (`hk.supervisor.khi@luxurystay.example`) to Inspect & Pass it to Ready.
   - Sign in as Dubai Technician (`technician2.dxb@luxurystay.example`) on `/console/maintenance` to view the Out-of-Order room ticket and log repair work.

2. **Guest Portal Pre-Check-In, Room Service & Paying an Unpaid Invoice (5 min)**
   - Sign in as `zainab.farooqui@guestmail.example` (`/portal`) and complete Digital Pre-Check-In for her upcoming Lahore stay.
   - Sign in as `rashid.almansoori@guestmail.example` (`/portal`) to inspect his live Dubai stay, order an item from In-Room Dining, and check the scheduled wake-up call.
   - Sign in as `imran.baig@guestmail.example` (`/portal`) and settle his unpaid Karachi invoice using demo test card `4242 4242 4242 4242` (or test a decline first with `4000 0000 0000 0002`).

3. **Finance Approvals, Demand Forecast Backtest & Guest Merge (5 min)**
   - Sign in as Karachi Branch Manager (`manager.khi@luxurystay.example`) -> `/console/dashboard`.
   - Navigate to **Finance -> Refunds** to approve the pending refund request, and check **Finance -> Invoices** to view credit notes.
   - Open **Reports -> Forecast** to inspect the 180-day occupancy curve, walk-forward backtest MAPE/bias, and approve a pending Dynamic Pricing Suggestion.
   - Open **Guests** -> **Find Duplicates** to preview merging `Usman Tariq` / `Muhammad Usman Tariq` or `Sarah Mitchell` / `Sara Mitchel`, and try booking `gareth.holloway@guestmail.example` to verify Do-Not-Rent enforcement.
