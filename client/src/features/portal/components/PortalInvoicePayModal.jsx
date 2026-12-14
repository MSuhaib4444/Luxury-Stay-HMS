import { DummyCardPayment, Modal } from '../../../shared/components/index.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { useAuthStore } from '../../../app/providers/authStore.js';
import { portalApi } from '../api/portalApi.js';

export function PortalInvoicePayModal({ open, folio, guestName, guestEmail, onClose, onPaid }) {
  const user = useAuthStore((s) => s.user);
  if (!folio) return null;

  const effectiveName = guestName || (user ? `${user.firstName} ${user.lastName}`.trim() : '');
  const effectiveEmail = guestEmail || user?.email || '';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Settle Folio ${folio.folioNumber}`}
      subtitle={`Stay ${folio.booking?.reference || ''} · Balance due ${formatMoney(
        folio.balanceMinor,
        folio.currency || 'USD'
      )}`}
      size="lg"
    >
      <div className="space-y-4" data-testid="portal-pay-modal">
        <DummyCardPayment
          amountMinor={folio.balanceMinor}
          currency={folio.currency || 'USD'}
          bookingId={folio.booking?._id || folio.booking}
          mode="full"
          defaultName={effectiveName}
          defaultEmail={effectiveEmail}
          submitLabel={`Pay ${formatMoney(folio.balanceMinor, folio.currency || 'USD')}`}
          onCreateIntent={async ({ idempotencyKey }) => {
            return portalApi.createFolioPaymentIntent(folio._id, { idempotencyKey });
          }}
          onConfirmIntent={async (intentId, cardPayload) => {
            return portalApi.confirmPaymentIntent(intentId, cardPayload);
          }}
          onSuccess={(result) => {
            onPaid?.(result);
            onClose?.();
          }}
        />
      </div>
    </Modal>
  );
}
