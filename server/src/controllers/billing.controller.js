import { asyncHandler } from '../utils/errors.js';
import * as billingService from '../services/billing.service.js';
import * as invoiceService from '../services/invoice.service.js';
import * as nightAuditService from '../services/nightAudit.service.js';

export const getDashboard = asyncHandler(async (req, res) => {
  const data = await billingService.getFinanceDashboard(req, req.query);
  res.json({ success: true, data });
});

export const listFolios = asyncHandler(async (req, res) => {
  const data = await billingService.listFolios(req, req.query);
  res.json({ success: true, data });
});

export const getFolio = asyncHandler(async (req, res) => {
  const data = await billingService.getFolioDetail(req, req.params.id);
  res.json({ success: true, data });
});

export const postCharge = asyncHandler(async (req, res) => {
  const data = await billingService.postFolioCharge(req, req.params.id, req.body);
  res.status(201).json({ success: true, data, message: 'Charge posted to folio' });
});

export const voidCharge = asyncHandler(async (req, res) => {
  const data = await billingService.voidFolioCharge(
    req,
    req.params.id,
    req.params.chargeId,
    req.body
  );
  res.json({ success: true, data, message: 'Charge voided' });
});

export const adjustCharge = asyncHandler(async (req, res) => {
  const data = await billingService.adjustFolioCharge(
    req,
    req.params.id,
    req.params.chargeId,
    req.body
  );
  res.json({ success: true, data, message: 'Charge adjusted' });
});

export const configureSplits = asyncHandler(async (req, res) => {
  const data = await billingService.configureFolioSplits(req, req.params.id, req.body);
  res.json({ success: true, data, message: 'Split billing configuration saved' });
});

export const transferCharges = asyncHandler(async (req, res) => {
  const data = await billingService.transferFolioCharges(req, req.params.id, req.body);
  res.json({ success: true, data, message: 'Charges transferred' });
});

export const capturePreauth = asyncHandler(async (req, res) => {
  const data = await billingService.captureFolioPreauth(req, req.params.id, req.body);
  res.status(201).json({ success: true, data, message: 'Pre-authorisation captured to folio' });
});

export const createCardIntent = asyncHandler(async (req, res) => {
  const data = await billingService.createFolioCardIntent(req, req.params.id, req.body);
  res.status(data.idempotentReplay ? 200 : 201).json({ success: true, data });
});

export const recordPayment = asyncHandler(async (req, res) => {
  const data = await billingService.recordStaffFolioPayment(req, req.params.id, req.body);
  res.status(201).json({ success: true, data, message: 'Payment recorded' });
});

export const markBankTransfer = asyncHandler(async (req, res) => {
  const data = await billingService.markBankTransferReceived(req, req.params.id, req.body);
  res.json({ success: true, data, message: 'Bank transfer marked received' });
});

export const createRefund = asyncHandler(async (req, res) => {
  const data = await billingService.requestOrIssueRefund(req, req.params.id, req.body);
  res.status(201).json({
    success: true,
    data,
    message: data.queuedForApproval
      ? 'Refund request submitted for approval'
      : 'Refund processed to folio',
  });
});

export const listRefunds = asyncHandler(async (req, res) => {
  const data = await billingService.listRefunds(req, req.query);
  res.json({ success: true, data });
});

export const decideRefund = asyncHandler(async (req, res) => {
  const data = await billingService.decideRefund(req, req.params.id, req.body);
  res.json({ success: true, data, message: `Refund ${req.body.decision.toLowerCase()}` });
});

export const listInvoices = asyncHandler(async (req, res) => {
  const data = await invoiceService.listInvoices(req, req.query);
  res.json({ success: true, data });
});

export const getInvoice = asyncHandler(async (req, res) => {
  const data = await invoiceService.getInvoiceWithDetails(req, req.params.id);
  res.json({ success: true, data });
});

export const finaliseInvoice = asyncHandler(async (req, res) => {
  const data = await invoiceService.finaliseInvoiceForFolio(req, req.params.id);
  res.status(data.idempotentReplay ? 200 : 201).json({
    success: true,
    data,
    message: data.idempotentReplay ? 'Finalised invoice retrieved' : 'Invoice finalised',
  });
});

export const generateProforma = asyncHandler(async (req, res) => {
  const data = await invoiceService.generateProformaInvoice(req, req.params.id);
  res.status(201).json({ success: true, data, message: 'Proforma invoice generated' });
});

export const getInvoiceHtml = asyncHandler(async (req, res) => {
  const details = await invoiceService.getInvoiceWithDetails(req, req.params.id);
  const html = invoiceService.buildInvoiceHtmlPreview(details);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
});

export const getInvoicePdf = asyncHandler(async (req, res) => {
  const details = await invoiceService.getInvoiceWithDetails(req, req.params.id);
  const buffer = await invoiceService.buildInvoicePdfBuffer(details);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${details.invoice.invoiceNumber}.pdf"`);
  res.send(buffer);
});

export const emailInvoice = asyncHandler(async (req, res) => {
  const data = await invoiceService.emailInvoice(req, req.params.id, req.body);
  res.json({ success: true, data, message: `Invoice sent to ${data.sentTo}` });
});

export const issueCreditNote = asyncHandler(async (req, res) => {
  const data = await invoiceService.issueCreditNote(req, req.params.id, req.body);
  res.status(201).json({ success: true, data, message: 'Credit note issued' });
});

export const getCashUpPreview = asyncHandler(async (req, res) => {
  const data = await billingService.getCashUpPreview(req, req.query);
  res.json({ success: true, data });
});

export const submitCashUp = asyncHandler(async (req, res) => {
  const data = await billingService.submitCashUp(req, req.body);
  res.status(201).json({ success: true, data, message: 'Cashier cash-up recorded' });
});

export const listCashUps = asyncHandler(async (req, res) => {
  const data = await billingService.listCashUps(req, req.query);
  res.json({ success: true, data });
});

export const getCityLedger = asyncHandler(async (req, res) => {
  const data = await billingService.getCityLedger(req, req.query);
  res.json({ success: true, data });
});

export const settleCityLedger = asyncHandler(async (req, res) => {
  const data = await billingService.settleCityLedgerFolio(req, req.params.id, req.body);
  res.json({ success: true, data, message: 'City ledger account updated' });
});

export const listNightAudits = asyncHandler(async (req, res) => {
  const data = await nightAuditService.listNightAudits(req, req.query);
  res.json({ success: true, data });
});

export const runNightAudit = asyncHandler(async (req, res) => {
  const data = await nightAuditService.runNightAudit(req, { ...req.body, isManual: true });
  console.log('[billing] night audit run:', {
    businessDate: req.body?.businessDate,
    alreadyClosed: Boolean(data.idempotentReplay),
  });
  res.status(data.idempotentReplay ? 200 : 201).json({
    success: true,
    data,
    message: data.idempotentReplay
      ? 'Night audit already closed for this business date'
      : 'Night audit completed and business day closed',
  });
});

export const reopenNightAudit = asyncHandler(async (req, res) => {
  const data = await nightAuditService.reopenNightAuditDay(req, req.params.id, req.body);
  res.json({ success: true, data, message: 'Business day reopened' });
});
