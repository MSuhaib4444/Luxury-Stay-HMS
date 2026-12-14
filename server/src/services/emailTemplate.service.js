import { Branch, EmailTemplate } from '../models/index.js';
import { audit } from '../utils/audit.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { sendMail } from './mail.service.js';
import { resolveBranchForRequest } from './roomType.service.js';

const ALLOW_SAFE_RAW_URL_KEYS = new Set([
  'bookingUrl',
  'feedbackUrl',
  'invoiceUrl',
  'actionUrl',
  'portalUrl',
]);

export function escapeHtml(input) {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSafeUrl(url) {
  const s = String(url || '').trim();
  if (/^(https?:\/\/|\/)/i.test(s)) return s;
  return '#';
}

export function renderTemplateString(template = '', variables = {}, { htmlEscape = true } = {}) {
  let out = String(template || '');

  out = out.replace(/\{\{\{\s*([a-zA-Z0-9_]+)\s*\}\}\}/g, (_m, key) => {
    const val = variables?.[key] ?? '';
    if (ALLOW_SAFE_RAW_URL_KEYS.has(key)) {
      return escapeHtml(sanitizeSafeUrl(val));
    }
    return htmlEscape ? escapeHtml(val) : String(val);
  });

  out = out.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key) => {
    const val = variables?.[key] ?? '';
    return htmlEscape ? escapeHtml(val) : String(val);
  });

  return out;
}

export function wrapBrandedEmailLayout({
  title = 'LuxuryStay Hospitality',
  eyebrow = 'Concierge Communication',
  bodyHtml = '',
  branchName = 'LuxuryStay Hospitality',
  branchEmail = 'concierge@luxurystay.example',
}) {
  return `
    <!doctype html>
    <html lang="en">
      <body style="margin:0;padding:0;background-color:#FAF6EF;color:#0E1A2B;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FAF6EF;padding:32px 16px;">
          <tr>
            <td align="center">
              <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#FFFFFF;border:1px solid #E4DCCD;border-radius:10px;overflow:hidden;">
                <tr>
                  <td style="background-color:#16263D;padding:24px 32px;border-bottom:3px solid #B58E4C;">
                    <p style="margin:0;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#D8BC84;font-weight:600;">
                      ${escapeHtml(eyebrow)}
                    </p>
                    <h1 style="margin:6px 0 0;font-family:Georgia,'Times New Roman',serif;font-size:26px;font-weight:500;color:#FAF6EF;line-height:1.25;">
                      ${escapeHtml(title)}
                    </h1>
                  </td>
                </tr>
                <tr>
                  <td style="padding:28px 32px;font-size:15px;line-height:1.65;color:#3B4656;">
                    ${bodyHtml}
                  </td>
                </tr>
                <tr>
                  <td style="background-color:#EFE7DA;padding:18px 32px;border-top:1px solid #E4DCCD;font-size:12px;color:#7B8594;">
                    <strong style="color:#0E1A2B;">${escapeHtml(branchName)}</strong> &middot;
                    <a href="mailto:${escapeHtml(branchEmail)}" style="color:#B58E4C;text-decoration:none;">${escapeHtml(branchEmail)}</a>
                    <br />
                    Warm hospitality across every branch. Standard check-in starts at 2:00 PM.
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `.trim();
}

export const DEFAULT_EMAIL_TEMPLATES = {
  booking_confirmation: {
    key: 'booking_confirmation',
    name: 'Reservation Confirmation',
    category: 'Reservations',
    description: 'Sent to the guest when a reservation is confirmed.',
    subject: 'Reservation Confirmed ({{reference}}) — {{branchName}}',
    htmlBody:
      '<p>Dear {{guestName}},</p><p>We are delighted to confirm your stay at <strong>{{branchName}}</strong> under reference <strong>{{reference}}</strong>.</p><p><strong>Arrival:</strong> {{checkIn}} &middot; <strong>Departure:</strong> {{checkOut}}<br /><strong>Total Stay:</strong> {{totalFormatted}}</p><p><a href="{{{bookingUrl}}}" style="display:inline-block;background:#B58E4C;color:#0E1A2B;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600;">View Your Stay</a></p>',
    variables: [
      'guestName',
      'branchName',
      'reference',
      'checkIn',
      'checkOut',
      'totalFormatted',
      'bookingUrl',
    ],
    sampleData: {
      guestName: 'Amina Siddiqui',
      branchName: 'LuxuryStay Seaview Karachi',
      reference: 'LS-26-000142',
      checkIn: 'Dec 18, 2026',
      checkOut: 'Dec 21, 2026',
      totalFormatted: '$1,850.00',
      bookingUrl: 'https://luxurystay.example/portal/stays',
    },
  },
  booking_modification: {
    key: 'booking_modification',
    name: 'Reservation Modification',
    category: 'Reservations',
    description: 'Sent when dates, suite category, or guests change on a reservation.',
    subject: 'Reservation Updated ({{reference}}) — {{branchName}}',
    htmlBody:
      '<p>Dear {{guestName}},</p><p>Your reservation <strong>{{reference}}</strong> at {{branchName}} has been updated.</p><p><strong>Revised Dates:</strong> {{checkIn}} to {{checkOut}}<br /><strong>Updated Total:</strong> {{totalFormatted}}</p>',
    variables: ['guestName', 'branchName', 'reference', 'checkIn', 'checkOut', 'totalFormatted'],
    sampleData: {
      guestName: 'Amina Siddiqui',
      branchName: 'LuxuryStay Seaview Karachi',
      reference: 'LS-26-000142',
      checkIn: 'Dec 19, 2026',
      checkOut: 'Dec 22, 2026',
      totalFormatted: '$1,920.00',
    },
  },
  booking_cancellation: {
    key: 'booking_cancellation',
    name: 'Reservation Cancellation',
    category: 'Reservations',
    description: 'Sent to confirm cancellation details and any applicable fee.',
    subject: 'Cancellation Notice ({{reference}}) — {{branchName}}',
    htmlBody:
      '<p>Dear {{guestName}},</p><p>Reservation <strong>{{reference}}</strong> at {{branchName}} has been cancelled.</p><p><strong>Cancellation Fee:</strong> {{feeFormatted}}<br /><strong>Refund Eligible:</strong> {{refundFormatted}}</p>',
    variables: ['guestName', 'branchName', 'reference', 'feeFormatted', 'refundFormatted'],
    sampleData: {
      guestName: 'Amina Siddiqui',
      branchName: 'LuxuryStay Seaview Karachi',
      reference: 'LS-26-000142',
      feeFormatted: '$0.00',
      refundFormatted: '$450.00',
    },
  },
  pre_arrival_reminder: {
    key: 'pre_arrival_reminder',
    name: '48-Hour Pre-Arrival Reminder',
    category: 'Reservations',
    description: 'Sent 48 hours before guest arrival with check-in details.',
    subject: 'We Look Forward to Welcoming You — {{branchName}} ({{reference}})',
    htmlBody:
      '<p>Dear {{guestName}},</p><p>Your residence at <strong>{{branchName}}</strong> awaits you on <strong>{{checkIn}}</strong> (check-in from {{checkInTime}}).</p><p>Share any airport transfer or dining wishes anytime with our concierge.</p>',
    variables: ['guestName', 'branchName', 'reference', 'checkIn', 'checkInTime'],
    sampleData: {
      guestName: 'Amina Siddiqui',
      branchName: 'LuxuryStay Seaview Karachi',
      reference: 'LS-26-000142',
      checkIn: 'Dec 18, 2026',
      checkInTime: '14:00',
    },
  },
  checkout_reminder: {
    key: 'checkout_reminder',
    name: 'Departure Day Reminder',
    category: 'FrontDesk',
    description: 'Sent on departure morning with check-out time and folio convenience options.',
    subject: 'Departure Morning Information ({{reference}}) — {{branchName}}',
    htmlBody:
      '<p>Good morning {{guestName}},</p><p>We trust you enjoyed your stay at {{branchName}}. Standard check-out is at <strong>{{checkOutTime}}</strong>.</p><p>Contact Front Desk whenever you wish to review your folio or request a late departure.</p>',
    variables: ['guestName', 'branchName', 'reference', 'checkOutTime'],
    sampleData: {
      guestName: 'Amina Siddiqui',
      branchName: 'LuxuryStay Seaview Karachi',
      reference: 'LS-26-000142',
      checkOutTime: '12:00',
    },
  },
  invoice_finalised: {
    key: 'invoice_finalised',
    name: 'Final Folio Invoice Ready',
    category: 'Finance',
    description: 'Notifies guest when final tax invoice has been issued.',
    subject: 'Your Invoice {{invoiceNumber}} — {{branchName}}',
    htmlBody:
      '<p>Dear {{guestName}},</p><p>Your final invoice <strong>{{invoiceNumber}}</strong> for reservation {{reference}} is ready.</p><p><strong>Total:</strong> {{totalFormatted}}</p><p><a href="{{{invoiceUrl}}}" style="color:#B58E4C;">View Folio Summary</a></p>',
    variables: [
      'guestName',
      'branchName',
      'invoiceNumber',
      'reference',
      'totalFormatted',
      'invoiceUrl',
    ],
    sampleData: {
      guestName: 'Amina Siddiqui',
      branchName: 'LuxuryStay Seaview Karachi',
      invoiceNumber: 'INV-GVA-26-00018',
      reference: 'LS-26-000142',
      totalFormatted: '$1,850.00',
      invoiceUrl: 'https://luxurystay.example/portal/stays',
    },
  },
  service_status_update: {
    key: 'service_status_update',
    name: 'Guest Service Request Update',
    category: 'GuestServices',
    description: 'Updates guests when a concierge, dining, or transfer order changes status.',
    subject: 'Concierge Update ({{requestNumber}}) — {{status}}',
    htmlBody:
      '<p>Dear {{guestName}},</p><p>Your request <strong>{{requestNumber}}</strong> ({{summary}}) is now marked <strong>{{status}}</strong>.</p>',
    variables: ['guestName', 'requestNumber', 'summary', 'status'],
    sampleData: {
      guestName: 'Amina Siddiqui',
      requestNumber: 'SRV-26-00012',
      summary: 'Truffle Egg Brioche x2',
      status: 'Delivered',
    },
  },
  feedback_request: {
    key: 'feedback_request',
    name: 'Post-Stay Feedback Invitation',
    category: 'Feedback',
    description: 'Single-use feedback invitation sent upon checkout.',
    subject: 'Reflections on Your Stay at {{branchName}} ({{reference}})',
    htmlBody:
      '<p>Dear {{guestName}},</p><p>Thank you for choosing <strong>{{branchName}}</strong>. We would be honoured to hear your brief reflections on stay {{reference}}.</p><p><a href="{{{feedbackUrl}}}" style="display:inline-block;background:#B58E4C;color:#0E1A2B;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600;">Share Reflections</a></p>',
    variables: ['guestName', 'branchName', 'reference', 'feedbackUrl'],
    sampleData: {
      guestName: 'Amina Siddiqui',
      branchName: 'LuxuryStay Seaview Karachi',
      reference: 'LS-26-000142',
      feedbackUrl: 'https://luxurystay.example/feedback/sample-token',
    },
  },
  manager_feedback_reply: {
    key: 'manager_feedback_reply',
    name: 'General Manager Review Reply',
    category: 'Feedback',
    description: 'Sent when hospitality management replies to a guest review.',
    subject: 'Our Response to Your Review — {{branchName}}',
    htmlBody:
      '<p>Dear {{guestName}},</p><p>{{replyBody}}</p><p>Warm regards,<br />Hospitality Leadership, {{branchName}}</p>',
    variables: ['guestName', 'branchName', 'replyBody'],
    sampleData: {
      guestName: 'Amina Siddiqui',
      branchName: 'LuxuryStay Seaview Karachi',
      replyBody: 'We are thrilled the lakeside terrace mornings made your stay memorable.',
    },
  },
  low_rating_alert: {
    key: 'low_rating_alert',
    name: 'Critical Low-Rating Escalation',
    category: 'Feedback',
    description: 'Critical internal alert delivered to branch managers on low guest scores.',
    subject: 'Critical Alert: {{taskNumber}} ({{rating}}/5) — {{branchName}}',
    htmlBody:
      '<p>A <strong>{{rating}}/5</strong> review triggered complaint task <strong>{{taskNumber}}</strong> at {{branchName}}.</p><p>Comment: {{comment}}</p>',
    variables: ['taskNumber', 'rating', 'branchName', 'comment'],
    sampleData: {
      taskNumber: 'CMP-26-00004',
      rating: '2',
      branchName: 'LuxuryStay Seaview Karachi',
      comment: 'Noisy terrace door upon check-in.',
    },
  },
  refund_request_alert: {
    key: 'refund_request_alert',
    name: 'High-Value Refund Approval Alert',
    category: 'Finance',
    description: 'Internal notification to Branch Manager and Accountant for refund approvals.',
    subject: 'Refund Approval Required: {{refundNumber}} — {{amountFormatted}}',
    htmlBody:
      '<p>Refund request <strong>{{refundNumber}}</strong> for folio <strong>{{folioNumber}}</strong> ({{amountFormatted}}) requires review at {{branchName}}.</p><p>Reason: {{reason}}</p>',
    variables: ['refundNumber', 'folioNumber', 'amountFormatted', 'branchName', 'reason'],
    sampleData: {
      refundNumber: 'REF-26-00009',
      folioNumber: 'FOL-26-000045',
      amountFormatted: '$250.00',
      branchName: 'LuxuryStay Seaview Karachi',
      reason: 'Service recovery gesture',
    },
  },
  announcement_notice: {
    key: 'announcement_notice',
    name: 'Operational & Guest Announcement',
    category: 'System',
    description: 'Broadcast bulletin sent across selected roles or branch audiences.',
    subject: '{{title}} — {{branchName}}',
    htmlBody: '<p><strong>{{title}}</strong></p><p>{{message}}</p>',
    variables: ['title', 'message', 'branchName'],
    sampleData: {
      title: 'Winter Gala Terrace Setup',
      message: 'Evening terrace service begins at 18:30 with private elevator access.',
      branchName: 'LuxuryStay Seaview Karachi',
    },
  },
};

export async function resolveEmailTemplate(key, branchId = null) {
  const baseline = DEFAULT_EMAIL_TEMPLATES[key];
  const [branchOverride, globalOverride] = await Promise.all([
    branchId ? EmailTemplate.findOne({ key, branch: branchId, isActive: true }).lean() : null,
    EmailTemplate.findOne({ key, branch: null, isActive: true }).lean(),
  ]);

  const override = branchOverride || globalOverride;
  if (!baseline && !override) {
    throw new NotFoundError(`Email template "${key}" not found`);
  }

  return {
    ...(baseline || {}),
    ...(override || {}),
    key,
    sourceScope: branchOverride ? 'branch' : globalOverride ? 'global' : 'default',
    sampleData: { ...(baseline?.sampleData || {}), ...(override?.sampleData || {}) },
    variables: override?.variables?.length ? override.variables : baseline?.variables || [],
  };
}

export async function listEmailTemplates(req, query = {}) {
  let branchId = null;
  if (req.user.roleName === 'Super Admin') {
    branchId = query.branchId || req.branchId || req.headers['x-branch-id'] || null;
  } else {
    branchId = resolveBranchForRequest(req, query.branchId);
  }

  const dbDocs = await EmailTemplate.find({
    $or: [{ branch: null }, ...(branchId ? [{ branch: branchId }] : [])],
  }).lean();

  const branchMap = new Map();
  const globalMap = new Map();
  for (const d of dbDocs) {
    if (d.branch) branchMap.set(d.key, d);
    else globalMap.set(d.key, d);
  }

  const keys = new Set([
    ...Object.keys(DEFAULT_EMAIL_TEMPLATES),
    ...branchMap.keys(),
    ...globalMap.keys(),
  ]);
  const items = Array.from(keys).map((key) => {
    const base = DEFAULT_EMAIL_TEMPLATES[key] || {};
    const bDoc = branchMap.get(key);
    const gDoc = globalMap.get(key);
    const eff = bDoc || gDoc || {};
    return {
      key,
      name: eff.name || base.name || key,
      category: eff.category || base.category || 'System',
      description: eff.description || base.description || '',
      subject: eff.subject || base.subject || '',
      htmlBody: eff.htmlBody || base.htmlBody || '',
      textBody: eff.textBody || base.textBody || '',
      variables: eff.variables?.length ? eff.variables : base.variables || [],
      sampleData: { ...(base.sampleData || {}), ...(eff.sampleData || {}) },
      sourceScope: bDoc ? 'branch' : gDoc ? 'global' : 'default',
      isActive: eff.isActive !== false,
      updatedAt: eff.updatedAt || null,
    };
  });

  return { items, branchId: branchId ? String(branchId) : null };
}

export async function upsertEmailTemplate(req, key, body = {}) {
  if (!key) throw new BadRequestError('Template key is required');
  let targetBranch = null;
  const requestedScope = body.scope === 'branch' ? 'branch' : 'global';

  if (requestedScope === 'global') {
    if (req.user.roleName !== 'Super Admin') {
      throw new ForbiddenError('Only Super Admin can update global email templates');
    }
  } else {
    targetBranch = resolveBranchForRequest(req, body.branchId);
    if (!targetBranch)
      throw new BadRequestError('Branch is required for branch-scoped template overrides');
  }

  const base = DEFAULT_EMAIL_TEMPLATES[key] || {};
  const doc = await EmailTemplate.findOneAndUpdate(
    { key, branch: targetBranch },
    {
      $set: {
        name: body.name || base.name || key,
        category: body.category || base.category || 'System',
        description: body.description ?? base.description ?? '',
        subject: body.subject,
        htmlBody: body.htmlBody,
        textBody: body.textBody || '',
        variables: body.variables?.length ? body.variables : base.variables || [],
        sampleData: body.sampleData || base.sampleData || {},
        updatedBy: req.user.id,
        isActive: body.isActive !== false,
      },
    },
    { upsert: true, new: true }
  ).lean();

  await audit(
    req,
    'EMAIL_TEMPLATE_UPDATED',
    'EmailTemplate',
    null,
    { key, scope: requestedScope, branchId: targetBranch ? String(targetBranch) : null },
    String(doc._id)
  );

  return resolveEmailTemplate(key, targetBranch);
}

export async function resetEmailTemplateOverride(req, key, branchId = null) {
  let targetBranch = null;
  if (branchId) {
    targetBranch = resolveBranchForRequest(req, branchId);
  } else if (req.user.roleName !== 'Super Admin') {
    throw new ForbiddenError('Only Super Admin can reset global template overrides');
  }

  await EmailTemplate.findOneAndDelete({ key, branch: targetBranch });
  await audit(
    req,
    'EMAIL_TEMPLATE_RESET',
    'EmailTemplate',
    null,
    { key, branchId: targetBranch ? String(targetBranch) : null },
    key
  );
  return resolveEmailTemplate(key, targetBranch);
}

export async function renderTemplatePayload({
  key,
  branchId = null,
  variables = {},
  subjectOverride = null,
  htmlBodyOverride = null,
}) {
  const tpl = await resolveEmailTemplate(key, branchId);
  const mergedVars = { ...(tpl.sampleData || {}), ...(variables || {}) };

  let branchName = mergedVars.branchName || 'LuxuryStay Hospitality';
  let branchEmail = 'concierge@luxurystay.example';
  if (branchId) {
    const branch = await Branch.findById(branchId).select('name email').lean();
    if (branch) {
      branchName = mergedVars.branchName || branch.name;
      branchEmail = branch.email || branchEmail;
    }
  }
  mergedVars.branchName = branchName;

  const subject = renderTemplateString(subjectOverride || tpl.subject, mergedVars, {
    htmlEscape: false,
  });
  const innerHtml = renderTemplateString(htmlBodyOverride || tpl.htmlBody, mergedVars, {
    htmlEscape: true,
  });
  const html = wrapBrandedEmailLayout({
    title: tpl.name || key,
    eyebrow: tpl.category || 'LuxuryStay Communication',
    bodyHtml: innerHtml,
    branchName,
    branchEmail,
  });
  const text = innerHtml
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    key,
    subject,
    html,
    text,
    usedVariables: mergedVars,
    sourceScope: tpl.sourceScope,
  };
}

export async function previewEmailTemplate(req, key, body = {}) {
  const branchId = body.branchId || req.branchId || req.headers['x-branch-id'] || null;
  if (branchId && req.user.roleName !== 'Super Admin') {
    resolveBranchForRequest(req, branchId);
  }
  return renderTemplatePayload({
    key,
    branchId,
    variables: body.sampleData || {},
    subjectOverride: body.subject,
    htmlBodyOverride: body.htmlBody,
  });
}

export async function sendTestEmailTemplate(req, key, body = {}) {
  const toEmail = body.toEmail || req.user.email;
  if (!toEmail) throw new BadRequestError('Recipient email address is required');
  const branchId = body.branchId || req.branchId || req.headers['x-branch-id'] || null;
  if (branchId && req.user.roleName !== 'Super Admin') {
    resolveBranchForRequest(req, branchId);
  }

  const rendered = await renderTemplatePayload({
    key,
    branchId,
    variables: body.sampleData || {},
    subjectOverride: body.subject,
    htmlBodyOverride: body.htmlBody,
  });

  const info = await sendMail({
    to: toEmail,
    subject: `[Test Preview] ${rendered.subject}`,
    html: rendered.html,
    text: rendered.text,
  });

  await audit(req, 'EMAIL_TEMPLATE_TEST_SENT', 'EmailTemplate', null, { key, toEmail }, key);

  return {
    sentTo: toEmail,
    subject: `[Test Preview] ${rendered.subject}`,
    messageId: info?.messageId || 'sent',
    html: rendered.html,
  };
}
