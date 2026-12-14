import { z } from 'zod';
import { CHARGE_CATEGORIES } from '../models/Billing.js';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');
const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}/, 'Use ISO date YYYY-MM-DD');

export const branchQuerySchema = {
  query: z.object({
    branchId: objectId.optional(),
    search: z.string().trim().max(100).optional(),
    status: z.string().trim().optional(),
    type: z.enum(['Final', 'Proforma']).optional(),
    flaggedUnpaid: z.enum(['true', 'false']).optional(),
    cityLedgerOnly: z.enum(['true', 'false']).optional(),
    businessDate: isoDate.optional(),
    days: z.coerce.number().int().min(7).max(90).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  }),
};

export const idParamSchema = {
  params: z.object({ id: objectId }),
};

export const chargeParamSchema = {
  params: z.object({ id: objectId, chargeId: objectId }),
};

export const postChargeSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    category: z.enum(CHARGE_CATEGORIES),
    description: z.string().trim().min(2, 'Charge description is required').max(200),
    serviceDate: z.string().trim().optional(),
    quantity: z.coerce.number().int().min(1).max(100).optional().default(1),
    unitPriceMinor: z.coerce.number().int().min(-50_000_000).max(50_000_000),
    discountMinor: z.coerce.number().int().min(0).max(50_000_000).optional().default(0),
    taxMinor: z.coerce.number().int().min(-10_000_000).max(10_000_000).optional().default(0),
    applyBranchTaxes: z.boolean().optional().default(false),
    splitId: z.string().trim().max(40).optional().default(''),
    sourceType: z.string().trim().max(60).optional().default(''),
    sourceRef: z.string().trim().max(120).optional().default(''),
    overrideClosedDay: z.boolean().optional().default(false),
    overrideReason: z.string().trim().max(400).optional().default(''),
  }),
};

export const voidChargeSchema = {
  params: z.object({ id: objectId, chargeId: objectId }),
  body: z.object({
    reason: z.string().trim().min(3, 'Void reason must be at least 3 characters').max(400),
    overrideClosedDay: z.boolean().optional().default(false),
    overrideReason: z.string().trim().max(400).optional().default(''),
  }),
};

export const adjustChargeSchema = {
  params: z.object({ id: objectId, chargeId: objectId }),
  body: z.object({
    newTotalMinor: z.coerce.number().int().min(-50_000_000).max(50_000_000),
    reason: z.string().trim().min(3, 'Adjustment reason must be at least 3 characters').max(400),
    overrideClosedDay: z.boolean().optional().default(false),
    overrideReason: z.string().trim().max(400).optional().default(''),
  }),
};

export const configureSplitsSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    splitAccounts: z
      .array(
        z.object({
          splitId: z.string().trim().max(40).optional(),
          payerName: z.string().trim().min(1, 'Payer name is required').max(140),
          payerEmail: z.string().trim().email().optional().or(z.literal('')),
          payerType: z.enum(['Guest', 'Company', 'Other']).optional().default('Guest'),
          companyCode: z.string().trim().max(32).optional().default(''),
          sharePercent: z.coerce.number().min(0).max(100).optional().default(0),
          fixedAmountMinor: z.coerce.number().int().min(0).max(50_000_000).optional().default(0),
        })
      )
      .min(1, 'At least one split payer is required')
      .max(10),
    assignments: z
      .array(
        z.object({
          splitId: z.string().trim().min(1).max(40),
          chargeIds: z.array(objectId).min(1).max(200),
        })
      )
      .optional(),
  }),
};

export const transferChargesSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    targetFolioId: objectId,
    chargeIds: z.array(objectId).min(1, 'Select at least one charge to transfer').max(200),
    reason: z.string().trim().min(3, 'Transfer reason is required').max(400),
    overrideClosedDay: z.boolean().optional().default(false),
    overrideReason: z.string().trim().max(400).optional().default(''),
  }),
};

export const capturePreauthSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    intentId: objectId,
    amountMinor: z.coerce.number().int().min(1).max(50_000_000).optional(),
    notes: z.string().trim().max(300).optional().default(''),
  }),
};

export const folioCardIntentSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    amountMinor: z.coerce.number().int().min(1).max(50_000_000).optional(),
    splitId: z.string().trim().max(40).optional().default(''),
    idempotencyKey: z.string().trim().min(4).max(120).optional(),
  }),
};

export const recordPaymentSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    amountMinor: z.coerce.number().int().min(1, 'Payment amount must exceed zero').max(50_000_000),
    method: z.enum(['Cash', 'BankTransfer', 'CorporateAccount']),
    referenceNumber: z.string().trim().max(80).optional().default(''),
    companyCode: z.string().trim().max(32).optional().default(''),
    markReceivedImmediately: z.boolean().optional().default(false),
    splitId: z.string().trim().max(40).optional().default(''),
    businessDate: z.string().trim().optional(),
    notes: z.string().trim().max(300).optional().default(''),
    overrideClosedDay: z.boolean().optional().default(false),
    overrideReason: z.string().trim().max(400).optional().default(''),
  }),
};

export const markBankTransferSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    referenceNumber: z.string().trim().max(80).optional(),
    notes: z.string().trim().max(300).optional(),
  }),
};

export const createRefundSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    paymentId: objectId,
    amountMinor: z.coerce.number().int().min(1, 'Refund amount must exceed zero').max(50_000_000),
    reason: z.string().trim().min(3, 'Refund reason is required').max(400),
    submitForApproval: z.boolean().optional().default(false),
    overrideClosedDay: z.boolean().optional().default(false),
    overrideReason: z.string().trim().max(400).optional().default(''),
  }),
};

export const decideRefundSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    decision: z.enum(['Approved', 'Rejected']),
    notes: z.string().trim().max(400).optional().default(''),
    reason: z.string().trim().max(400).optional().default(''),
  }),
};

export const emailInvoiceSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    toEmail: z.string().trim().email('Provide a valid email address').optional().or(z.literal('')),
  }),
};

export const issueCreditNoteSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    amountMinor: z.coerce
      .number()
      .int()
      .min(1, 'Credit note amount must exceed zero')
      .max(50_000_000),
    creditNoteType: z
      .enum(['Correction', 'Allowance', 'RefundLinked'])
      .optional()
      .default('Correction'),
    postToFolio: z.boolean().optional().default(true),
    reason: z.string().trim().min(3, 'Credit note reason is required').max(400),
    overrideClosedDay: z.boolean().optional().default(false),
    overrideReason: z.string().trim().max(400).optional().default(''),
  }),
};

const methodCountSchema = z.object({
  countedMinor: z.coerce.number().int().min(-50_000_000).max(100_000_000),
});

export const submitCashUpSchema = {
  body: z.object({
    branchId: objectId.optional(),
    businessDate: isoDate.optional(),
    shiftName: z.enum(['Morning', 'Evening', 'Night', 'FullDay']).optional().default('FullDay'),
    countedCashMinor: z.coerce.number().int().min(-50_000_000).max(100_000_000).optional(),
    byMethod: z
      .object({
        Cash: methodCountSchema.optional(),
        Card: methodCountSchema.optional(),
        BankTransfer: methodCountSchema.optional(),
        CorporateAccount: methodCountSchema.optional(),
      })
      .optional(),
    notes: z.string().trim().max(500).optional().default(''),
  }),
};

export const settleCityLedgerSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    partial: z.boolean().optional().default(false),
    referenceNumber: z.string().trim().max(80).optional().default(''),
  }),
};

export const runNightAuditSchema = {
  body: z.object({
    branchId: objectId.optional(),
    businessDate: isoDate.optional(),
  }),
};

export const reopenNightAuditSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    reason: z.string().trim().min(3, 'Reopen reason is required').max(400),
  }),
};
