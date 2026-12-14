import PDFDocument from 'pdfkit';
import { formatMoney } from '../utils/money.js';

function formatIsoDate(value, timeZone = 'UTC') {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(value));
}

function drawRule(doc, y) {
  doc.strokeColor('#E4DCCD').lineWidth(1).moveTo(48, y).lineTo(547, y).stroke();
}

function drawField(doc, label, value, x, y, width = 230) {
  doc.font('Helvetica-Bold').fontSize(8).fillColor('#7B8594').text(label.toUpperCase(), x, y, {
    width,
  });
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor('#0E1A2B')
    .text(value || '—', x, y + 11, {
      width,
    });
}

export function buildRegistrationCardPdf({ booking, branch }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const tz = branch?.timezone || 'UTC';
    const currency = booking.priceSnapshot?.currency || branch?.currency || 'USD';
    const guestName = `${booking.contact?.firstName || booking.guest?.firstName || ''} ${
      booking.contact?.lastName || booking.guest?.lastName || ''
    }`.trim();
    const roomNumbers = (booking.lines || [])
      .flatMap((l) => (l.assignedRooms || []).map((r) => r.roomNumber || r))
      .filter(Boolean)
      .join(', ');
    const roomSummary = (booking.lines || [])
      .map(
        (l) => `${l.quantity}× ${l.roomType?.name || 'Suite'} (${l.ratePlan?.name || 'Standard'})`
      )
      .join('; ');

    const idInfo = booking.checkInDetails?.idCaptured?.maskedNumber
      ? `${booking.checkInDetails.idCaptured.type || 'ID'} ${booking.checkInDetails.idCaptured.maskedNumber}`
      : booking.guest?.idDocument?.maskedNumber
        ? `${booking.guest.idDocument.type || 'ID'} ${booking.guest.idDocument.maskedNumber}`
        : 'Pending Verification';

    doc.rect(0, 0, doc.page.width, 96).fill('#16263D');
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#D8BC84')
      .text('LUXURYSTAY HOSPITALITY', 48, 28, { characterSpacing: 2 });
    doc
      .font('Helvetica-Bold')
      .fontSize(20)
      .fillColor('#FAF6EF')
      .text('Guest Registration Card', 48, 44);
    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor('#EFE7DA')
      .text(`${branch?.name || 'Property'} (${branch?.code || 'HMS'})`, 48, 70);
    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor('#D8BC84')
      .text(`Ref: ${booking.reference}`, 380, 48, { width: 167, align: 'right' });

    let y = 120;
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#0E1A2B').text('Guest Details', 48, y);
    y += 18;
    drawRule(doc, y);
    y += 12;

    drawField(doc, 'Primary Guest', guestName || 'Guest', 48, y);
    drawField(doc, 'Identity Document', idInfo, 305, y);
    y += 38;
    drawField(doc, 'Email Address', booking.contact?.email || booking.guest?.email || '—', 48, y);
    drawField(doc, 'Phone Number', booking.contact?.phone || booking.guest?.phone || '—', 305, y);
    y += 42;

    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor('#0E1A2B')
      .text('Stay & Accommodation', 48, y);
    y += 18;
    drawRule(doc, y);
    y += 12;

    drawField(
      doc,
      'Check-In Date',
      `${formatIsoDate(booking.checkIn, tz)} (${branch?.checkInTime || '14:00'})`,
      48,
      y
    );
    drawField(
      doc,
      'Check-Out Date',
      `${formatIsoDate(booking.checkOut, tz)} (${branch?.checkOutTime || '12:00'})`,
      305,
      y
    );
    y += 38;
    drawField(doc, 'Assigned Room(s)', roomNumbers || 'Pending Assignment', 48, y);
    drawField(
      doc,
      'Guests & Nights',
      `${booking.adults} Adults${booking.children ? `, ${booking.children} Children` : ''} · ${booking.nights} Night(s)`,
      305,
      y
    );
    y += 38;
    drawField(doc, 'Room Type & Rate Plan', roomSummary || 'Standard Accommodation', 48, y, 495);
    y += 42;

    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor('#0E1A2B')
      .text('Settlement & Security', 48, y);
    y += 18;
    drawRule(doc, y);
    y += 12;

    drawField(
      doc,
      'Total Stay Quote',
      formatMoney(booking.priceSnapshot?.grandTotalMinor || 0, currency),
      48,
      y
    );
    drawField(
      doc,
      'Paid to Date',
      formatMoney(booking.paidAmountMinor || 0, currency),
      215,
      y,
      150
    );
    drawField(
      doc,
      'Pre-Auth / Guarantee',
      booking.checkInDetails?.preauthAmountMinor > 0
        ? `${formatMoney(booking.checkInDetails.preauthAmountMinor, currency)} (${booking.checkInDetails.preauthAuthCode || 'Pre-Auth'})`
        : booking.guaranteeType || booking.paymentMethod || 'PayAtHotel',
      380,
      y,
      167
    );
    y += 42;

    const extrasList = (booking.checkInDetails?.additionalGuests || [])
      .map((g) => `${g.firstName} ${g.lastName}${g.relationship ? ` (${g.relationship})` : ''}`)
      .join(', ');
    if (extrasList) {
      drawField(doc, 'Additional Registered Guests', extrasList, 48, y, 495);
      y += 40;
    }

    drawField(
      doc,
      'Keys Issued & Notes',
      `Keys Issued: ${booking.checkInDetails?.keysIssuedCount || 0}${booking.specialRequests ? ` | Special Requests: ${booking.specialRequests}` : ''}`,
      48,
      y,
      495
    );
    y += 46;

    doc.font('Helvetica-Bold').fontSize(9).fillColor('#0E1A2B').text('Guest Declaration', 48, y);
    y += 14;
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#3B4656')
      .text(
        'I confirm the registration details above are accurate and agree to the property terms, incidental pre-authorisation, smoking policy, and check-out schedule. Early departure or late check-out fees apply per published rate policy.',
        48,
        y,
        { width: 499, lineGap: 2 }
      );

    const sigY = Math.max(y + 64, 650);
    drawRule(doc, sigY);
    doc
      .rect(48, sigY + 14, 235, 56)
      .strokeColor('#B58E4C')
      .lineWidth(0.8)
      .stroke();
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#7B8594')
      .text('Guest Signature', 56, sigY + 54);

    doc
      .rect(312, sigY + 14, 235, 56)
      .strokeColor('#E4DCCD')
      .lineWidth(0.8)
      .stroke();
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#7B8594')
      .text('Date & Front Desk Representative Signature', 320, sigY + 54);

    doc.end();
  });
}
