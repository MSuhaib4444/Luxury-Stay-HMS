function wrapBrandedEmail({ eyebrow, heading, bodyHtml, ctaLabel, ctaUrl, footerNote }) {
  return `
  <div style="background-color:#FAF6EF;padding:40px 20px;font-family:'DM Sans',Arial,sans-serif;color:#3B4656;">
    <div style="max-width:560px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E4DCCD;border-radius:10px;overflow:hidden;">
      <div style="background-color:#16263D;padding:28px 32px;border-bottom:3px solid #B58E4C;">
        <p style="margin:0;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#D8BC84;">${eyebrow}</p>
        <h1 style="margin:8px 0 0;font-family:'Cormorant Garamond',Georgia,serif;font-size:28px;font-weight:600;color:#FAF6EF;">
          ${heading}
        </h1>
      </div>
      <div style="padding:32px;line-height:1.6;font-size:15px;color:#3B4656;">
        ${bodyHtml}
        ${
          ctaUrl
            ? `<div style="margin:28px 0;">
                <a href="${ctaUrl}" style="display:inline-block;background-color:#B58E4C;color:#0E1A2B;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:6px;">
                  ${ctaLabel}
                </a>
              </div>`
            : ''
        }
        <p style="margin:24px 0 0;font-size:12px;color:#7B8594;">${footerNote}</p>
      </div>
    </div>
  </div>`;
}

export function renderVerificationEmail({ firstName, verifyUrl }) {
  return wrapBrandedEmail({
    eyebrow: 'LuxuryStay Hospitality',
    heading: 'Confirm Your Email Address',
    bodyHtml: `<p>Dear ${firstName},</p>
      <p>Thank you for registering with LuxuryStay Hospitality. Please confirm your email address to complete your guest profile.</p>`,
    ctaLabel: 'Verify Email',
    ctaUrl: verifyUrl,
    footerNote:
      'This verification link expires in 24 hours. If you did not create an account, you may ignore this email.',
  });
}

export function renderPasswordResetEmail({ firstName, resetUrl }) {
  return wrapBrandedEmail({
    eyebrow: 'Account Security',
    heading: 'Reset Your Password',
    bodyHtml: `<p>Dear ${firstName},</p>
      <p>We received a request to reset the password for your LuxuryStay Hospitality account.</p>`,
    ctaLabel: 'Reset Password',
    ctaUrl: resetUrl,
    footerNote:
      'This link expires in 30 minutes. If you did not request a reset, your password remains unchanged.',
  });
}

export function renderOtpEmail({ firstName, otp }) {
  return wrapBrandedEmail({
    eyebrow: 'Two-Factor Verification',
    heading: 'Your Sign-In Security Code',
    bodyHtml: `<p>Dear ${firstName},</p>
      <p>Use the one-time verification code below to complete your sign-in:</p>
      <div style="margin:24px 0;padding:16px 24px;background-color:#FAF6EF;border:1px solid #E4DCCD;border-radius:6px;text-align:center;font-size:28px;font-weight:600;letter-spacing:0.25em;color:#0E1A2B;">
        ${otp}
      </div>`,
    ctaLabel: null,
    ctaUrl: null,
    footerNote:
      'This verification code expires in 10 minutes and should never be shared with anyone.',
  });
}

export function renderStaffInviteEmail({ firstName, email, tempPassword, loginUrl }) {
  return wrapBrandedEmail({
    eyebrow: 'Staff Onboarding',
    heading: 'Welcome to LuxuryStay Hospitality',
    bodyHtml: `<p>Dear ${firstName},</p>
      <p>Your staff console account has been prepared. Sign in with the temporary credentials below; you will be prompted to set a personal password on your first sign-in.</p>
      <div style="margin:20px 0;padding:16px 20px;background-color:#FAF6EF;border:1px solid #E4DCCD;border-radius:6px;font-size:14px;color:#0E1A2B;">
        <p style="margin:0 0 6px;"><strong>Email:</strong> ${email}</p>
        <p style="margin:0;"><strong>Temporary Password:</strong> ${tempPassword}</p>
      </div>`,
    ctaLabel: 'Open Staff Console',
    ctaUrl: loginUrl,
    footerNote:
      'Do not share your temporary password. Contact your manager if you need assistance.',
  });
}

export function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderBookingConfirmationEmail({
  firstName,
  reference,
  branchName,
  checkInLabel,
  checkOutLabel,
  nights,
  roomSummary,
  extrasSummary = '',
  totalFormatted,
  depositFormatted,
  cancellationPolicy,
  portalUrl,
}) {
  return wrapBrandedEmail({
    eyebrow: 'Reservation Confirmed',
    heading: `Your Stay at ${escapeHtml(branchName)}`,
    bodyHtml: `<p>Dear ${escapeHtml(firstName || 'Guest')},</p>
      <p>We are delighted to confirm your upcoming stay at <strong>${escapeHtml(branchName)}</strong>.</p>
      <div style="margin:20px 0;padding:16px 20px;background-color:#FAF6EF;border:1px solid #E4DCCD;border-radius:6px;font-size:14px;color:#0E1A2B;">
        <p style="margin:0 0 6px;"><strong>Reference:</strong> ${escapeHtml(reference)}</p>
        <p style="margin:0 0 6px;"><strong>Dates:</strong> ${escapeHtml(checkInLabel)} to ${escapeHtml(checkOutLabel)} (${nights} night${nights === 1 ? '' : 's'})</p>
        <p style="margin:0 0 6px;"><strong>Accommodation:</strong> ${escapeHtml(roomSummary)}</p>
        ${extrasSummary ? `<p style="margin:0 0 6px;"><strong>Selected Extras:</strong> ${escapeHtml(extrasSummary)}</p>` : ''}
        <p style="margin:0 0 6px;"><strong>Total Stay:</strong> ${escapeHtml(totalFormatted)}</p>
        <p style="margin:0;"><strong>Deposit / Guarantee:</strong> ${escapeHtml(depositFormatted)}</p>
      </div>
      <p style="font-size:13px;color:#3B4656;"><strong>Cancellation terms:</strong> ${escapeHtml(cancellationPolicy)}</p>`,
    ctaLabel: 'View Reservation',
    ctaUrl: portalUrl,
    footerNote:
      'A calendar invitation (.ics) is attached for your convenience. Your stay begins at check-in.',
  });
}

export function renderBookingModificationEmail({
  firstName,
  reference,
  branchName,
  checkInLabel,
  checkOutLabel,
  nights,
  roomSummary,
  totalFormatted,
  priceDeltaLabel,
  portalUrl,
}) {
  return wrapBrandedEmail({
    eyebrow: 'Reservation Updated',
    heading: `Updated Itinerary - ${reference}`,
    bodyHtml: `<p>Dear ${firstName || 'Guest'},</p>
      <p>Your reservation at <strong>${branchName}</strong> has been updated as requested.</p>
      <div style="margin:20px 0;padding:16px 20px;background-color:#FAF6EF;border:1px solid #E4DCCD;border-radius:6px;font-size:14px;color:#0E1A2B;">
        <p style="margin:0 0 6px;"><strong>Reference:</strong> ${reference}</p>
        <p style="margin:0 0 6px;"><strong>Revised Dates:</strong> ${checkInLabel} to ${checkOutLabel} (${nights} night${nights === 1 ? '' : 's'})</p>
        <p style="margin:0 0 6px;"><strong>Accommodation:</strong> ${roomSummary}</p>
        <p style="margin:0 0 6px;"><strong>New Total:</strong> ${totalFormatted}</p>
        <p style="margin:0;"><strong>Adjustment:</strong> ${priceDeltaLabel}</p>
      </div>`,
    ctaLabel: 'Manage Reservation',
    ctaUrl: portalUrl,
    footerNote: 'An updated calendar invitation (.ics) is attached.',
  });
}

export function renderBookingCancellationEmail({
  firstName,
  reference,
  branchName,
  feeFormatted,
  refundFormatted,
  reason,
}) {
  return wrapBrandedEmail({
    eyebrow: 'Reservation Cancelled',
    heading: `Cancellation Confirmation - ${reference}`,
    bodyHtml: `<p>Dear ${firstName || 'Guest'},</p>
      <p>Your reservation <strong>${reference}</strong> at <strong>${branchName}</strong> has been cancelled.</p>
      <div style="margin:20px 0;padding:16px 20px;background-color:#FAF6EF;border:1px solid #E4DCCD;border-radius:6px;font-size:14px;color:#0E1A2B;">
        <p style="margin:0 0 6px;"><strong>Cancellation Fee:</strong> ${feeFormatted}</p>
        <p style="margin:0 0 6px;"><strong>Refund Eligible:</strong> ${refundFormatted}</p>
        ${reason ? `<p style="margin:0;"><strong>Reason:</strong> ${reason}</p>` : ''}
      </div>`,
    ctaLabel: null,
    ctaUrl: null,
    footerNote: 'We hope to welcome you to LuxuryStay Hospitality on a future occasion.',
  });
}

export function renderPreArrivalReminderEmail({
  firstName,
  reference,
  branchName,
  checkInLabel,
  checkInTime,
  roomSummary,
  portalUrl,
}) {
  return wrapBrandedEmail({
    eyebrow: 'Pre-Arrival Concierge',
    heading: `We Look Forward to Welcoming You`,
    bodyHtml: `<p>Dear ${firstName || 'Guest'},</p>
      <p>Your stay at <strong>${branchName}</strong> begins in 48 hours. Check-in opens at ${checkInTime} on ${checkInLabel}.</p>
      <div style="margin:20px 0;padding:16px 20px;background-color:#FAF6EF;border:1px solid #E4DCCD;border-radius:6px;font-size:14px;color:#0E1A2B;">
        <p style="margin:0 0 6px;"><strong>Reference:</strong> ${reference}</p>
        <p style="margin:0;"><strong>Reserved:</strong> ${roomSummary}</p>
      </div>`,
    ctaLabel: 'Add Preferences or Requests',
    ctaUrl: portalUrl,
    footerNote: 'Our concierge team is at your disposal for airport transfers or dining requests.',
  });
}

export function renderNoShowEmail({ firstName, reference, branchName, feeFormatted }) {
  return wrapBrandedEmail({
    eyebrow: 'Reservation Status Notice',
    heading: `No-Show Recorded - ${reference}`,
    bodyHtml: `<p>Dear ${firstName || 'Guest'},</p>
      <p>Because check-in did not occur before the arrival cut-off for reservation <strong>${reference}</strong> at <strong>${branchName}</strong>, the reservation has been marked as a no-show and remaining nights have been released.</p>
      <p><strong>Applied Policy Fee:</strong> ${feeFormatted}</p>`,
    ctaLabel: null,
    ctaUrl: null,
    footerNote: 'Please contact our reservations desk if you experienced travel disruption.',
  });
}

export function renderGuestAccountInviteEmail({ firstName, reference, branchName, activateUrl }) {
  return wrapBrandedEmail({
    eyebrow: 'Guest Portal Invitation',
    heading: 'Manage Your Upcoming Stay Online',
    bodyHtml: `<p>Dear ${escapeHtml(firstName || 'Guest')},</p>
      <p>Thank you for reserving with <strong>${escapeHtml(branchName || 'LuxuryStay Hospitality')}</strong> (reference <strong>${escapeHtml(reference)}</strong>).</p>
      <p>We have prepared a complimentary LuxuryStay Guest Portal profile for you. Set a password using the button below to view your itinerary, download invoices, request room service, and earn loyalty privileges.</p>`,
    ctaLabel: 'Activate Guest Portal',
    ctaUrl: activateUrl,
    footerNote:
      'This invitation link expires in 7 days. If you already prefer booking without an account, no action is needed.',
  });
}

export function renderContactEnquiryEmail({ name, email, phone, branchName, subject, message }) {
  return wrapBrandedEmail({
    eyebrow: 'New Website Enquiry',
    heading: escapeHtml(subject || 'Guest Concierge Enquiry'),
    bodyHtml: `<p>A new enquiry was submitted via the LuxuryStay website contact desk.</p>
      <div style="margin:20px 0;padding:16px 20px;background-color:#FAF6EF;border:1px solid #E4DCCD;border-radius:6px;font-size:14px;color:#0E1A2B;">
        <p style="margin:0 0 6px;"><strong>Property:</strong> ${escapeHtml(branchName || 'General Concierge')}</p>
        <p style="margin:0 0 6px;"><strong>Guest Name:</strong> ${escapeHtml(name)}</p>
        <p style="margin:0 0 6px;"><strong>Email:</strong> ${escapeHtml(email)}</p>
        ${phone ? `<p style="margin:0 0 6px;"><strong>Phone:</strong> ${escapeHtml(phone)}</p>` : ''}
        <p style="margin:12px 0 0;"><strong>Message:</strong><br/>${escapeHtml(message).replace(/\n/g, '<br/>')}</p>
      </div>`,
    ctaLabel: null,
    ctaUrl: null,
    footerNote: 'Reply directly to the guest email address above to continue the conversation.',
  });
}
