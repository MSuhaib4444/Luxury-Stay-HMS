import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import { env } from '../../config/env.js';
import {
  Booking,
  Branch,
  CorporateRate,
  CreditNote,
  Feedback,
  GuestProfile,
  HousekeepingTask,
  Invoice,
  LoyaltyAccount,
  MaintenanceTicket,
  Notification,
  PricingSuggestion,
  PromoCode,
  Refund,
  Room,
  RoomType,
  ServiceRequest,
  User,
  WakeUpCall,
} from '../../models/index.js';
import { findDuplicateGuests } from '../../services/guest.service.js';
import { GUEST_PERSONAS, ROLE_DESCRIPTIONS, ROLE_LANDING_PAGES } from '../data/people.js';
import { DEFAULT_DEMO_PASSWORD } from '../lib/context.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../../..');

function isoDate(d) {
  return d ? new Date(d).toISOString().slice(0, 10) : '—';
}

function buildCapabilitySummary(userDoc) {
  const roleName = userDoc.role?.name || '';
  if (roleName === 'Service Staff') {
    const specs = userDoc.specialties || [];
    if (specs.includes('Kitchen')) {
      return 'Manages In-Room Dining and Room Service kitchen orders and delivery.';
    }
    if (specs.length > 0) {
      return `Manages ${specs.join(', ')} service requests, dispatch and wake-up calls.`;
    }
  }
  if (roleName === 'Guest') {
    const persona = GUEST_PERSONAS.find((p) => p.email === userDoc.email);
    if (persona) {
      return `${persona.label}: ${persona.story}`;
    }
  }
  return ROLE_DESCRIPTIONS[roleName] || 'Role-based access to LuxuryStay HMS.';
}

async function gatherLiveSnapshot() {
  const [
    branches,
    roomTypeCount,
    rooms,
    staffUsers,
    guestUsers,
    guestCount,
    flaggedGuests,
    bookings,
    invoiceCount,
    creditNoteCount,
    refunds,
    feedbacks,
    tickets,
    tasks,
    serviceCount,
    wakeUpCalls,
    loyaltyAccounts,
    promoCodes,
    corporateRates,
    pendingSuggestions,
    unreadNotifications,
    duplicateGroups,
  ] = await Promise.all([
    Branch.find({ isDeleted: false }).sort({ code: 1 }).lean(),
    RoomType.countDocuments({ isArchived: { $ne: true } }),
    Room.find({ isArchived: { $ne: true } })
      .populate('branch', 'code name')
      .lean(),
    User.find({ isDeleted: false, guestProfile: null })
      .populate('role', 'name slug')
      .populate('branches', 'name code')
      .sort({ email: 1 })
      .lean(),
    User.find({
      isDeleted: false,
      guestProfile: { $ne: null },
      email: { $in: GUEST_PERSONAS.map((p) => p.email) },
    })
      .populate('role', 'name slug')
      .sort({ email: 1 })
      .lean(),
    GuestProfile.countDocuments({ isDeleted: false, mergedInto: null }),
    GuestProfile.find({ isDeleted: false, doNotRent: true })
      .select('firstName lastName email doNotRentReason')
      .lean(),
    Booking.find({ isDeleted: false })
      .select('status checkIn checkOut createdAt')
      .sort({ checkIn: 1 })
      .lean(),
    Invoice.countDocuments(),
    CreditNote.countDocuments(),
    Refund.find().select('status').lean(),
    Feedback.find().select('overallRating complaintTask.status isPublished').lean(),
    MaintenanceTicket.find().populate('room', 'roomNumber').populate('branch', 'code').lean(),
    HousekeepingTask.find().select('status').lean(),
    ServiceRequest.countDocuments(),
    WakeUpCall.find({ status: { $in: ['Scheduled', 'Due'] } })
      .populate('room', 'roomNumber')
      .populate('branch', 'code')
      .lean(),
    LoyaltyAccount.find().populate('tier', 'name').lean(),
    PromoCode.find().sort({ code: 1 }).lean(),
    CorporateRate.find().select('companyCode companyName discountPercent').lean(),
    PricingSuggestion.countDocuments({ status: 'Pending' }),
    Notification.countDocuments({ isRead: false }),
    findDuplicateGuests(),
  ]);

  const roleRank = new Map([
    ['Super Admin', 1],
    ['Branch Manager', 2],
    ['Receptionist', 3],
    ['Housekeeping Supervisor', 4],
    ['Housekeeping Staff', 5],
    ['Maintenance Technician', 6],
    ['Accountant', 7],
    ['Service Staff', 8],
    ['Guest', 9],
  ]);

  const sortedStaff = [...staffUsers].sort((a, b) => {
    const rDiff = (roleRank.get(a.role?.name) || 99) - (roleRank.get(b.role?.name) || 99);
    if (rDiff !== 0) return rDiff;
    const bA = a.branches?.[0]?.code || '';
    const bB = b.branches?.[0]?.code || '';
    if (bA !== bB) return bA.localeCompare(bB);
    return a.email.localeCompare(b.email);
  });

  const personaRank = new Map(GUEST_PERSONAS.map((p, idx) => [p.email, idx]));
  const sortedGuests = [...guestUsers].sort(
    (a, b) => (personaRank.get(a.email) ?? 99) - (personaRank.get(b.email) ?? 99)
  );

  const accounts = [...sortedStaff, ...sortedGuests].map((u) => {
    const roleName = u.role?.name || 'Guest';
    const branchLabel =
      roleName === 'Super Admin'
        ? 'All Branches'
        : roleName === 'Guest'
          ? 'Guest Portal'
          : (u.branches || []).map((b) => `${b.code}`).join(', ') || 'Unassigned';

    return {
      role: roleName,
      fullName: `${u.firstName} ${u.lastName}`.trim(),
      email: u.email,
      password: DEFAULT_DEMO_PASSWORD,
      branch: branchLabel,
      landingPage: ROLE_LANDING_PAGES[roleName] || '/',
      capabilities: buildCapabilitySummary(u),
    };
  });

  const countBy = (list, keyFn) => {
    const map = {};
    for (const item of list) {
      const k = keyFn(item);
      map[k] = (map[k] || 0) + 1;
    }
    return map;
  };

  const roomStatusCounts = countBy(rooms, (r) => r.status);
  const bookingStatusCounts = countBy(bookings, (b) => b.status);
  const ratingCounts = countBy(feedbacks, (f) => String(f.overallRating));
  const taskStatusCounts = countBy(tasks, (t) => t.status);
  const ticketStatusCounts = countBy(tickets, (t) => t.status);
  const loyaltyTierCounts = countBy(loyaltyAccounts, (a) => a.tier?.name || 'Silver');

  const historyStart = bookings[0]?.checkIn || null;
  const historyEnd = bookings.length ? bookings[bookings.length - 1].checkOut : null;

  const maintenanceRooms = rooms
    .filter((r) => r.status === 'Maintenance')
    .map((r) => `${r.branch?.code || ''} Room ${r.roomNumber}`.trim());
  const oooRooms = rooms
    .filter((r) => r.status === 'Out of Order')
    .map((r) => `${r.branch?.code || ''} Room ${r.roomNumber}`.trim());

  const uniqueCorporateCodes = Array.from(
    new Map(corporateRates.map((c) => [c.companyCode, c])).values()
  );

  const expiredPromos = promoCodes
    .filter((p) => new Date(p.validTo) < new Date())
    .map((p) => p.code);
  const exhaustedPromos = promoCodes
    .filter((p) => p.maxUses != null && p.usedCount >= p.maxUses)
    .map((p) => `${p.code} (${p.usedCount}/${p.maxUses})`);
  const activePromos = promoCodes
    .filter(
      (p) =>
        p.isActive &&
        new Date(p.validTo) >= new Date() &&
        (p.maxUses == null || p.usedCount < p.maxUses)
    )
    .map((p) => p.code);

  const openComplaints = feedbacks.filter((f) =>
    ['Open', 'InProgress'].includes(f.complaintTask?.status)
  ).length;

  return {
    accounts,
    branches,
    counts: {
      branches: branches.length,
      roomTypes: roomTypeCount,
      rooms: rooms.length,
      staff: sortedStaff.length,
      guests: guestCount,
      bookings: bookings.length,
      invoices: invoiceCount,
      creditNotes: creditNoteCount,
      refundsTotal: refunds.length,
      refundsPending: refunds.filter((r) => r.status === 'Pending').length,
      feedback: feedbacks.length,
      openComplaints,
      tickets: tickets.length,
      tasks: tasks.length,
      services: serviceCount,
      wakeUpCallsDue: wakeUpCalls.length,
      loyaltyAccounts: loyaltyAccounts.length,
      promoCodes: promoCodes.length,
      corporateAccounts: uniqueCorporateCodes.length,
      pendingSuggestions,
      unreadNotifications,
      duplicateGroups: duplicateGroups.groups?.length || 0,
    },
    breakdowns: {
      roomStatusCounts,
      bookingStatusCounts,
      ratingCounts,
      taskStatusCounts,
      ticketStatusCounts,
      loyaltyTierCounts,
    },
    dateRange: {
      start: isoDate(historyStart),
      end: isoDate(historyEnd),
    },
    highlights: {
      maintenanceRooms,
      oooRooms,
      flaggedGuests: flaggedGuests.map((g) => `${g.firstName} ${g.lastName} (${g.email})`),
      expiredPromos,
      exhaustedPromos,
      activePromos,
      corporateAccounts: uniqueCorporateCodes.map(
        (c) => `${c.companyCode} (${c.companyName}, ${c.discountPercent}% off)`
      ),
      wakeUps: wakeUpCalls.map(
        (w) => `${w.branch?.code || ''} Room ${w.room?.roomNumber || ''} (${w.status})`
      ),
    },
  };
}

function buildMarkdownDocument(snapshot) {
  const clientUrl = (env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
  const apiOrigin = `http://localhost:${env.PORT || 5000}`;

  const rows = snapshot.accounts
    .map(
      (a) =>
        `| ${a.role} | ${a.fullName} | \`${a.email}\` | \`${a.password}\` | ${a.branch} | \`${a.landingPage}\` | ${a.capabilities} |`
    )
    .join('\n');

  const c = snapshot.counts;
  const b = snapshot.breakdowns;
  const h = snapshot.highlights;

  const branchLines = snapshot.branches
    .map(
      (br) =>
        `- **${br.name} (\`${br.code}\`)** — ${br.address?.city}, ${br.address?.country} | Currency: \`${br.currency}\` | Timezone: \`${br.timezone}\``
    )
    .join('\n');

  const fmtMap = (obj) =>
    Object.entries(obj)
      .map(([k, v]) => `${k}: **${v}**`)
      .join(', ');

  return `# Luxury Stay HMS - Demo Access Guide

Demo accounts and seeded test data for non-production use only (generated directly from the live database records).

## PART 1 - LOGIN CREDENTIALS

- **Login Page:** [${clientUrl}/login](${clientUrl}/login)
- **API Documentation (Swagger / OpenAPI):** [${apiOrigin}/api/docs](${apiOrigin}/api/docs) (\`/api/docs\`)
- **Demo Payment Test Cards:** Use \`4242 4242 4242 4242\` or \`5555 5555 5555 4444\` for approved payments, \`4000 0000 0000 0002\` for declined, \`4000 0000 0000 3220\` for 3-D Secure (\`123456\` succeeds), \`4000 0000 0000 9995\` for insufficient funds, and \`4000 0000 0000 0069\` for expired card.

| Role | Full Name | Email | Password | Branch | Landing Page | Capabilities |
| --- | --- | --- | --- | --- | --- | --- |
${rows}

---

## PART 2 - WHAT WAS SEEDED

LuxuryStay Hospitality operates three multi-currency boutique properties configured with branch-specific taxes, service charges, cancellation/deposit policies, seasonal rate calendars, real photography, and 6 months of operational history leading into a live today operational state.

### Branches
${branchLines}

### Seeded Record Counts & Date Range
- **History & Booking Window:** \`${snapshot.dateRange.start}\` through \`${snapshot.dateRange.end}\` (6 months of historical stays + today + upcoming reservations)
- **Inventory:** **${c.branches}** branches, **${c.roomTypes}** room types, **${c.rooms}** physical rooms (${fmtMap(b.roomStatusCounts)})
- **People:** **${c.staff}** staff accounts across all 8 staff roles, **${c.guests}** guest profiles across 10 nationalities (${c.duplicateGroups} duplicate-match groups ready for merge review)
- **Reservations:** **${c.bookings}** bookings (${fmtMap(b.bookingStatusCounts)})
- **Finance & Billing:** **${c.invoices}** finalised invoices, **${c.creditNotes}** credit notes, **${c.refundsTotal}** refunds (**${c.refundsPending}** pending manager approval)
- **Feedback & Reputation:** **${c.feedback}** reviews (rating distribution 5★–1★: ${fmtMap(b.ratingCounts)}), with **${c.openComplaints}** open complaint follow-up task(s)
- **Operations:** **${c.tickets}** maintenance tickets (${fmtMap(b.ticketStatusCounts)}), **${c.tasks}** housekeeping tasks (${fmtMap(b.taskStatusCounts)}), **${c.services}** guest service requests, **${c.wakeUpCallsDue}** scheduled wake-up call(s) due soon
- **Loyalty & Revenue:** **${c.loyaltyAccounts}** loyalty accounts (${fmtMap(b.loyaltyTierCounts)}), **${c.promoCodes}** promo codes, **${c.corporateAccounts}** corporate accounts, **${c.pendingSuggestions}** pending dynamic pricing suggestion(s), and **${c.unreadNotifications}** unread notifications

### Data Quality & Deliberate Test Cases
- **Authentic Demand Patterns:** Six months of stays exhibit summer off-peak, autumn shoulder, and winter peak seasonality, Friday/Saturday weekend uplifts, varied booking lead times (1-75 days), cancellations, and no-shows, giving enough history for occupancy forecasting and backtesting.
- **Today Live Operational State:** Includes arrivals due today, in-house stays, departures due today (with a pending late check-out request in Karachi), rooms across all 8 statuses, **2 Maintenance rooms** (${h.maintenanceRooms.join(', ') || 'seeded'}), **1 Out-of-Order block** (${h.oooRooms.join(', ') || 'seeded'}), a wake-up call due soon (${h.wakeUps.join(', ') || 'scheduled'}), a pending refund approval, and pending dynamic pricing suggestions.
- **Promo Codes:** Expired (${h.expiredPromos.join(', ') || 'none'}), Exhausted (${h.exhaustedPromos.join(', ') || 'none'}), Active (${h.activePromos.join(', ') || 'none'}).
- **Corporate Accounts:** ${h.corporateAccounts.join('; ')}.
- **Flagged Do-Not-Rent Guest:** ${h.flaggedGuests.join(', ') || 'Gareth Holloway'} (blocked from new check-ins and online reservations).
- **Guest Portal Personas:**
  - Regular guest with past stays: \`hamza.qureshi@guestmail.example\`
  - Gold loyalty guest: \`eleanor.whitfield@guestmail.example\`
  - Guest with upcoming booking (ready for pre-check-in): \`zainab.farooqui@guestmail.example\`
  - Guest currently in-house (open folio, service order, wake-up call): \`rashid.almansoori@guestmail.example\`
  - Guest with unpaid finalised invoice: \`imran.baig@guestmail.example\`

### Quick Demo Walkthroughs

1. **Front Desk Check-In, Room Turnover & Maintenance Impact (5 min)**
   - Sign in as Karachi Receptionist (\`reception1.khi@luxurystay.example\`) -> lands on \`/console/front-desk\`.
   - Open an Arrival Due Today, inspect candidate rooms, capture ID & keycards, and complete Check-In.
   - Sign in as Housekeeping Staff (\`housekeeper1.khi@luxurystay.example\`) on \`/console/housekeeping\` to complete a Dirty room checklist, then sign in as Supervisor (\`hk.supervisor.khi@luxurystay.example\`) to Inspect & Pass it to Ready.
   - Sign in as Dubai Technician (\`technician2.dxb@luxurystay.example\`) on \`/console/maintenance\` to view the Out-of-Order room ticket and log repair work.

2. **Guest Portal Pre-Check-In, Room Service & Paying an Unpaid Invoice (5 min)**
   - Sign in as \`zainab.farooqui@guestmail.example\` (\`/portal\`) and complete Digital Pre-Check-In for her upcoming Lahore stay.
   - Sign in as \`rashid.almansoori@guestmail.example\` (\`/portal\`) to inspect his live Dubai stay, order an item from In-Room Dining, and check the scheduled wake-up call.
   - Sign in as \`imran.baig@guestmail.example\` (\`/portal\`) and settle his unpaid Karachi invoice using demo test card \`4242 4242 4242 4242\` (or test a decline first with \`4000 0000 0000 0002\`).

3. **Finance Approvals, Demand Forecast Backtest & Guest Merge (5 min)**
   - Sign in as Karachi Branch Manager (\`manager.khi@luxurystay.example\`) -> \`/console/dashboard\`.
   - Navigate to **Finance -> Refunds** to approve the pending refund request, and check **Finance -> Invoices** to view credit notes.
   - Open **Reports -> Forecast** to inspect the 180-day occupancy curve, walk-forward backtest MAPE/bias, and approve a pending Dynamic Pricing Suggestion.
   - Open **Guests** -> **Find Duplicates** to preview merging \`Usman Tariq\` / \`Muhammad Usman Tariq\` or \`Sarah Mitchell\` / \`Sara Mitchel\`, and try booking \`gareth.holloway@guestmail.example\` to verify Do-Not-Rent enforcement.
`;
}

function buildPdfBuffer(snapshot) {
  const clientUrl = (env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
  const apiOrigin = `http://localhost:${env.PORT || 5000}`;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 36, bufferPages: true });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const PAGE_W = doc.page.width - 72;
    const ensureSpace = (needed = 40) => {
      if (doc.y + needed > doc.page.height - 44) {
        doc.addPage();
        doc.y = 36;
      }
    };

    // Executive Banner
    doc.rect(0, 0, doc.page.width, 84).fill('#16263D');
    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor('#D8BC84')
      .text('LUXURYSTAY HOSPITALITY  |  DEMO ACCESS', 36, 20, { characterSpacing: 1.5 });
    doc
      .font('Times-Bold')
      .fontSize(20)
      .fillColor('#FAF6EF')
      .text('Luxury Stay HMS - Demo Access Guide', 36, 35);
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#EFE7DA')
      .text('Demo accounts and seeded test data for non-production use only.', 36, 60);

    doc.y = 98;

    // PART 1
    doc.font('Times-Bold').fontSize(14).fillColor('#0E1A2B').text('PART 1 - LOGIN CREDENTIALS', 36);
    doc.moveDown(0.3);
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#3B4656')
      .text(`Login URL: ${clientUrl}/login   |   API Docs: ${apiOrigin}/api/docs (/api/docs)`)
      .text(
        'Test Cards: 4242 4242 4242 4242 (Approved)  |  4000 0000 0000 0002 (Declined)  |  4000 0000 0000 3220 (3DS code: 123456)'
      );
    doc.moveDown(0.5);

    const cols = [
      { label: 'Role', x: 36, w: 86 },
      { label: 'Full Name', x: 124, w: 84 },
      { label: 'Email', x: 210, w: 146 },
      { label: 'Password', x: 358, w: 72 },
      { label: 'Branch', x: 432, w: 46 },
      { label: 'Landing', x: 480, w: 79 },
    ];

    const drawTableHeader = () => {
      doc.rect(36, doc.y, PAGE_W, 18).fill('#EFE7DA');
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0E1A2B');
      const headerY = doc.y + 5;
      for (const c of cols) {
        doc.text(c.label, c.x + 2, headerY, { width: c.w - 4 });
      }
      doc.y += 20;
    };

    drawTableHeader();

    for (let i = 0; i < snapshot.accounts.length; i += 1) {
      const a = snapshot.accounts[i];
      if (doc.y + 30 > doc.page.height - 44) {
        doc.addPage();
        doc.y = 36;
        drawTableHeader();
      }
      const rowY = doc.y;
      if (i % 2 === 1) {
        doc.rect(36, rowY - 1, PAGE_W, 24).fill('#FAF6EF');
      }
      doc.font('Helvetica').fontSize(7).fillColor('#0E1A2B');
      doc.text(a.role, cols[0].x + 2, rowY + 2, { width: cols[0].w - 4, lineBreak: false });
      doc.text(a.fullName, cols[1].x + 2, rowY + 2, { width: cols[1].w - 4, lineBreak: false });
      doc.text(a.email, cols[2].x + 2, rowY + 2, { width: cols[2].w - 4, lineBreak: false });
      doc.text(a.password, cols[3].x + 2, rowY + 2, { width: cols[3].w - 4, lineBreak: false });
      doc.text(a.branch, cols[4].x + 2, rowY + 2, { width: cols[4].w - 4, lineBreak: false });
      doc.text(a.landingPage, cols[5].x + 2, rowY + 2, { width: cols[5].w - 4, lineBreak: false });
      doc.font('Helvetica').fontSize(6.3).fillColor('#7B8594');
      doc.text(a.capabilities, 38, rowY + 12, {
        width: PAGE_W - 4,
        lineBreak: false,
        ellipsis: true,
      });
      doc.y = rowY + 24;
    }

    doc.moveDown(1);
    ensureSpace(140);

    // PART 2
    doc.font('Times-Bold').fontSize(14).fillColor('#0E1A2B').text('PART 2 - WHAT WAS SEEDED', 36);
    doc.moveDown(0.3);
    const c = snapshot.counts;
    const h = snapshot.highlights;
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#3B4656')
      .text(
        `Seeded ${c.branches} branches (Karachi PKR, Lahore PKR, Dubai AED), ${c.roomTypes} room types, ${c.rooms} physical rooms, ${c.staff} staff accounts, ${c.guests} guest profiles across 10 nationalities, ${c.bookings} reservations (${snapshot.dateRange.start} to ${snapshot.dateRange.end}), ${c.invoices} finalised invoices, ${c.creditNotes} credit notes, ${c.refundsTotal} refunds (${c.refundsPending} pending), ${c.feedback} feedback reviews (${c.openComplaints} open complaint tasks), ${c.tickets} maintenance tickets, ${c.tasks} housekeeping tasks, ${c.services} guest service requests, ${c.loyaltyAccounts} loyalty accounts, ${c.promoCodes} promo codes, and ${c.corporateAccounts} corporate accounts.`,
        36,
        doc.y,
        { width: PAGE_W }
      );
    doc.moveDown(0.5);

    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor('#0E1A2B')
      .text('Deliberate Test Cases & Live Operational State:', 36);
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#3B4656')
      .text(
        `• Maintenance Rooms: ${h.maintenanceRooms.join(', ') || '2 rooms'} | Out of Order: ${h.oooRooms.join(', ') || '1 room'}`,
        42,
        doc.y + 2,
        { width: PAGE_W - 6 }
      )
      .text(
        `• Expired Promos: ${h.expiredPromos.join(', ')} | Exhausted: ${h.exhaustedPromos.join(', ')} | Active: ${h.activePromos.join(', ')}`,
        42,
        doc.y + 2,
        { width: PAGE_W - 6 }
      )
      .text(
        `• Flagged Do-Not-Rent Guest: ${h.flaggedGuests.join(', ')} | Duplicate Merge Groups: ${c.duplicateGroups}`,
        42,
        doc.y + 2,
        { width: PAGE_W - 6 }
      )
      .text(
        `• Wake-Up Call Due Soon: ${h.wakeUps.join(', ')} | Pending Pricing Suggestions: ${c.pendingSuggestions} | Unread Notifications: ${c.unreadNotifications}`,
        42,
        doc.y + 2,
        { width: PAGE_W - 6 }
      );

    doc.moveDown(0.6);
    ensureSpace(120);
    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor('#0E1A2B')
      .text('Quick Demo Walkthroughs:', 36);
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#3B4656')
      .text(
        '1. Front Desk & Turnover: Sign in as reception1.khi@luxurystay.example -> check in an arrival due today -> complete & inspect housekeeping task on /console/housekeeping -> inspect OOO ticket on /console/maintenance.',
        42,
        doc.y + 3,
        { width: PAGE_W - 6 }
      )
      .text(
        '2. Guest Portal & Dummy Card: Sign in as zainab.farooqui@guestmail.example (pre-check-in), rashid.almansoori@guestmail.example (in-house room service & wake-up call), and imran.baig@guestmail.example (pay unpaid invoice with 4242 4242 4242 4242).',
        42,
        doc.y + 3,
        { width: PAGE_W - 6 }
      )
      .text(
        '3. Management, Forecast & Merge: Sign in as manager.khi@luxurystay.example -> approve the pending refund -> open Reports > Forecast to review backtest MAPE & approve a dynamic pricing suggestion -> merge duplicate guest profiles.',
        42,
        doc.y + 3,
        { width: PAGE_W - 6 }
      );

    doc.end();
  });
}

/**
 * Generate docs/DEMO-ACCESS.md and printable docs/DEMO-ACCESS.pdf from live DB records.
 * Refuses to write in production unless explicit allowProduction flag is passed.
 */
export async function generateDemoAccessDocs({
  nodeEnv = process.env.NODE_ENV || env.NODE_ENV,
  allowProduction = false,
  outputDir = path.join(REPO_ROOT, 'docs'),
} = {}) {
  if (nodeEnv === 'production' && !allowProduction) {
    throw new Error(
      'Refusing to generate DEMO-ACCESS documents in production without explicit flag'
    );
  }

  const snapshot = await gatherLiveSnapshot();
  const markdown = buildMarkdownDocument(snapshot);
  const pdfBuffer = await buildPdfBuffer(snapshot);

  await fs.mkdir(outputDir, { recursive: true });
  const mdPath = path.join(outputDir, 'DEMO-ACCESS.md');
  const pdfPath = path.join(outputDir, 'DEMO-ACCESS.pdf');

  await Promise.all([fs.writeFile(mdPath, markdown, 'utf8'), fs.writeFile(pdfPath, pdfBuffer)]);

  return {
    mdPath,
    pdfPath,
    snapshot,
  };
}
