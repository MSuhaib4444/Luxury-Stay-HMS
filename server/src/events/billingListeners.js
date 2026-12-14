import { DOMAIN_EVENTS, onDomainEvent } from './domainEvents.js';
import { emailInvoice, finaliseInvoiceForFolio } from '../services/invoice.service.js';
import { getEffectiveSettings } from '../services/settings.service.js';
import { logger } from '../utils/logger.js';

let registered = false;

export function registerBillingEventListeners() {
  if (registered) return;
  registered = true;

  onDomainEvent(DOMAIN_EVENTS.BOOKING_CHECKED_OUT, async (payload) => {
    if (!payload?.folioId || !payload?.branchId) return;

    const settingsRes = await getEffectiveSettings(payload.branchId);
    const autoFinalise = settingsRes.resolved?.['finance.autoFinalizeInvoiceOnCheckout'] ?? true;
    if (!autoFinalise) return;

    const { invoice } = await finaliseInvoiceForFolio(null, payload.folioId);
    if (invoice?.guestSnapshot?.email) {
      await emailInvoice(null, invoice._id, { toEmail: invoice.guestSnapshot.email });
    } else {
      logger.info('Invoice finalised at checkout; skipped email (no guest email)', {
        invoiceNumber: invoice?.invoiceNumber,
      });
    }
  });
}
