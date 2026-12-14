import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BedDouble,
  CheckCircle2,
  Crown,
  FileDown,
  KeyRound,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  Badge,
  Button,
  Checkbox,
  DummyCardPayment,
  ErrorState,
  FileDropzone,
  Input,
  Modal,
  Select,
  Skeleton,
  StatusPill,
  Stepper,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { frontDeskApi } from '../api/frontDeskApi.js';

const STEPS = [
  { label: 'Guest & ID' },
  { label: 'Stay & Room' },
  { label: 'Deposit / Pre-Auth' },
  { label: 'Reg Card & Keys' },
];

const ID_TYPE_OPTIONS = [
  { value: 'Passport', label: 'Passport' },
  { value: 'NationalID', label: 'National ID' },
  { value: 'DriversLicense', label: "Driver's License" },
  { value: 'Other', label: 'Other Government ID' },
];

function openBlobPdf(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function CheckInWizardModal({ open, bookingId, onClose, onCheckedIn }) {
  const { can } = usePermission();
  const [step, setStep] = useState(0);
  const [stepError, setStepError] = useState('');

  const [idType, setIdType] = useState('Passport');
  const [idNumber, setIdNumber] = useState('');
  const [idCountry, setIdCountry] = useState('');
  const [idExpiry, setIdExpiry] = useState('');
  const [docUpload, setDocUpload] = useState(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [additionalGuests, setAdditionalGuests] = useState([]);

  const [selectedRoomsByLine, setSelectedRoomsByLine] = useState({});
  const [waiveEarlyFee, setWaiveEarlyFee] = useState(false);
  const [earlyWaiveReason, setEarlyWaiveReason] = useState('');

  const [depositMode, setDepositMode] = useState('card_preauth'); // card_preauth | cash | existing
  const [cashDepositDollars, setCashDepositDollars] = useState('');
  const [preauthResult, setPreauthResult] = useState(null);

  const [keysCount, setKeysCount] = useState(2);
  const [keyNumbersText, setKeyNumbersText] = useState('');
  const [arrivalNotes, setArrivalNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pdfDownloading, setPdfDownloading] = useState(false);

  const {
    data: preview,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['front-desk-checkin-preview', bookingId],
    queryFn: () => frontDeskApi.getCheckInPreview(bookingId),
    enabled: Boolean(open && bookingId),
  });

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setStepError('');
    setDocUpload(null);
    setAdditionalGuests([]);
    setWaiveEarlyFee(false);
    setEarlyWaiveReason('');
    setPreauthResult(null);
    setKeysCount(2);
    setKeyNumbersText('');
    setArrivalNotes('');
  }, [open, bookingId]);

  useEffect(() => {
    if (!preview?.booking) return;
    const g = preview.booking.guest || {};
    const pre = preview.booking.preCheckIn || {};
    const preDoc = pre.idDocument || {};
    setIdType(preDoc.type || g.idDocument?.type || 'Passport');
    setIdCountry(preDoc.country || g.idDocument?.country || '');
    const exp = preDoc.expiryDate || g.idDocument?.expiryDate;
    setIdExpiry(exp ? String(exp).slice(0, 10) : '');
    setIdNumber(preDoc.maskedNumber || g.idDocument?.maskedNumber || '');
    if (pre.status === 'Ready' && pre.preferences?.notes) {
      setArrivalNotes(pre.preferences.notes);
    }

    const initMap = {};
    for (const lineAvail of preview.linesAvailability || []) {
      const preAssigned = (lineAvail.assignedRooms || [])
        .filter((ar) => {
          const match = lineAvail.candidates.find((c) => String(c._id) === String(ar._id || ar));
          return match?.selectable;
        })
        .map((ar) => String(ar._id || ar));

      if (preAssigned.length === lineAvail.quantity) {
        initMap[lineAvail.lineId] = preAssigned;
      } else {
        const autoReady = lineAvail.candidates
          .filter((c) => c.selectable)
          .slice(0, lineAvail.quantity)
          .map((c) => String(c._id));
        initMap[lineAvail.lineId] = preAssigned.length ? preAssigned : autoReady;
      }
    }
    setSelectedRoomsByLine(initMap);

    const depMinor = preview.recommendedPreauthMinor || 15000;
    setCashDepositDollars((depMinor / 100).toFixed(2));
    if (preview.booking.paymentIntentId || preview.booking.paidAmountMinor > 0) {
      setDepositMode('existing');
    } else {
      setDepositMode('card_preauth');
    }
  }, [preview]);

  const booking = preview?.booking;
  const currency = booking?.priceSnapshot?.currency || 'USD';
  const guestName = booking
    ? `${booking.contact?.firstName || booking.guest?.firstName || ''} ${
        booking.contact?.lastName || booking.guest?.lastName || ''
      }`.trim()
    : '';
  const guestEmail = booking?.contact?.email || booking?.guest?.email || '';

  const handleFileUpload = async (files) => {
    if (!files?.length) return;
    setUploadingDoc(true);
    try {
      const uploaded = await frontDeskApi.uploadIdDocument(files[0]);
      setDocUpload(uploaded);
      toast.success(`Uploaded ${uploaded.documentOriginalName}`);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to upload ID document');
    } finally {
      setUploadingDoc(false);
    }
  };

  const toggleLineRoom = (lineId, roomId, maxQty) => {
    setSelectedRoomsByLine((prev) => {
      const current = prev[lineId] || [];
      if (current.includes(roomId)) {
        return { ...prev, [lineId]: current.filter((x) => x !== roomId) };
      }
      if (maxQty === 1) {
        return { ...prev, [lineId]: [roomId] };
      }
      if (current.length >= maxQty) {
        return { ...prev, [lineId]: [...current.slice(1), roomId] };
      }
      return { ...prev, [lineId]: [...current, roomId] };
    });
  };

  const validateCurrentStep = () => {
    setStepError('');
    if (!preview?.canCheckIn) {
      setStepError(preview?.validationErrors?.[0] || 'This reservation cannot be checked in.');
      return false;
    }
    if (step === 0) {
      if (!idNumber.trim() || idNumber.trim().length < 3) {
        setStepError('Enter a valid government ID or passport number (at least 3 characters).');
        return false;
      }
      for (const ag of additionalGuests) {
        if (!ag.firstName?.trim() || !ag.lastName?.trim()) {
          setStepError('Every additional guest requires both a first and last name.');
          return false;
        }
      }
      return true;
    }
    if (step === 1) {
      for (const lineAvail of preview?.linesAvailability || []) {
        const chosen = selectedRoomsByLine[lineAvail.lineId] || [];
        if (chosen.length !== lineAvail.quantity) {
          setStepError(
            `Select ${lineAvail.quantity} Ready or Available room(s) for ${lineAvail.roomTypeName}.`
          );
          return false;
        }
      }
      if (preview?.timing?.isEarlyTime && waiveEarlyFee && !earlyWaiveReason.trim()) {
        setStepError('Provide a reason to waive the early check-in fee.');
        return false;
      }
      return true;
    }
    if (step === 2) {
      if (depositMode === 'card_preauth' && !preauthResult?.intent?._id) {
        setStepError(
          'Complete the simulated card authorisation or choose Cash / Existing guarantee.'
        );
        return false;
      }
      return true;
    }
    return true;
  };

  const handleNext = () => {
    if (validateCurrentStep()) {
      setStep((s) => Math.min(3, s + 1));
    }
  };

  const handleDownloadRegCard = async () => {
    if (!booking?._id) return;
    setPdfDownloading(true);
    try {
      const blob = await frontDeskApi.downloadRegistrationCardPdf(booking._id);
      openBlobPdf(blob, `registration-${booking.reference}.pdf`);
      toast.success('Registration card PDF generated.');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to generate registration card PDF');
    } finally {
      setPdfDownloading(false);
    }
  };

  const handleCompleteCheckIn = async () => {
    setStepError('');
    if (!keysCount || Number(keysCount) < 1) {
      setStepError('Issue at least 1 room key to complete check-in.');
      return;
    }

    const roomAssignments = (preview?.linesAvailability || []).map((la) => ({
      lineId: la.lineId,
      roomIds: selectedRoomsByLine[la.lineId] || [],
    }));
    const cashMinor =
      depositMode === 'cash'
        ? Math.max(0, Math.round((Number.parseFloat(cashDepositDollars || '0') || 0) * 100))
        : 0;
    const keyNumbers = keyNumbersText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    setSubmitting(true);
    try {
      const result = await frontDeskApi.checkIn(booking._id, {
        roomAssignments,
        idDocument: {
          type: idType,
          number: idNumber.trim(),
          country: idCountry.trim(),
          expiryDate: idExpiry || null,
          documentUrl: docUpload?.documentUrl || '',
          documentOriginalName: docUpload?.documentOriginalName || '',
        },
        additionalGuests: additionalGuests.map((ag) => ({
          firstName: ag.firstName.trim(),
          lastName: ag.lastName.trim(),
          idType: ag.idType || '',
          idNumber: ag.idNumber || '',
          relationship: ag.relationship || '',
        })),
        keysIssuedCount: Number(keysCount),
        keyNumbers,
        preauthIntentId: preauthResult?.intent?._id || null,
        cashDepositMinor: cashMinor,
        waiveEarlyCheckInFee: waiveEarlyFee,
        earlyCheckInWaiveReason: earlyWaiveReason.trim(),
        notes: arrivalNotes.trim(),
      });
      toast.success(
        `Checked in ${guestName} (${booking.reference}). Folio ${result.folio?.folioNumber || ''} opened.`
      );
      onCheckedIn?.(result);
      onClose?.();
    } catch (err) {
      setStepError(err?.response?.data?.message || 'Unable to complete check-in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Guest Check-In Wizard"
      subtitle={
        booking
          ? `${booking.reference} · ${guestName} (${booking.nights} night${booking.nights === 1 ? '' : 's'})`
          : 'Loading arrival verification…'
      }
      size="xl"
    >
      {isLoading ? (
        <div className="space-y-3 py-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      ) : isError || !preview ? (
        <ErrorState
          title="Unable to prepare check-in"
          description="Could not load room availability or guest validation details."
          onRetry={refetch}
        />
      ) : (
        <div className="space-y-5" data-testid="checkin-wizard-modal">
          <Stepper steps={STEPS} currentStep={step} showProgressBar />

          {!preview.canCheckIn && (
            <div
              role="alert"
              data-testid="checkin-blocked-alert"
              className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-danger/40 bg-danger/10 p-3.5 text-sm text-danger"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
              <div>
                <p className="font-semibold">Check-In Blocked</p>
                <ul className="mt-1 list-disc pl-4 text-xs">
                  {preview.validationErrors.map((msg) => (
                    <li key={msg}>{msg}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {stepError && (
            <div
              role="alert"
              data-testid="checkin-step-error"
              className="rounded-[var(--radius-control)] border border-danger/40 bg-danger/10 p-3 text-sm text-danger"
            >
              {stepError}
            </div>
          )}

          {step === 0 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-line bg-white p-3.5 text-sm">
                <div>
                  <p className="font-medium text-ink">
                    {guestName}{' '}
                    {booking.guest?.isVip ||
                    (booking.guest?.vipTier && booking.guest.vipTier !== 'None') ? (
                      <Badge variant="gold" className="ml-2">
                        <Crown className="mr-1 h-3 w-3" strokeWidth={1.5} />
                        VIP {booking.guest.vipTier !== 'None' ? booking.guest.vipTier : ''}
                      </Badge>
                    ) : null}
                  </p>
                  <p className="text-xs text-muted">
                    {guestEmail || 'No email'} ·{' '}
                    {booking.contact?.phone || booking.guest?.phone || 'No phone'}
                  </p>
                </div>
                <StatusPill status={booking.status} />
              </div>

              {(preview.booking.preCheckIn?.status === 'Ready' || preview.guestLoyalty) && (
                <div
                  className="space-y-1.5 rounded-[var(--radius-control)] border border-gold/30 bg-ivory p-3.5 text-xs"
                  data-testid="checkin-portal-readiness-banner"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {preview.booking.preCheckIn?.status === 'Ready' && (
                      <Badge variant="success">
                        <CheckCircle2 className="mr-1 h-3 w-3" strokeWidth={1.5} />
                        Digital Pre-Check-In Ready (ETA{' '}
                        {preview.booking.preCheckIn.estimatedArrivalTime})
                      </Badge>
                    )}
                    {preview.guestLoyalty && (
                      <Badge variant="gold">
                        <Crown className="mr-1 h-3 w-3" strokeWidth={1.5} />
                        {preview.guestLoyalty.tierName} Member · Upgrade Priority{' '}
                        {preview.guestLoyalty.upgradePriority}
                        {preview.guestLoyalty.lateCheckoutHours > 0
                          ? ` · +${preview.guestLoyalty.lateCheckoutHours}h Late Checkout`
                          : ''}
                      </Badge>
                    )}
                    {preview.upgradeRequest?.requested && (
                      <Badge variant="info">
                        Upgrade Requested:{' '}
                        {preview.upgradeRequest.requestedRoomTypeName || 'Next Category'}
                      </Badge>
                    )}
                  </div>
                  {preview.booking.preCheckIn?.signedName && (
                    <p className="text-slate">
                      Registration digitally signed by{' '}
                      <strong className="text-ink">{preview.booking.preCheckIn.signedName}</strong>
                      {preview.booking.preCheckIn.idDocument?.maskedNumber
                        ? ` · ID ${preview.booking.preCheckIn.idDocument.maskedNumber}`
                        : ''}
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label="Identity Document Type"
                  required
                  value={idType}
                  onChange={(e) => setIdType(e.target.value)}
                  options={ID_TYPE_OPTIONS}
                  data-testid="checkin-id-type"
                />
                <Input
                  label="ID / Passport Number"
                  required
                  placeholder={
                    booking.guest?.idDocument?.maskedNumber
                      ? `On file: ${booking.guest.idDocument.maskedNumber} (re-enter to verify)`
                      : 'e.g. P99482710'
                  }
                  value={idNumber}
                  onChange={(e) => setIdNumber(e.target.value)}
                  data-testid="checkin-id-number"
                />
                <Input
                  label="Issuing Country"
                  placeholder="e.g. Switzerland"
                  value={idCountry}
                  onChange={(e) => setIdCountry(e.target.value)}
                />
                <Input
                  label="Document Expiry Date"
                  type="date"
                  value={idExpiry}
                  onChange={(e) => setIdExpiry(e.target.value)}
                />
              </div>

              <div>
                <FileDropzone
                  label="Optional Identity Document Scan"
                  hint={
                    uploadingDoc
                      ? 'Uploading document…'
                      : docUpload
                        ? `Uploaded: ${docUpload.documentOriginalName}`
                        : 'PNG, JPG, WEBP, or PDF up to 5MB'
                  }
                  accept=".png,.jpg,.jpeg,.webp,.pdf"
                  onFiles={handleFileUpload}
                />
              </div>

              <div className="rounded-[var(--radius-control)] border border-line bg-white p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-medium text-ink">
                    Additional Guests ({additionalGuests.length})
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    leftIcon={<Plus className="h-3.5 w-3.5" strokeWidth={1.5} />}
                    onClick={() =>
                      setAdditionalGuests((prev) => [
                        ...prev,
                        {
                          firstName: '',
                          lastName: '',
                          idType: 'Passport',
                          idNumber: '',
                          relationship: '',
                        },
                      ])
                    }
                  >
                    Add Companion
                  </Button>
                </div>
                {additionalGuests.length === 0 ? (
                  <p className="text-xs text-muted">No accompanying guests recorded.</p>
                ) : (
                  <div className="space-y-2.5">
                    {additionalGuests.map((ag, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 gap-2 rounded border border-line/80 p-2.5 sm:grid-cols-5"
                      >
                        <Input
                          placeholder="First name"
                          value={ag.firstName}
                          onChange={(e) =>
                            setAdditionalGuests((p) =>
                              p.map((x, i) => (i === idx ? { ...x, firstName: e.target.value } : x))
                            )
                          }
                        />
                        <Input
                          placeholder="Last name"
                          value={ag.lastName}
                          onChange={(e) =>
                            setAdditionalGuests((p) =>
                              p.map((x, i) => (i === idx ? { ...x, lastName: e.target.value } : x))
                            )
                          }
                        />
                        <Input
                          placeholder="ID Number (optional)"
                          value={ag.idNumber}
                          onChange={(e) =>
                            setAdditionalGuests((p) =>
                              p.map((x, i) => (i === idx ? { ...x, idNumber: e.target.value } : x))
                            )
                          }
                        />
                        <Input
                          placeholder="Relation (e.g. Spouse)"
                          value={ag.relationship}
                          onChange={(e) =>
                            setAdditionalGuests((p) =>
                              p.map((x, i) =>
                                i === idx ? { ...x, relationship: e.target.value } : x
                              )
                            )
                          }
                        />
                        <div className="flex items-center justify-end">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setAdditionalGuests((p) => p.filter((_, i) => i !== idx))
                            }
                          >
                            <Trash2 className="h-4 w-4 text-danger" strokeWidth={1.5} />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              {preview.timing?.isEarlyTime && (
                <div className="rounded-[var(--radius-control)] border border-warning/40 bg-warning/10 p-3.5 text-sm text-ink">
                  <p className="font-medium">
                    Early Check-In Detected ({preview.timing.actualLocalTime} vs standard{' '}
                    {preview.timing.standardCheckInTime})
                  </p>
                  <p className="mt-0.5 text-xs text-slate">
                    An early check-in fee of{' '}
                    <strong>{formatMoney(preview.timing.earlyFeeMinor, currency)}</strong> applies
                    on check-in unless waived by a manager.
                  </p>
                  {can('billing.override') && (
                    <div className="mt-2.5 space-y-2 border-t border-warning/30 pt-2.5">
                      <Checkbox
                        label="Waive early check-in fee (manager override)"
                        checked={waiveEarlyFee}
                        onChange={(e) => setWaiveEarlyFee(e.target.checked)}
                      />
                      {waiveEarlyFee && (
                        <Input
                          placeholder="Reason for waiving early check-in fee"
                          value={earlyWaiveReason}
                          onChange={(e) => setEarlyWaiveReason(e.target.value)}
                        />
                      )}
                    </div>
                  )}
                </div>
              )}

              {(preview.linesAvailability || []).map((la) => (
                <div
                  key={la.lineId}
                  className="space-y-2.5 rounded-[var(--radius-card)] border border-line bg-white p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-ink">
                        {la.roomTypeName} (Select {la.quantity} room{la.quantity > 1 ? 's' : ''})
                      </p>
                      <p className="text-xs text-muted">
                        Only Ready or Available rooms without conflicts may be checked in.
                      </p>
                    </div>
                    <Badge variant="gold">
                      {(selectedRoomsByLine[la.lineId] || []).length} / {la.quantity} selected
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {la.candidates.map((room) => {
                      const picked = (selectedRoomsByLine[la.lineId] || []).includes(room._id);
                      return (
                        <button
                          key={room._id}
                          type="button"
                          disabled={!room.selectable}
                          data-testid={`checkin-room-option-${room.roomNumber}`}
                          onClick={() => toggleLineRoom(la.lineId, room._id, la.quantity)}
                          className={`flex flex-col items-start gap-1 rounded-[var(--radius-control)] border p-3 text-left transition-colors ${
                            picked
                              ? 'border-gold bg-gold/15 text-ink'
                              : room.selectable
                                ? 'border-line bg-ivory/60 text-ink hover:border-gold'
                                : 'cursor-not-allowed border-line/60 bg-sand/40 text-muted opacity-65'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <span className="inline-flex items-center gap-1.5 font-semibold">
                              <BedDouble className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                              Room {room.roomNumber}
                            </span>
                            <StatusPill status={room.status} />
                          </div>
                          <span className="text-xs">
                            Floor {room.floor}
                            {room.blockedReason ? ` · ${room.blockedReason}` : ' · Eligible'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'card_preauth', label: 'Card Pre-Authorisation (Terminal)' },
                  { id: 'cash', label: 'Cash Deposit' },
                  { id: 'existing', label: 'Use Existing Guarantee / Paid Balance' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`checkin-deposit-mode-${opt.id}`}
                    onClick={() => setDepositMode(opt.id)}
                    className={`rounded-[var(--radius-control)] border px-3.5 py-2 text-xs font-semibold transition-colors ${
                      depositMode === opt.id
                        ? 'border-gold bg-navy text-ivory'
                        : 'border-line bg-white text-ink hover:border-gold'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {depositMode === 'card_preauth' &&
                (preauthResult?.intent ? (
                  <div
                    data-testid="checkin-preauth-success"
                    className="flex items-center gap-2.5 rounded-[var(--radius-control)] border border-success/40 bg-success/10 p-4 text-sm text-ink"
                  >
                    <CheckCircle2 className="h-5 w-5 text-success" strokeWidth={1.5} />
                    <div>
                      <p className="font-semibold">
                        Card Pre-Authorisation Approved ({preauthResult.intent.authCode})
                      </p>
                      <p className="text-xs text-slate">
                        {preauthResult.intent.cardSummary?.brand} ••••{' '}
                        {preauthResult.intent.cardSummary?.last4} ·{' '}
                        {formatMoney(preauthResult.intent.amountMinor, currency)} hold
                      </p>
                    </div>
                  </div>
                ) : (
                  <DummyCardPayment
                    bookingId={booking._id}
                    mode="preauth"
                    amountMinor={preview.recommendedPreauthMinor || 15000}
                    currency={currency}
                    defaultName={guestName}
                    defaultEmail={guestEmail || 'guest@luxurystay.example'}
                    submitLabel="Authorise Card Hold"
                    onCreateIntent={({ bookingId: bId, idempotencyKey }) =>
                      frontDeskApi.createBookingPaymentIntent(bId, {
                        purpose: 'preauth',
                        idempotencyKey,
                      })
                    }
                    onConfirmIntent={(intentId, payload) =>
                      frontDeskApi.confirmPaymentIntent(intentId, payload)
                    }
                    onSuccess={(res) => {
                      setPreauthResult(res);
                      toast.success('Card pre-authorisation approved.');
                    }}
                  />
                ))}

              {depositMode === 'cash' && (
                <div className="rounded-[var(--radius-card)] border border-line bg-white p-4">
                  <Input
                    label={`Cash Deposit Collected (${currency})`}
                    type="number"
                    min="0"
                    step="0.01"
                    value={cashDepositDollars}
                    onChange={(e) => setCashDepositDollars(e.target.value)}
                    data-testid="checkin-cash-deposit-input"
                  />
                </div>
              )}

              {depositMode === 'existing' && (
                <div className="rounded-[var(--radius-card)] border border-line bg-white p-4 text-sm text-slate">
                  Reservation guarantee:{' '}
                  <strong className="text-ink">
                    {booking.guaranteeType || booking.paymentMethod}
                  </strong>{' '}
                  · Paid to date:{' '}
                  <strong className="tabular-nums text-ink">
                    {formatMoney(booking.paidAmountMinor || 0, currency)}
                  </strong>{' '}
                  of {formatMoney(booking.priceSnapshot?.grandTotalMinor || 0, currency)}.
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-line bg-white p-4">
                <div>
                  <p className="font-medium text-ink">Printable Guest Registration Card (PDF)</p>
                  <p className="text-xs text-muted">
                    Includes verified stay summary, masked ID details, and guest/staff signature
                    box.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  loading={pdfDownloading}
                  leftIcon={<FileDown className="h-4 w-4" strokeWidth={1.5} />}
                  onClick={handleDownloadRegCard}
                  data-testid="download-reg-card-btn"
                >
                  Registration Card PDF
                </Button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Number of Keycards Issued"
                  type="number"
                  min="1"
                  max="20"
                  required
                  value={keysCount}
                  onChange={(e) => setKeysCount(e.target.value)}
                  data-testid="checkin-keys-count"
                />
                <Input
                  label="Key Encoder / Tag IDs (comma-separated, optional)"
                  placeholder="e.g. K-101A, K-101B"
                  value={keyNumbersText}
                  onChange={(e) => setKeyNumbersText(e.target.value)}
                />
              </div>

              <Textarea
                label="Arrival Notes (optional)"
                placeholder="Luggage tags, escort preference, welcome amenity notes…"
                value={arrivalNotes}
                onChange={(e) => setArrivalNotes(e.target.value)}
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <Button
              type="button"
              variant="secondary"
              disabled={step === 0}
              leftIcon={<ArrowLeft className="h-4 w-4" strokeWidth={1.5} />}
              onClick={() => {
                setStepError('');
                setStep((s) => Math.max(0, s - 1));
              }}
            >
              Back
            </Button>

            {step < 3 ? (
              <Button
                type="button"
                disabled={!preview.canCheckIn}
                rightIcon={<ArrowRight className="h-4 w-4" strokeWidth={1.5} />}
                onClick={handleNext}
                data-testid="checkin-next-btn"
              >
                Continue
              </Button>
            ) : (
              <Button
                type="button"
                disabled={!preview.canCheckIn}
                loading={submitting}
                leftIcon={<KeyRound className="h-4 w-4" strokeWidth={1.5} />}
                onClick={handleCompleteCheckIn}
                data-testid="checkin-complete-btn"
              >
                Complete Check-In
              </Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
