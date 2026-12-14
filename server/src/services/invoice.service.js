import PDFDocument from 'pdfkit';
import { Booking, Branch, Charge, CreditNote, Folio, Invoice, Payment } from '../models/index.js';
import { DOMAIN_EVENTS, emitDomainEvent } from '../events/domainEvents.js';
import { audit } from '../utils/audit.js';
import { BadRequestError, ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';
import { formatMoney } from '../utils/money.js';
import { buildListQuery } from '../utils/query.js';
import { sendMail } from './mail.service.js';
import { ensureBranchAccess } from './roomType.service.js';
import { nextSequence } from './sequence.service.js';
import { resolveStaffBranch } from './staffReservation.service.js';
import { assertBusinessDayOpen, recalculateFolioTotals } from './billing.service.js';
import { shortYear } from './reservation.service.js';

function formatIsoDate(value, timeZone = 'UTC') {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(value));
}

function escapeHtml(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatAddress(address = {}) {
  return [
    address.line1,
    address.line2,
    address.city,
    address.state,
    address.postalCode,
    address.country,
  ]
    .filter(Boolean)
    .join(', ');
}

function aggregateTaxLines(charges = [], bookingSnapshotTaxes = []) {
  const map = new Map();
  let hasChargeBreakdown = false;

  for (const ch of charges) {
    if (ch.taxBreakdown?.length) {
      hasChargeBreakdown = true;
      for (const tb of ch.taxBreakdown) {
        const key = `${tb.code || tb.name}:${tb.isInclusive ? 'inc' : 'exc'}:${tb.isCompound ? 'c' : 's'}`;
        if (!map.has(key)) {
          map.set(key, {
            code: tb.code || 'TAX',
            name: tb.name || 'Tax',
            ratePercent: tb.ratePercent || 0,
            isInclusive: Boolean(tb.isInclusive),
            isCompound: Boolean(tb.isCompound),
            amountMinor: 0,
          });
        }
        map.get(key).amountMinor += tb.amountMinor || 0;
      }
    } else if (ch.category === 'Tax' && (ch.totalMinor || 0) !== 0) {
      if (bookingSnapshotTaxes?.length) {
        for (const bt of bookingSnapshotTaxes) {
          const key = `${bt.code || bt.name}:${bt.isInclusive ? 'inc' : 'exc'}`;
          if (!map.has(key)) {
            map.set(key, {
              code: bt.code || 'TAX',
              name: bt.name || 'Tax',
              ratePercent: bt.ratePercent || 0,
              isInclusive: Boolean(bt.isInclusive),
              isCompound: Boolean(bt.isCompound),
              amountMinor: 0,
            });
          }
          map.get(key).amountMinor += bt.amountMinor || 0;
        }
        hasChargeBreakdown = true;
      } else {
        const key = 'STATUTORY:exc';
        if (!map.has(key)) {
          map.set(key, {
            code: 'TAX',
            name: ch.description || 'Occupancy & Statutory Tax',
            ratePercent: 0,
            isInclusive: false,
            isCompound: false,
            amountMinor: 0,
          });
        }
        map.get(key).amountMinor += ch.totalMinor || 0;
      }
    } else if (!ch.taxBreakdown?.length && (ch.taxMinor || 0) !== 0) {
      const key = 'LINE_TAX:exc';
      if (!map.has(key)) {
        map.set(key, {
          code: 'TAX',
          name: 'Applicable Taxes',
          ratePercent: 0,
          isInclusive: false,
          isCompound: false,
          amountMinor: 0,
        });
      }
      map.get(key).amountMinor += ch.taxMinor || 0;
    }
  }

  if (!hasChargeBreakdown && bookingSnapshotTaxes?.length) {
    for (const bt of bookingSnapshotTaxes) {
      if (bt.isInclusive) {
        const key = `${bt.code || bt.name}:inc`;
        if (!map.has(key)) {
          map.set(key, {
            code: bt.code || 'VAT',
            name: bt.name || 'Included VAT',
            ratePercent: bt.ratePercent || 0,
            isInclusive: true,
            isCompound: false,
            amountMinor: bt.amountMinor || 0,
          });
        }
      }
    }
  }

  return [...map.values()];
}

function buildSnapshots({ branch, booking, guest }) {
  const roomNumbers = (booking?.lines || [])
    .flatMap((l) => (l.assignedRooms || []).map((r) => r.roomNumber || r))
    .filter(Boolean)
    .join(', ');

  return {
    branchSnapshot: {
      name: branch?.name || 'LuxuryStay Property',
      code: branch?.code || 'HMS',
      addressText: formatAddress(branch?.address),
      email: branch?.email || '',
      phone: branch?.phone || '',
    },
    guestSnapshot: {
      name:
        `${booking?.contact?.firstName || guest?.firstName || ''} ${
          booking?.contact?.lastName || guest?.lastName || ''
        }`.trim() || 'Guest',
      email: booking?.contact?.email || guest?.email || '',
      phone: booking?.contact?.phone || guest?.phone || '',
      maskedId:
        booking?.checkInDetails?.idCaptured?.maskedNumber || guest?.idDocument?.maskedNumber || '',
    },
    bookingSnapshot: {
      reference: booking?.reference || '',
      checkIn: booking?.checkIn || null,
      checkOut: booking?.checkOut || null,
      nights: booking?.nights || 1,
      roomNumbers,
    },
  };
}

function summarizeFolioFinancials({ folio, charges, payments, booking }) {
  const activeCharges = charges.filter((c) => !c.voided);
  const activePayments = payments.filter((p) =>
    ['Succeeded', 'Partially Refunded', 'Refunded'].includes(p.status)
  );

  const bookingTaxes = (booking?.priceSnapshot?.lines || []).flatMap((l) => l.taxes || []);
  const taxBreakdown = aggregateTaxLines(activeCharges, bookingTaxes);

  const inclusiveTaxTotalMinor = taxBreakdown
    .filter((t) => t.isInclusive)
    .reduce((s, t) => s + (t.amountMinor || 0), 0);
  const exclusiveTaxTotalMinor = taxBreakdown
    .filter((t) => !t.isInclusive)
    .reduce((s, t) => s + (t.amountMinor || 0), 0);

  const lineItems = activeCharges.map((c) => ({
    serviceDate: c.serviceDate || c.createdAt || new Date(),
    description: c.description,
    category: c.category,
    quantity: c.quantity || 1,
    unitPriceMinor: c.unitPriceMinor,
    discountMinor: c.discountMinor || 0,
    serviceChargeMinor: c.serviceChargeMinor || 0,
    inclusiveTaxMinor: c.inclusiveTaxMinor || 0,
    exclusiveTaxMinor: c.exclusiveTaxMinor ?? c.taxMinor ?? 0,
    taxMinor: c.taxMinor || 0,
    totalMinor: c.totalMinor,
  }));

  const serviceChargeMinor =
    activeCharges
      .filter((c) => c.category === 'ServiceCharge')
      .reduce((s, c) => s + (c.totalMinor || 0), 0) +
    activeCharges.reduce((s, c) => s + (c.serviceChargeMinor || 0), 0);

  const discountTotalMinor =
    (booking?.priceSnapshot?.discountTotalMinor || 0) +
    activeCharges.reduce((s, c) => s + (c.discountMinor || 0), 0);

  const totalMinor = activeCharges.reduce((s, c) => s + (c.totalMinor || 0), 0);
  const taxTotalMinor = taxBreakdown.reduce((s, t) => s + (t.amountMinor || 0), 0);
  const subtotalMinor = totalMinor - exclusiveTaxTotalMinor - serviceChargeMinor;

  const paymentsSnapshot = activePayments.map((p) => ({
    paidAt: p.createdAt || new Date(),
    method: p.isRefund ? `${p.method} Refund` : p.method,
    reference: p.receiptNumber || p.providerRef || p.referenceNumber || '',
    amountMinor: p.amountMinor,
  }));

  const paidMinor = activePayments.reduce((s, p) => s + (p.amountMinor || 0), 0);
  const balanceMinor = totalMinor - paidMinor;

  return {
    currency: folio.currency || booking?.priceSnapshot?.currency || 'USD',
    lineItems,
    subtotalMinor,
    discountTotalMinor,
    serviceChargeMinor,
    taxBreakdown,
    taxTotalMinor,
    inclusiveTaxTotalMinor,
    exclusiveTaxTotalMinor,
    totalMinor,
    paidMinor,
    balanceMinor,
    paymentsSnapshot,
  };
}

export async function generateProformaInvoice(req, bookingId) {
  const booking = await Booking.findById(bookingId)
    .populate('guest')
    .populate('lines.roomType', 'name code')
    .populate('lines.assignedRooms', 'roomNumber')
    .lean();
  if (!booking || booking.isDeleted) throw new NotFoundError('Reservation not found');
  ensureBranchAccess(req, booking.branch);

  const [branch, folio] = await Promise.all([
    Branch.findById(booking.branch).lean(),
    Folio.findOne({ booking: booking._id }).lean(),
  ]);

  let summary;
  if (folio) {
    const [charges, payments] = await Promise.all([
      Charge.find({ folio: folio._id }).sort({ serviceDate: 1, createdAt: 1 }).lean(),
      Payment.find({ folio: folio._id }).sort({ createdAt: 1 }).lean(),
    ]);
    summary = summarizeFolioFinancials({ folio, charges, payments, booking });
  } else {
    const snap = booking.priceSnapshot || {};
    const bookingTaxes = (snap.lines || []).flatMap((l) => l.taxes || []);
    const taxMap = new Map();
    for (const t of bookingTaxes) {
      const k = `${t.code || t.name}:${t.isInclusive ? 'inc' : 'exc'}`;
      if (!taxMap.has(k)) {
        taxMap.set(k, { ...t, amountMinor: 0 });
      }
      taxMap.get(k).amountMinor += t.amountMinor || 0;
    }
    const taxBreakdown = [...taxMap.values()];
    const inclusiveTaxTotalMinor = taxBreakdown
      .filter((t) => t.isInclusive)
      .reduce((s, t) => s + t.amountMinor, 0);
    const exclusiveTaxTotalMinor = taxBreakdown
      .filter((t) => !t.isInclusive)
      .reduce((s, t) => s + t.amountMinor, 0);

    const roomItems = (booking.lines || []).map((l) => ({
      serviceDate: booking.checkIn,
      description: `${l.quantity}× ${l.roomType?.name || 'Suite'} (${booking.nights} night${booking.nights === 1 ? '' : 's'})`,
      category: 'Room',
      quantity: l.quantity || 1,
      unitPriceMinor: l.lineSubtotalMinor || snap.roomSubtotalMinor || 0,
      discountMinor: 0,
      serviceChargeMinor: 0,
      inclusiveTaxMinor: 0,
      exclusiveTaxMinor: 0,
      taxMinor: 0,
      totalMinor: l.lineSubtotalMinor || snap.roomSubtotalMinor || 0,
    }));

    const grandTotalMinor = snap.grandTotalMinor || 0;
    const paidMinor = booking.paidAmountMinor || 0;
    summary = {
      currency: snap.currency || branch?.currency || 'USD',
      lineItems: roomItems,
      subtotalMinor: (snap.roomSubtotalMinor || 0) - (snap.discountTotalMinor || 0),
      discountTotalMinor: snap.discountTotalMinor || 0,
      serviceChargeMinor: snap.serviceChargeMinor || 0,
      taxBreakdown,
      taxTotalMinor: snap.taxTotalMinor || 0,
      inclusiveTaxTotalMinor,
      exclusiveTaxTotalMinor,
      totalMinor: grandTotalMinor,
      paidMinor,
      balanceMinor: grandTotalMinor - paidMinor,
      paymentsSnapshot:
        paidMinor > 0
          ? [
              {
                paidAt: booking.createdAt,
                method: booking.paymentMethod || 'Card',
                reference: `ADV-${booking.reference}`,
                amountMinor: paidMinor,
              },
            ]
          : [],
    };
  }

  const yr = shortYear(new Date());
  const code = (branch?.code || 'HMS').toUpperCase();
  const invoiceNumber = await nextSequence(`PRO-${code}`, { padLength: 5, year: yr });
  const snapshots = buildSnapshots({ branch, booking, guest: booking.guest });

  const proforma = await Invoice.create({
    invoiceNumber,
    type: 'Proforma',
    branch: booking.branch,
    folio: folio?._id || null,
    booking: booking._id,
    guest: booking.guest?._id || booking.guest,
    ...summary,
    ...snapshots,
    status: 'Proforma',
    isImmutable: false,
    issuedAt: new Date(),
    issuedBy: req.user?.id || null,
  });

  await audit(
    req,
    'invoice.proforma_issue',
    'Invoice',
    null,
    { invoiceNumber, bookingRef: booking.reference, totalMinor: proforma.totalMinor },
    String(proforma._id)
  );

  return { invoice: proforma.toObject() };
}

export async function finaliseInvoiceForFolio(reqOrSystem, folioId, { issuedBy = null } = {}) {
  const folio = await Folio.findById(folioId);
  if (!folio) throw new NotFoundError('Folio not found');
  if (reqOrSystem?.user && reqOrSystem.user.roleName !== 'Guest') {
    ensureBranchAccess(reqOrSystem, folio.branch);
  }

  const existingFinal = await Invoice.findOne({
    folio: folio._id,
    type: 'Final',
    status: 'Finalised',
  }).lean();
  if (existingFinal) {
    return { invoice: existingFinal, idempotentReplay: true };
  }

  const [branch, booking, charges, payments] = await Promise.all([
    Branch.findById(folio.branch).lean(),
    Booking.findById(folio.booking)
      .populate('guest')
      .populate('lines.roomType', 'name code')
      .populate('lines.assignedRooms', 'roomNumber')
      .lean(),
    Charge.find({ folio: folio._id }).sort({ serviceDate: 1, createdAt: 1 }).lean(),
    Payment.find({ folio: folio._id }).sort({ createdAt: 1 }).lean(),
  ]);

  if (!booking) throw new NotFoundError('Reservation for folio not found');

  const summary = summarizeFolioFinancials({ folio, charges, payments, booking });
  const snapshots = buildSnapshots({ branch, booking, guest: booking.guest });
  const yr = shortYear(new Date());
  const code = (branch?.code || 'HMS').toUpperCase();
  const invoiceNumber = await nextSequence(`INV-${code}`, { padLength: 5, year: yr });
  const actorId = issuedBy || reqOrSystem?.user?.id || null;

  const invoice = await Invoice.create({
    invoiceNumber,
    type: 'Final',
    branch: folio.branch,
    folio: folio._id,
    booking: booking._id,
    guest: folio.guest,
    ...summary,
    ...snapshots,
    status: 'Finalised',
    isImmutable: true,
    issuedAt: new Date(),
    issuedBy: actorId,
  });

  if (folio.balanceMinor <= 0 && folio.status !== 'Closed') {
    folio.status = 'Closed';
    folio.settledAt = folio.settledAt || new Date();
    await folio.save();
  }

  await audit(
    reqOrSystem || null,
    'invoice.finalise',
    'Invoice',
    null,
    {
      invoiceNumber,
      folioNumber: folio.folioNumber,
      totalMinor: invoice.totalMinor,
      balanceMinor: invoice.balanceMinor,
    },
    String(invoice._id)
  );
  await emitDomainEvent(DOMAIN_EVENTS.INVOICE_FINALISED, {
    branchId: String(folio.branch),
    invoiceId: String(invoice._id),
    invoiceNumber: invoice.invoiceNumber,
    folioId: String(folio._id),
    bookingId: String(booking._id),
    totalMinor: invoice.totalMinor,
  });

  return { invoice: invoice.toObject(), idempotentReplay: false };
}

export async function listInvoices(req, query = {}) {
  const branch = await resolveStaffBranch(req, query.branchId);
  const { page, limit, skip } = buildListQuery(query);
  const filter = { branch: branch._id };
  if (query.type && ['Final', 'Proforma'].includes(query.type)) filter.type = query.type;
  if (query.status) filter.status = query.status;
  if (query.search?.trim()) {
    const regex = new RegExp(query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { invoiceNumber: regex },
      { 'bookingSnapshot.reference': regex },
      { 'guestSnapshot.name': regex },
    ];
  }

  const [items, total] = await Promise.all([
    Invoice.find(filter)
      .populate('guest', 'firstName lastName email')
      .populate('booking', 'reference status')
      .sort({ issuedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Invoice.countDocuments(filter),
  ]);

  return { items, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

export async function getInvoiceWithDetails(req, invoiceId) {
  const invoice = await Invoice.findById(invoiceId)
    .populate('issuedBy', 'firstName lastName')
    .lean();
  if (!invoice) throw new NotFoundError('Invoice not found');

  if (req?.user) {
    if (req.user.roleName === 'Guest') {
      const guestId = req.user.guestProfile ? String(req.user.guestProfile) : '';
      if (!guestId || String(invoice.guest) !== guestId) {
        throw new NotFoundError('Invoice not found');
      }
    } else {
      ensureBranchAccess(req, invoice.branch);
    }
  }

  const creditNotes = await CreditNote.find({ invoice: invoice._id })
    .populate('issuedBy', 'firstName lastName')
    .sort({ issuedAt: 1 })
    .lean();

  const creditedTotalMinor = creditNotes.reduce((s, cn) => s + (cn.amountMinor || 0), 0);
  const netTotalMinor = Math.max(0, (invoice.totalMinor || 0) - creditedTotalMinor);
  const netBalanceMinor = netTotalMinor - (invoice.paidMinor || 0);

  return {
    invoice,
    creditNotes,
    creditedTotalMinor,
    netTotalMinor,
    netBalanceMinor,
  };
}

export function buildInvoiceHtmlPreview(details) {
  const {
    invoice,
    creditNotes = [],
    creditedTotalMinor = 0,
    netBalanceMinor = invoice.balanceMinor,
  } = details;
  const currency = invoice.currency || 'USD';
  const branch = invoice.branchSnapshot || {};
  const guest = invoice.guestSnapshot || {};
  const bkg = invoice.bookingSnapshot || {};

  const rowsHtml = (invoice.lineItems || [])
    .map(
      (item) => `
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #E4DCCD;color:#3B4656;">${escapeHtml(
          formatIsoDate(item.serviceDate)
        )}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #E4DCCD;color:#0E1A2B;">
          <strong>${escapeHtml(item.description)}</strong>
          <span style="display:block;font-size:11px;color:#7B8594;">${escapeHtml(item.category)}</span>
        </td>
        <td style="padding:8px 10px;border-bottom:1px solid #E4DCCD;text-align:center;">${item.quantity}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #E4DCCD;text-align:right;font-variant-numeric:tabular-nums;">${escapeHtml(
          formatMoney(item.unitPriceMinor, currency)
        )}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #E4DCCD;text-align:right;font-variant-numeric:tabular-nums;">${escapeHtml(
          formatMoney(item.totalMinor, currency)
        )}</td>
      </tr>`
    )
    .join('');

  const taxesHtml = (invoice.taxBreakdown || [])
    .map(
      (t) => `
      <tr>
        <td style="padding:4px 0;color:#3B4656;">${escapeHtml(t.name)} (${t.ratePercent}% · ${
          t.isInclusive ? 'Included' : 'Exclusive'
        })</td>
        <td style="padding:4px 0;text-align:right;font-variant-numeric:tabular-nums;">${escapeHtml(
          formatMoney(t.amountMinor, currency)
        )}</td>
      </tr>`
    )
    .join('');

  const paymentsHtml = (invoice.paymentsSnapshot || [])
    .map(
      (p) => `
      <tr>
        <td style="padding:4px 0;color:#3B4656;">${escapeHtml(p.method)} (${escapeHtml(
          p.reference || formatIsoDate(p.paidAt)
        )})</td>
        <td style="padding:4px 0;text-align:right;color:#3F7D5C;font-variant-numeric:tabular-nums;">-${escapeHtml(
          formatMoney(p.amountMinor, currency)
        )}</td>
      </tr>`
    )
    .join('');

  const creditsHtml = creditNotes
    .map(
      (cn) => `
      <tr>
        <td style="padding:4px 0;color:#B24A45;">Credit Note ${escapeHtml(cn.creditNoteNumber)} — ${escapeHtml(cn.reason)}</td>
        <td style="padding:4px 0;text-align:right;color:#B24A45;font-variant-numeric:tabular-nums;">-${escapeHtml(
          formatMoney(cn.amountMinor, currency)
        )}</td>
      </tr>`
    )
    .join('');

  return `
    <div style="font-family:'DM Sans',Arial,sans-serif;background:#FAF6EF;color:#0E1A2B;padding:24px;max-width:780px;margin:0 auto;border:1px solid #E4DCCD;border-radius:10px;">
      <div style="background:#16263D;color:#FAF6EF;padding:20px 24px;border-radius:8px;display:flex;justify-content:space-between;align-items:flex-start;">
        <div>
          <div style="color:#D8BC84;font-size:10px;letter-spacing:0.18em;font-weight:700;text-transform:uppercase;">LUXURYSTAY HOSPITALITY</div>
          <h1 style="margin:6px 0 2px;font-family:'Cormorant Garamond',Georgia,serif;font-size:26px;font-weight:600;">${
            invoice.type === 'Proforma' ? 'Proforma Statement' : 'Tax Invoice'
          }</h1>
          <div style="font-size:12px;color:#EFE7DA;">${escapeHtml(branch.name)} (${escapeHtml(branch.code)}) · ${escapeHtml(branch.addressText)}</div>
        </div>
        <div style="text-align:right;">
          <div style="color:#D8BC84;font-weight:700;font-size:14px;">${escapeHtml(invoice.invoiceNumber)}</div>
          <div style="font-size:11px;color:#EFE7DA;margin-top:4px;">Issued ${escapeHtml(
            formatIsoDate(invoice.issuedAt)
          )}</div>
          <div style="font-size:11px;color:#D8BC84;margin-top:2px;">Status: ${escapeHtml(invoice.status)}</div>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:18px 0;padding:14px;background:#FFFFFF;border:1px solid #E4DCCD;border-radius:8px;font-size:13px;">
        <div>
          <div style="font-size:10px;text-transform:uppercase;color:#7B8594;letter-spacing:0.12em;">Billed To</div>
          <div style="font-weight:600;margin-top:3px;">${escapeHtml(guest.name)}</div>
          <div style="color:#3B4656;">${escapeHtml(guest.email)}</div>
          <div style="color:#3B4656;">${escapeHtml(guest.phone)} ${guest.maskedId ? `· ID ${escapeHtml(guest.maskedId)}` : ''}</div>
        </div>
        <div>
          <div style="font-size:10px;text-transform:uppercase;color:#7B8594;letter-spacing:0.12em;">Stay Summary</div>
          <div style="font-weight:600;margin-top:3px;">Booking ${escapeHtml(bkg.reference)}</div>
          <div style="color:#3B4656;">${escapeHtml(formatIsoDate(bkg.checkIn))} – ${escapeHtml(
            formatIsoDate(bkg.checkOut)
          )} (${bkg.nights} nights)</div>
          <div style="color:#3B4656;">Rooms: ${escapeHtml(bkg.roomNumbers || 'Assigned at property')}</div>
        </div>
      </div>

      <table style="width:100%;border-collapse:collapse;background:#FFFFFF;border:1px solid #E4DCCD;font-size:12px;">
        <thead>
          <tr style="background:#EFE7DA;color:#0E1A2B;text-align:left;">
            <th style="padding:8px 10px;">Date</th>
            <th style="padding:8px 10px;">Description</th>
            <th style="padding:8px 10px;text-align:center;">Qty</th>
            <th style="padding:8px 10px;text-align:right;">Unit</th>
            <th style="padding:8px 10px;text-align:right;">Total</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>

      <div style="margin-top:16px;padding:14px 18px;background:#FFFFFF;border:1px solid #E4DCCD;border-radius:8px;font-size:13px;">
        <table style="width:100%;border-collapse:collapse;">
          <tr><td style="padding:4px 0;color:#3B4656;">Subtotal</td><td style="text-align:right;">${escapeHtml(
            formatMoney(invoice.subtotalMinor, currency)
          )}</td></tr>
          ${
            invoice.discountTotalMinor > 0
              ? `<tr><td style="padding:4px 0;color:#3F7D5C;">Discounts Applied</td><td style="text-align:right;color:#3F7D5C;">-${escapeHtml(
                  formatMoney(invoice.discountTotalMinor, currency)
                )}</td></tr>`
              : ''
          }
          ${
            invoice.serviceChargeMinor > 0
              ? `<tr><td style="padding:4px 0;color:#3B4656;">Service Charge</td><td style="text-align:right;">${escapeHtml(
                  formatMoney(invoice.serviceChargeMinor, currency)
                )}</td></tr>`
              : ''
          }
          ${taxesHtml}
          <tr style="border-top:1px solid #E4DCCD;font-weight:700;font-size:14px;">
            <td style="padding:8px 0;">Invoice Total</td>
            <td style="padding:8px 0;text-align:right;">${escapeHtml(
              formatMoney(invoice.totalMinor, currency)
            )}</td>
          </tr>
          ${paymentsHtml}
          ${creditsHtml}
          ${
            creditedTotalMinor > 0
              ? `<tr><td style="padding:4px 0;font-weight:600;">Net Adjusted Total</td><td style="text-align:right;font-weight:600;">${escapeHtml(
                  formatMoney(invoice.totalMinor - creditedTotalMinor, currency)
                )}</td></tr>`
              : ''
          }
          <tr style="border-top:2px solid #B58E4C;font-weight:700;font-size:15px;">
            <td style="padding:8px 0;">Balance Due</td>
            <td style="padding:8px 0;text-align:right;">${escapeHtml(
              formatMoney(netBalanceMinor, currency)
            )}</td>
          </tr>
        </table>
      </div>
    </div>`;
}

export function buildInvoicePdfBuffer(details) {
  const {
    invoice,
    creditNotes = [],
    creditedTotalMinor = 0,
    netBalanceMinor = invoice.balanceMinor,
  } = details;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const currency = invoice.currency || 'USD';
    const branch = invoice.branchSnapshot || {};
    const guest = invoice.guestSnapshot || {};
    const bkg = invoice.bookingSnapshot || {};

    doc.rect(0, 0, doc.page.width, 108).fill('#16263D');
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#D8BC84')
      .text('LUXURYSTAY HOSPITALITY', 48, 26, { characterSpacing: 2.2 });
    doc
      .font('Times-Bold')
      .fontSize(24)
      .fillColor('#FAF6EF')
      .text(invoice.type === 'Proforma' ? 'Proforma Invoice' : 'Tax Invoice', 48, 42);
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#EFE7DA')
      .text(`${branch.name || 'Property'} (${branch.code || 'HMS'})`, 48, 72)
      .text(branch.addressText || branch.email || '', 48, 84, { width: 320 });

    doc
      .font('Helvetica-Bold')
      .fontSize(12)
      .fillColor('#D8BC84')
      .text(invoice.invoiceNumber, 360, 42, { width: 187, align: 'right' });
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#FAF6EF')
      .text(`Issued: ${formatIsoDate(invoice.issuedAt)}`, 360, 60, { width: 187, align: 'right' })
      .text(`Status: ${invoice.status}`, 360, 74, { width: 187, align: 'right' });

    let y = 128;
    doc
      .font('Times-Bold')
      .fontSize(12)
      .fillColor('#0E1A2B')
      .text('Guest & Stay Information', 48, y);
    y += 18;
    doc.strokeColor('#E4DCCD').lineWidth(1).moveTo(48, y).lineTo(547, y).stroke();
    y += 10;

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#7B8594').text('BILLED TO', 48, y);
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#7B8594').text('RESERVATION', 310, y);
    y += 12;
    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor('#0E1A2B')
      .text(guest.name || 'Guest', 48, y);
    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor('#0E1A2B')
      .text(`Ref: ${bkg.reference || '—'}`, 310, y);
    y += 14;
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#3B4656')
      .text(`${guest.email || '—'} · ${guest.phone || '—'}`, 48, y, { width: 250 });
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#3B4656')
      .text(
        `${formatIsoDate(bkg.checkIn)} – ${formatIsoDate(bkg.checkOut)} (${bkg.nights || 1} nights)`,
        310,
        y,
        { width: 237 }
      );
    y += 14;
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#3B4656')
      .text(guest.maskedId ? `ID: ${guest.maskedId}` : '', 48, y);
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#3B4656')
      .text(`Rooms: ${bkg.roomNumbers || '—'}`, 310, y);

    y += 28;

    doc.rect(48, y, 499, 22).fill('#EFE7DA');
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0E1A2B');
    doc.text('DATE', 54, y + 7, { width: 68 });
    doc.text('DESCRIPTION & CATEGORY', 124, y + 7, { width: 220 });
    doc.text('QTY', 350, y + 7, { width: 32, align: 'center' });
    doc.text('UNIT', 386, y + 7, { width: 74, align: 'right' });
    doc.text('AMOUNT', 464, y + 7, { width: 78, align: 'right' });
    y += 26;

    const ensurePageSpace = (needed = 40) => {
      if (y + needed > 750) {
        doc.addPage();
        y = 48;
      }
    };

    for (const line of invoice.lineItems || []) {
      ensurePageSpace(28);
      doc.font('Helvetica').fontSize(8.5).fillColor('#3B4656');
      doc.text(formatIsoDate(line.serviceDate), 54, y, { width: 68 });
      doc
        .fillColor('#0E1A2B')
        .text(`${line.description} (${line.category})`, 124, y, { width: 222 });
      doc.text(String(line.quantity || 1), 350, y, { width: 32, align: 'center' });
      doc.text(formatMoney(line.unitPriceMinor, currency), 386, y, { width: 74, align: 'right' });
      doc.font('Helvetica-Bold').text(formatMoney(line.totalMinor, currency), 464, y, {
        width: 78,
        align: 'right',
      });
      y += 20;
      doc
        .strokeColor('#EFE7DA')
        .lineWidth(0.5)
        .moveTo(48, y - 3)
        .lineTo(547, y - 3)
        .stroke();
    }

    y += 14;
    ensurePageSpace(160);

    const drawSummaryRow = (label, valueStr, { bold = false, color = '#0E1A2B' } = {}) => {
      doc
        .font(bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(bold ? 10 : 9)
        .fillColor(color);
      doc.text(label, 290, y, { width: 170 });
      doc.text(valueStr, 464, y, { width: 78, align: 'right' });
      y += bold ? 17 : 14;
    };

    drawSummaryRow('Subtotal', formatMoney(invoice.subtotalMinor, currency));
    if (invoice.discountTotalMinor > 0) {
      drawSummaryRow('Discounts Applied', `-${formatMoney(invoice.discountTotalMinor, currency)}`, {
        color: '#3F7D5C',
      });
    }
    if (invoice.serviceChargeMinor > 0) {
      drawSummaryRow('Service Charge', formatMoney(invoice.serviceChargeMinor, currency));
    }
    for (const tax of invoice.taxBreakdown || []) {
      drawSummaryRow(
        `${tax.name} (${tax.ratePercent}% · ${tax.isInclusive ? 'Incl.' : 'Excl.'})`,
        formatMoney(tax.amountMinor, currency)
      );
    }

    doc.strokeColor('#E4DCCD').lineWidth(1).moveTo(290, y).lineTo(547, y).stroke();
    y += 6;
    drawSummaryRow('Invoice Total', formatMoney(invoice.totalMinor, currency), { bold: true });

    for (const pay of invoice.paymentsSnapshot || []) {
      drawSummaryRow(
        `${pay.method} (${pay.reference || formatIsoDate(pay.paidAt)})`,
        `-${formatMoney(pay.amountMinor, currency)}`,
        { color: '#3F7D5C' }
      );
    }

    for (const cn of creditNotes) {
      drawSummaryRow(
        `Credit Note ${cn.creditNoteNumber}`,
        `-${formatMoney(cn.amountMinor, currency)}`,
        {
          color: '#B24A45',
        }
      );
    }

    if (creditedTotalMinor > 0) {
      drawSummaryRow(
        'Net Total After Credit Notes',
        formatMoney(Math.max(0, invoice.totalMinor - creditedTotalMinor), currency),
        { bold: true }
      );
    }

    doc.strokeColor('#B58E4C').lineWidth(1.5).moveTo(290, y).lineTo(547, y).stroke();
    y += 8;
    drawSummaryRow('Balance Due', formatMoney(netBalanceMinor, currency), {
      bold: true,
      color: netBalanceMinor <= 0 ? '#3F7D5C' : '#0E1A2B',
    });

    y += 24;
    ensurePageSpace(40);
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#7B8594')
      .text(
        `${branch.name || 'LuxuryStay'} · Enquiries: ${branch.email || 'concierge@luxurystay.example'} · Finalised invoices are immutable; adjustments require a formal credit note.`,
        48,
        y,
        { width: 499 }
      );

    doc.end();
  });
}

export async function emailInvoice(reqOrSystem, invoiceId, { toEmail = '' } = {}) {
  const details = await getInvoiceWithDetails(reqOrSystem, invoiceId);
  const { invoice } = details;
  const recipient = (toEmail || invoice.guestSnapshot?.email || '').trim();
  if (!recipient) {
    throw new ValidationError('No recipient email address found for this invoice');
  }

  const pdfBuffer =
    process.env.SEED_SUPPRESS_MAIL === 'true'
      ? Buffer.alloc(0)
      : await buildInvoicePdfBuffer(details);
  const html = buildInvoiceHtmlPreview(details);

  const info = await sendMail({
    to: recipient,
    subject: `${invoice.branchSnapshot?.name || 'LuxuryStay'} — ${
      invoice.type === 'Proforma' ? 'Proforma Statement' : 'Tax Invoice'
    } ${invoice.invoiceNumber}`,
    html,
    attachments: [
      {
        filename: `${invoice.invoiceNumber}.pdf`,
        content: pdfBuffer,
        contentType: 'application/pdf',
      },
    ],
  });

  // Update email tracking metadata explicitly allowed on immutable invoices
  await Invoice.updateOne(
    { _id: invoice._id },
    {
      $set: { emailedAt: new Date(), lastEmailedTo: recipient },
      $inc: { emailCount: 1 },
    }
  );

  await audit(
    reqOrSystem || null,
    'invoice.email',
    'Invoice',
    null,
    { invoiceNumber: invoice.invoiceNumber, to: recipient },
    String(invoice._id)
  );

  return { sentTo: recipient, messageId: info?.messageId || 'dispatched' };
}

export async function issueCreditNote(req, invoiceId, payload) {
  const invoice = await Invoice.findById(invoiceId);
  if (!invoice) throw new NotFoundError('Invoice not found');
  ensureBranchAccess(req, invoice.branch);

  if (invoice.type !== 'Final' || invoice.status !== 'Finalised') {
    throw new ConflictError('Credit notes can only be issued against Finalised invoices');
  }

  const existingCredits = await CreditNote.find({ invoice: invoice._id })
    .select('amountMinor')
    .lean();
  const creditedSoFar = existingCredits.reduce((s, c) => s + (c.amountMinor || 0), 0);
  const maxCreditable = Math.max(0, invoice.totalMinor - creditedSoFar);

  if (payload.amountMinor > maxCreditable) {
    throw new BadRequestError(
      `Credit note cannot exceed remaining invoice amount (${formatMoney(maxCreditable, invoice.currency)})`
    );
  }

  const branch = await Branch.findById(invoice.branch).select('code timezone').lean();
  const yr = shortYear(new Date());
  const code = (branch?.code || 'HMS').toUpperCase();
  const creditNoteNumber = await nextSequence(`CN-${code}`, { padLength: 5, year: yr });

  let postedChargeId = null;
  if (payload.postToFolio !== false && invoice.folio) {
    await assertBusinessDayOpen(req, invoice.branch, new Date(), branch?.timezone || 'UTC', {
      overrideClosedDay: payload.overrideClosedDay,
      overrideReason: payload.overrideReason,
    });

    const charge = await Charge.create({
      folio: invoice.folio,
      branch: invoice.branch,
      category: 'Adjustment',
      description: `Credit Note ${creditNoteNumber}: ${payload.reason.trim()}`,
      serviceDate: new Date(),
      quantity: 1,
      unitPriceMinor: -payload.amountMinor,
      taxMinor: 0,
      totalMinor: -payload.amountMinor,
      sourceType: 'credit_note',
      sourceRef: creditNoteNumber,
      postedBy: req.user.id,
    });
    postedChargeId = charge._id;
    await recalculateFolioTotals(invoice.folio);
  }

  const creditNote = await CreditNote.create({
    creditNoteNumber,
    branch: invoice.branch,
    invoice: invoice._id,
    folio: invoice.folio,
    currency: invoice.currency,
    subtotalMinor: payload.amountMinor,
    taxTotalMinor: 0,
    amountMinor: payload.amountMinor,
    creditNoteType: payload.creditNoteType || 'Correction',
    postToFolio: payload.postToFolio !== false,
    charge: postedChargeId,
    reason: payload.reason.trim(),
    issuedBy: req.user.id,
    issuedAt: new Date(),
  });

  await audit(
    req,
    'invoice.credit_note_issue',
    'CreditNote',
    null,
    {
      creditNoteNumber,
      invoiceNumber: invoice.invoiceNumber,
      amountMinor: payload.amountMinor,
      reason: payload.reason.trim(),
    },
    String(creditNote._id)
  );
  await emitDomainEvent(DOMAIN_EVENTS.CREDIT_NOTE_ISSUED, {
    branchId: String(invoice.branch),
    invoiceId: String(invoice._id),
    creditNoteId: String(creditNote._id),
    creditNoteNumber,
    amountMinor: payload.amountMinor,
  });

  return { creditNote: creditNote.toObject() };
}
