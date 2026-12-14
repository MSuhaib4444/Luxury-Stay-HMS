import { Router } from 'express';
import * as billingController from '../controllers/billing.controller.js';
import { registerRouteDocs } from '../docs/swagger.js';
import { authenticate, authorize, branchScope } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  adjustChargeSchema,
  branchQuerySchema,
  capturePreauthSchema,
  configureSplitsSchema,
  createRefundSchema,
  decideRefundSchema,
  emailInvoiceSchema,
  folioCardIntentSchema,
  idParamSchema,
  issueCreditNoteSchema,
  markBankTransferSchema,
  postChargeSchema,
  recordPaymentSchema,
  reopenNightAuditSchema,
  runNightAuditSchema,
  settleCityLedgerSchema,
  submitCashUpSchema,
  transferChargesSchema,
  voidChargeSchema,
} from '../validators/billing.validator.js';

const router = Router();

router.use(authenticate, branchScope());

router.get(
  '/dashboard',
  authorize('billing.read'),
  validate(branchQuerySchema),
  billingController.getDashboard
);

router.get(
  '/folios',
  authorize('billing.read'),
  validate(branchQuerySchema),
  billingController.listFolios
);
router.get(
  '/folios/:id',
  authorize('billing.read'),
  validate(idParamSchema),
  billingController.getFolio
);
router.post(
  '/folios/:id/charges',
  authorize('billing.write'),
  validate(postChargeSchema),
  billingController.postCharge
);
router.post(
  '/folios/:id/charges/:chargeId/void',
  authorize('billing.write'),
  validate(voidChargeSchema),
  billingController.voidCharge
);
router.patch(
  '/folios/:id/charges/:chargeId',
  authorize('billing.write'),
  validate(adjustChargeSchema),
  billingController.adjustCharge
);
router.post(
  '/folios/:id/splits',
  authorize('billing.write'),
  validate(configureSplitsSchema),
  billingController.configureSplits
);
router.post(
  '/folios/:id/transfer',
  authorize('billing.write'),
  validate(transferChargesSchema),
  billingController.transferCharges
);
router.post(
  '/folios/:id/preauth/capture',
  authorize('billing.write'),
  validate(capturePreauthSchema),
  billingController.capturePreauth
);
router.post(
  '/folios/:id/payment-intent',
  authorize('billing.write'),
  validate(folioCardIntentSchema),
  billingController.createCardIntent
);
router.post(
  '/folios/:id/payments',
  authorize('billing.write'),
  validate(recordPaymentSchema),
  billingController.recordPayment
);
router.post(
  '/folios/:id/refunds',
  authorize('billing.write'),
  validate(createRefundSchema),
  billingController.createRefund
);
router.post(
  '/folios/:id/invoice',
  authorize('billing.write'),
  validate(idParamSchema),
  billingController.finaliseInvoice
);

router.post(
  '/payments/:id/mark-received',
  authorize('billing.refund'),
  validate(markBankTransferSchema),
  billingController.markBankTransfer
);

router.get(
  '/refunds',
  authorize('billing.read'),
  validate(branchQuerySchema),
  billingController.listRefunds
);
router.post(
  '/refunds/:id/decide',
  authorize('billing.refund'),
  validate(decideRefundSchema),
  billingController.decideRefund
);

router.get(
  '/invoices',
  authorize('billing.read'),
  validate(branchQuerySchema),
  billingController.listInvoices
);
router.get(
  '/invoices/:id',
  authorize('billing.read'),
  validate(idParamSchema),
  billingController.getInvoice
);
router.get(
  '/invoices/:id/html',
  authorize('billing.read'),
  validate(idParamSchema),
  billingController.getInvoiceHtml
);
router.get(
  '/invoices/:id/pdf',
  authorize('billing.read'),
  validate(idParamSchema),
  billingController.getInvoicePdf
);
router.post(
  '/invoices/:id/email',
  authorize('billing.write'),
  validate(emailInvoiceSchema),
  billingController.emailInvoice
);
router.post(
  '/invoices/:id/credit-notes',
  authorize('billing.refund'),
  validate(issueCreditNoteSchema),
  billingController.issueCreditNote
);
router.post(
  '/bookings/:id/proforma',
  authorize('billing.read'),
  validate(idParamSchema),
  billingController.generateProforma
);

router.get(
  '/cash-ups/preview',
  authorize('billing.read'),
  validate(branchQuerySchema),
  billingController.getCashUpPreview
);
router.get(
  '/cash-ups',
  authorize('billing.read'),
  validate(branchQuerySchema),
  billingController.listCashUps
);
router.post(
  '/cash-ups',
  authorize('billing.write'),
  validate(submitCashUpSchema),
  billingController.submitCashUp
);

router.get(
  '/city-ledger',
  authorize('billing.read'),
  validate(branchQuerySchema),
  billingController.getCityLedger
);
router.post(
  '/city-ledger/:id/settle',
  authorize('billing.refund'),
  validate(settleCityLedgerSchema),
  billingController.settleCityLedger
);

router.get(
  '/night-audits',
  authorize('billing.read'),
  validate(branchQuerySchema),
  billingController.listNightAudits
);
router.post(
  '/night-audits/run',
  authorize('billing.write'),
  validate(runNightAuditSchema),
  billingController.runNightAudit
);
router.post(
  '/night-audits/:id/reopen',
  authorize('billing.override'),
  validate(reopenNightAuditSchema),
  billingController.reopenNightAudit
);

registerRouteDocs('/billing/dashboard', {
  get: {
    tags: ['Billing'],
    summary: 'Accountant dashboard KPIs, revenue trend, payment mix, and receivables aging',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Finance dashboard analytics' } },
  },
});
registerRouteDocs('/billing/folios', {
  get: {
    tags: ['Billing'],
    summary: 'List folios with branch scoping and filters',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Paginated folios list' } },
  },
});
registerRouteDocs('/billing/folios/{id}', {
  get: {
    tags: ['Billing'],
    summary: 'Get complete folio details with charges, payments, splits, refunds, and invoices',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Folio detail object' } },
  },
});
registerRouteDocs('/billing/folios/{id}/charges', {
  post: {
    tags: ['Billing'],
    summary: 'Post a charge to a folio',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Charge posted' } },
  },
});
registerRouteDocs('/billing/folios/{id}/charges/{chargeId}', {
  patch: {
    tags: ['Billing'],
    summary: 'Edit a charge on an open folio',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Charge updated' } },
  },
});
registerRouteDocs('/billing/folios/{id}/charges/{chargeId}/void', {
  post: {
    tags: ['Billing'],
    summary: 'Void a folio charge (audited)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Charge voided' } },
  },
});
registerRouteDocs('/billing/folios/{id}/payments', {
  post: {
    tags: ['Billing'],
    summary: 'Record a cash, corporate, or bank transfer payment on a folio',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Payment recorded' } },
  },
});
registerRouteDocs('/billing/folios/{id}/payment-intent', {
  post: {
    tags: ['Billing'],
    summary: 'Create a simulated card payment intent for a folio balance',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Payment intent created' } },
  },
});
registerRouteDocs('/billing/folios/{id}/preauth/capture', {
  post: {
    tags: ['Billing'],
    summary: 'Capture a pre-authorized card hold on a folio',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Pre-auth captured' } },
  },
});
registerRouteDocs('/billing/folios/{id}/splits', {
  post: {
    tags: ['Billing'],
    summary: 'Configure folio split billing',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Folio split updated' } },
  },
});
registerRouteDocs('/billing/folios/{id}/transfer', {
  post: {
    tags: ['Billing'],
    summary: 'Transfer charges between folios',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Charges transferred' } },
  },
});
registerRouteDocs('/billing/folios/{id}/refunds', {
  post: {
    tags: ['Billing'],
    summary: 'Request or issue a folio refund',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Refund created' } },
  },
});
registerRouteDocs('/billing/folios/{id}/invoice', {
  post: {
    tags: ['Billing'],
    summary: 'Finalise an immutable sequential invoice for a folio',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Finalised immutable invoice' } },
  },
});
registerRouteDocs('/billing/payments/{id}/mark-received', {
  post: {
    tags: ['Billing'],
    summary: 'Mark a pending bank transfer payment as received',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Payment marked received' } },
  },
});
registerRouteDocs('/billing/refunds', {
  get: {
    tags: ['Billing'],
    summary: 'List refund requests',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Refunds list' } },
  },
});
registerRouteDocs('/billing/refunds/{id}/decide', {
  post: {
    tags: ['Billing'],
    summary: 'Approve or reject a pending refund request (manager)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Refund decision recorded' } },
  },
});
registerRouteDocs('/billing/invoices', {
  get: {
    tags: ['Billing'],
    summary: 'List finalised invoices',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Invoices list' } },
  },
});
registerRouteDocs('/billing/invoices/{id}', {
  get: {
    tags: ['Billing'],
    summary: 'Get invoice details by ID',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Invoice details' } },
  },
});
registerRouteDocs('/billing/invoices/{id}/html', {
  get: {
    tags: ['Billing'],
    summary: 'Render invoice as printable HTML',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'HTML invoice' } },
  },
});
registerRouteDocs('/billing/invoices/{id}/pdf', {
  get: {
    tags: ['Billing'],
    summary: 'Download branded luxury A4 tax invoice PDF (PDFKit)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'application/pdf binary invoice' } },
  },
});
registerRouteDocs('/billing/invoices/{id}/email', {
  post: {
    tags: ['Billing'],
    summary: 'Email finalised invoice PDF to guest',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Invoice emailed' } },
  },
});
registerRouteDocs('/billing/invoices/{id}/credit-notes', {
  post: {
    tags: ['Billing'],
    summary: 'Issue a credit note against a finalised invoice',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Credit note issued' } },
  },
});
registerRouteDocs('/billing/bookings/{id}/proforma', {
  post: {
    tags: ['Billing'],
    summary: 'Generate a proforma invoice for a booking',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Proforma invoice generated' } },
  },
});
registerRouteDocs('/billing/night-audits', {
  get: {
    tags: ['Billing'],
    summary: 'List night audit runs',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Night audit history' } },
  },
});
registerRouteDocs('/billing/night-audits/run', {
  post: {
    tags: ['Billing'],
    summary:
      'Execute idempotent night audit: nightly room charges, no-shows, unpaid flags, day close',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Night audit summary and step results' } },
  },
});
registerRouteDocs('/billing/night-audits/{id}/reopen', {
  post: {
    tags: ['Billing'],
    summary: 'Reopen a closed night audit business day (manager override)',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Night audit reopened' } },
  },
});
registerRouteDocs('/billing/cash-ups', {
  get: {
    tags: ['Billing'],
    summary: 'List shift cash-up reconciliations',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Cash-up records' } },
  },
  post: {
    tags: ['Billing'],
    summary: 'Submit shift cash-up reconciliation',
    security: [{ bearerAuth: [] }],
    responses: { 201: { description: 'Cash-up submitted' } },
  },
});
registerRouteDocs('/billing/cash-ups/preview', {
  get: {
    tags: ['Billing'],
    summary: 'Preview expected cash-up totals for current shift',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'Cash-up preview' } },
  },
});
registerRouteDocs('/billing/city-ledger', {
  get: {
    tags: ['Billing'],
    summary: 'List corporate city ledger accounts and balances',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'City ledger list' } },
  },
});
registerRouteDocs('/billing/city-ledger/{id}/settle', {
  post: {
    tags: ['Billing'],
    summary: 'Settle a corporate city ledger receivable',
    security: [{ bearerAuth: [] }],
    responses: { 200: { description: 'City ledger settled' } },
  },
});

export default router;
