import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Banknote,
  BedDouble,
  CheckCircle2,
  CreditCard,
  Hotel,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  Badge,
  Button,
  DummyCardPayment,
  Input,
  Modal,
  Select,
  Skeleton,
  Stepper,
  Switch,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { cn } from '../../../shared/utils/cn.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { pricingApi } from '../../rates/api/pricingApi.js';
import { roomsApi } from '../../rooms/api/roomsApi.js';
import { usersApi } from '../../users/api/usersApi.js';
import { reservationsApi } from '../api/reservationsApi.js';
import { diffIsoDays, shiftIsoDay } from '../utils/bookingStyles.js';

const WIZARD_STEPS = [
  { label: 'Guest & Contact' },
  { label: 'Dates & Rooms' },
  { label: 'Rates & Extras' },
  { label: 'Payment & Confirm' },
];

export function NewReservationWizardModal({
  open,
  onClose,
  branchId,
  currency = 'USD',
  prefill = null,
  onCreated,
}) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState(0);

  const [guestSearch, setGuestSearch] = useState('');
  const [selectedGuest, setSelectedGuest] = useState(null);
  const [createGuestMode, setCreateGuestMode] = useState(false);
  const [newGuestForm, setNewGuestForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    nationality: '',
    vipTier: 'None',
  });
  const [creatingGuest, setCreatingGuest] = useState(false);
  const [guestErrors, setGuestErrors] = useState({});
  const [contact, setContact] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
  });
  const [isGroup, setIsGroup] = useState(false);
  const [groupName, setGroupName] = useState('');

  const defaultIn = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [checkIn, setCheckIn] = useState(defaultIn);
  const [checkOut, setCheckOut] = useState(() => shiftIsoDay(defaultIn, 2));
  const [lines, setLines] = useState([]);
  const [assignableByLine, setAssignableByLine] = useState({});
  const [stepError, setStepError] = useState('');

  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState('');
  const [promoFeedback, setPromoFeedback] = useState(null);
  const [companyCode, setCompanyCode] = useState('');
  const [selectedExtras, setSelectedExtras] = useState({});
  const [specialRequests, setSpecialRequests] = useState('');
  const [source, setSource] = useState('FrontDesk');

  const [quoteSummary, setQuoteSummary] = useState(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('PayAtHotel');
  const [paymentSchedule, setPaymentSchedule] = useState('deposit'); // 'deposit' | 'full'
  const [submitting, setSubmitting] = useState(false);
  const [pendingCardBooking, setPendingCardBooking] = useState(null);

  useEffect(() => {
    if (!open) return;
    const baseIn = prefill?.checkIn || new Date().toISOString().slice(0, 10);
    const baseOut = prefill?.checkOut || shiftIsoDay(baseIn, 2);
    setStep(0);
    setGuestSearch('');
    setSelectedGuest(null);
    setCreateGuestMode(false);
    setNewGuestForm({
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      nationality: '',
      vipTier: 'None',
    });
    setGuestErrors({});
    setContact({ firstName: '', lastName: '', email: '', phone: '' });
    setIsGroup(false);
    setGroupName('');
    setCheckIn(baseIn);
    setCheckOut(baseOut);
    setLines(
      prefill?.roomTypeId
        ? [
            {
              key: 'line-0',
              roomTypeId: String(prefill.roomTypeId),
              quantity: 1,
              ratePlanId: '',
              adults: 2,
              children: 0,
              assignNow: Boolean(prefill.roomId),
              assignedRoomIds: prefill.roomId ? [String(prefill.roomId)] : [],
            },
          ]
        : []
    );
    setAssignableByLine({});
    setStepError('');
    setPromoInput('');
    setAppliedPromo('');
    setPromoFeedback(null);
    setCompanyCode('');
    setSelectedExtras({});
    setSpecialRequests('');
    setSource('FrontDesk');
    setQuoteSummary(null);
    setQuoteError('');
    setPaymentMethod('PayAtHotel');
    setPaymentSchedule('deposit');
    setPendingCardBooking(null);
  }, [open, prefill]);

  const { data: guestsData, isLoading: loadingGuests } = useQuery({
    queryKey: ['wizard-guests', guestSearch],
    queryFn: () => usersApi.listGuests({ search: guestSearch.trim() || undefined, limit: 8 }),
    enabled: Boolean(open),
  });

  const { data: availabilityData, isLoading: loadingAvailability } = useQuery({
    queryKey: ['wizard-availability', branchId, checkIn, checkOut],
    queryFn: () =>
      roomsApi.searchAvailability({
        branchId,
        checkIn,
        checkOut,
        adults: 1,
        children: 0,
      }),
    enabled: Boolean(
      open && branchId && checkIn && checkOut && diffIsoDays(checkIn, checkOut) >= 1
    ),
  });

  const { data: ratePlansData } = useQuery({
    queryKey: ['wizard-rate-plans', branchId],
    queryFn: () => pricingApi.listRatePlans({ branch: branchId }),
    enabled: Boolean(open && branchId),
  });

  const { data: extrasData } = useQuery({
    queryKey: ['wizard-extras'],
    queryFn: () => reservationsApi.getExtrasCatalog(),
    enabled: Boolean(open),
  });

  const availableTypes = useMemo(
    () => availabilityData?.roomTypes || [],
    [availabilityData?.roomTypes]
  );
  const ratePlans = useMemo(() => ratePlansData?.items || [], [ratePlansData?.items]);
  const extrasCatalog = useMemo(() => extrasData?.items || [], [extrasData?.items]);
  const nights = Math.max(1, diffIsoDays(checkIn, checkOut));

  useEffect(() => {
    if (!open || lines.length > 0 || availableTypes.length === 0) return;
    const firstAvail = availableTypes.find((rt) => rt.availableCount > 0) || availableTypes[0];
    if (firstAvail) {
      setLines([
        {
          key: 'line-0',
          roomTypeId: String(firstAvail.roomType._id),
          quantity: 1,
          ratePlanId: ratePlans[0]?._id ? String(ratePlans[0]._id) : '',
          adults: Math.min(2, firstAvail.roomType.maxAdults || 2),
          children: 0,
          assignNow: false,
          assignedRoomIds: [],
        },
      ]);
    }
  }, [availableTypes, lines.length, open, ratePlans]);

  useEffect(() => {
    if (!open || !branchId || diffIsoDays(checkIn, checkOut) < 1) return;
    lines.forEach((line) => {
      if (!line.assignNow || !line.roomTypeId) return;
      roomsApi
        .listAssignableRooms({
          branchId,
          roomTypeId: line.roomTypeId,
          checkIn,
          checkOut,
          includeAllStatuses: 'true',
        })
        .then((res) => {
          setAssignableByLine((prev) => ({ ...prev, [line.key]: res?.items || [] }));
        })
        .catch(() => {});
    });
  }, [branchId, checkIn, checkOut, lines, open]);

  useEffect(() => {
    if (
      !open ||
      !branchId ||
      step < 2 ||
      lines.length === 0 ||
      diffIsoDays(checkIn, checkOut) < 1
    ) {
      return;
    }
    let active = true;
    setQuoting(true);
    setQuoteError('');

    const runQuote = async () => {
      try {
        const lineQuotes = await Promise.all(
          lines.map((l) =>
            pricingApi.quote({
              branchId,
              roomTypeId: l.roomTypeId,
              ratePlanId: l.ratePlanId || null,
              checkIn,
              checkOut,
              adults: Math.max(1, Math.ceil((Number(l.adults) || 1) / (Number(l.quantity) || 1))),
              children: Math.max(
                0,
                Math.ceil((Number(l.children) || 0) / (Number(l.quantity) || 1))
              ),
              quantity: Number(l.quantity) || 1,
              promoCode: appliedPromo || null,
              companyCode: companyCode.trim() || null,
              loyaltyTier:
                selectedGuest?.vipTier && selectedGuest.vipTier !== 'None'
                  ? selectedGuest.vipTier
                  : null,
              guestId: selectedGuest?._id || null,
            })
          )
        );
        if (!active) return;

        let roomSubtotalMinor = 0;
        let discountTotalMinor = 0;
        let serviceChargeMinor = 0;
        let taxTotalMinor = 0;
        let grandTotalMinor = 0;
        let depositDueMinor = 0;

        for (const q of lineQuotes) {
          roomSubtotalMinor +=
            (q.totals?.roomSubtotalMinor || 0) +
            (q.totals?.extraGuestSubtotalMinor || 0) +
            (q.totals?.mealSubtotalMinor || 0);
          discountTotalMinor += q.totals?.discountTotalMinor || 0;
          serviceChargeMinor +=
            (q.totals?.serviceChargeMinor || 0) + (q.totals?.tourismFeeMinor || 0);
          taxTotalMinor += q.totals?.taxTotalMinor || 0;
          grandTotalMinor += q.totals?.grandTotalMinor || 0;
          depositDueMinor += q.depositDueMinor || 0;
        }

        let extrasTotalMinor = 0;
        for (const item of extrasCatalog) {
          const qty = selectedExtras[item.code] || 0;
          if (qty > 0) extrasTotalMinor += item.unitPriceMinor * qty;
        }

        setQuoteSummary({
          roomSubtotalMinor,
          discountTotalMinor,
          serviceChargeMinor,
          taxTotalMinor,
          extrasTotalMinor,
          grandTotalMinor: grandTotalMinor + extrasTotalMinor,
          depositDueMinor: Math.min(grandTotalMinor + extrasTotalMinor, depositDueMinor),
        });
      } catch (err) {
        if (active) {
          setQuoteError(err?.response?.data?.message || 'Unable to compute price quote');
        }
      } finally {
        if (active) setQuoting(false);
      }
    };

    runQuote();
    return () => {
      active = false;
    };
  }, [
    appliedPromo,
    branchId,
    checkIn,
    checkOut,
    companyCode,
    extrasCatalog,
    lines,
    open,
    selectedExtras,
    selectedGuest,
    step,
  ]);

  const handleSelectGuest = (g) => {
    setSelectedGuest(g);
    setCreateGuestMode(false);
    setContact({
      firstName: g.firstName || '',
      lastName: g.lastName || '',
      email: g.email || '',
      phone: g.phone || '',
    });
    setStepError('');
  };

  const handleCreateGuestInline = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!newGuestForm.firstName.trim()) errs.firstName = 'First name is required';
    if (!newGuestForm.lastName.trim()) errs.lastName = 'Last name is required';
    if (
      newGuestForm.email.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newGuestForm.email.trim())
    ) {
      errs.email = 'Enter a valid email address';
    }
    setGuestErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setCreatingGuest(true);
    try {
      const res = await usersApi.createGuest({
        firstName: newGuestForm.firstName.trim(),
        lastName: newGuestForm.lastName.trim(),
        email: newGuestForm.email.trim() || undefined,
        phone: newGuestForm.phone.trim(),
        nationality: newGuestForm.nationality.trim(),
        vipTier: newGuestForm.vipTier,
      });
      toast.success(`Guest profile created for ${res.guest.firstName} ${res.guest.lastName}`);
      queryClient.invalidateQueries({ queryKey: ['wizard-guests'] });
      handleSelectGuest(res.guest);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to create guest profile');
    } finally {
      setCreatingGuest(false);
    }
  };

  const handleApplyPromo = async () => {
    const code = promoInput.trim().toUpperCase();
    if (!code) {
      setAppliedPromo('');
      setPromoFeedback(null);
      return;
    }
    try {
      const res = await pricingApi.validatePromo({
        branchId,
        code,
        roomTypeId: lines[0]?.roomTypeId,
        ratePlanId: lines[0]?.ratePlanId || null,
        nights,
        subtotalMinor: quoteSummary?.roomSubtotalMinor || 0,
        guestId: selectedGuest?._id || null,
      });
      if (res.valid) {
        setAppliedPromo(code);
        setPromoFeedback({ ok: true, message: `Applied ${code}` });
      } else {
        setPromoFeedback({ ok: false, message: res.reason || 'Promo code not valid' });
      }
    } catch (err) {
      setPromoFeedback({
        ok: false,
        message: err?.response?.data?.message || 'Invalid promo code',
      });
    }
  };

  const handleAddLine = () => {
    const fallbackType = availableTypes[0]?.roomType;
    if (!fallbackType) return;
    setIsGroup(true);
    setLines((prev) => [
      ...prev,
      {
        key: `line-${Date.now()}`,
        roomTypeId: String(fallbackType._id),
        quantity: 1,
        ratePlanId: ratePlans[0]?._id ? String(ratePlans[0]._id) : '',
        adults: Math.min(2, fallbackType.maxAdults || 2),
        children: 0,
        assignNow: false,
        assignedRoomIds: [],
      },
    ]);
  };

  const updateLine = (key, patch) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };

  const toggleLineRoom = (line, roomId) => {
    const current = line.assignedRoomIds || [];
    const exists = current.includes(roomId);
    let next;
    if (exists) {
      next = current.filter((id) => id !== roomId);
    } else if (current.length < Number(line.quantity || 1)) {
      next = [...current, roomId];
    } else {
      next = [...current.slice(1), roomId];
    }
    updateLine(line.key, { assignedRoomIds: next });
  };

  const validateStepAndAdvance = () => {
    setStepError('');
    if (step === 0) {
      if (!selectedGuest) {
        setStepError('Select an existing guest or create a new guest profile.');
        return;
      }
      if (selectedGuest.doNotRent) {
        setStepError('Selected guest is flagged as Do Not Rent and cannot book.');
        return;
      }
      if (!contact.firstName.trim() || !contact.lastName.trim()) {
        setStepError('Primary contact first and last name are required.');
        return;
      }
    }

    if (step === 1) {
      if (checkIn < new Date().toISOString().slice(0, 10)) {
        setStepError('Check-in date cannot be in the past.');
        return;
      }
      if (diffIsoDays(checkIn, checkOut) < 1) {
        setStepError('Check-out date must be at least 1 night after check-in.');
        return;
      }
      if (lines.length === 0) {
        setStepError('Add at least one room line to continue.');
        return;
      }
      for (const l of lines) {
        const av = availableTypes.find((t) => String(t.roomType._id) === String(l.roomTypeId));
        if (!av || av.availableCount < Number(l.quantity || 1)) {
          setStepError(
            `Insufficient availability for ${av?.roomType?.name || 'selected room type'}.`
          );
          return;
        }
        if (l.assignNow && (l.assignedRoomIds?.length || 0) === 0) {
          setStepError('Choose at least one physical room or switch to "Assign later".');
          return;
        }
      }
    }

    setStep((s) => Math.min(WIZARD_STEPS.length - 1, s + 1));
  };

  const buildBookingPayload = () => {
    const extrasPayload = Object.entries(selectedExtras)
      .filter(([, qty]) => qty > 0)
      .map(([code, quantity]) => ({ code, quantity }));
    const totalRooms = lines.reduce((sum, l) => sum + Number(l.quantity || 1), 0);

    return {
      branchId,
      guestId: selectedGuest._id,
      contact: {
        firstName: contact.firstName.trim(),
        lastName: contact.lastName.trim(),
        email: contact.email.trim(),
        phone: contact.phone.trim(),
      },
      checkIn,
      checkOut,
      lines: lines.map((l) => ({
        roomTypeId: l.roomTypeId,
        quantity: Number(l.quantity || 1),
        ratePlanId: l.ratePlanId || null,
        adults: Number(l.adults || 1),
        children: Number(l.children || 0),
        ...(l.assignNow && l.assignedRoomIds?.length ? { assignedRoomIds: l.assignedRoomIds } : {}),
      })),
      promoCode: appliedPromo || null,
      companyCode: companyCode.trim() || null,
      extras: extrasPayload,
      specialRequests: specialRequests.trim(),
      source,
      isGroup: Boolean(isGroup || lines.length > 1 || totalRooms > 1),
      groupName: groupName.trim(),
      paymentMethod,
      ...(paymentMethod === 'Cash' ? { cashPaymentMode: paymentSchedule } : {}),
      confirmImmediately: paymentMethod !== 'Card',
    };
  };

  const finishWizard = (booking) => {
    queryClient.invalidateQueries({ queryKey: ['reservation-calendar'] });
    queryClient.invalidateQueries({ queryKey: ['reservation-day-lists'] });
    queryClient.invalidateQueries({ queryKey: ['reservations-list'] });
    onCreated?.(booking);
    onClose?.();
  };

  const handleSubmitBooking = async () => {
    setSubmitting(true);
    setStepError('');
    try {
      const res = await reservationsApi.createBooking(buildBookingPayload());
      if (paymentMethod === 'Card') {
        setPendingCardBooking(res.booking);
        toast.info(`Hold placed (${res.booking.reference}). Complete card authorisation below.`);
      } else {
        toast.success(`Reservation ${res.booking.reference} confirmed`);
        finishWizard(res.booking);
      }
    } catch (err) {
      setStepError(err?.response?.data?.message || 'Unable to create reservation.');
    } finally {
      setSubmitting(false);
    }
  };

  const cardChargeMinor = useMemo(() => {
    if (!quoteSummary) return 0;
    if (paymentSchedule === 'deposit' && quoteSummary.depositDueMinor > 0) {
      return quoteSummary.depositDueMinor;
    }
    return quoteSummary.grandTotalMinor;
  }, [paymentSchedule, quoteSummary]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New Staff Reservation"
      subtitle="Search or create a guest, check live availability, configure group lines, and take payment."
      size="xl"
    >
      <div className="space-y-6" data-testid="staff-reservation-wizard">
        <Stepper steps={WIZARD_STEPS} currentStep={step} showProgressBar />

        {stepError && (
          <div
            role="alert"
            data-testid="wizard-error-banner"
            className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-danger/35 bg-danger/10 p-3 text-sm text-danger"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>{stepError}</span>
          </div>
        )}

        {step === 0 && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-56">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  strokeWidth={1.5}
                />
                <Input
                  aria-label="Search existing guest"
                  placeholder="Search guest by name, email, or phone..."
                  value={guestSearch}
                  onChange={(e) => setGuestSearch(e.target.value)}
                  inputClassName="pl-9"
                  data-testid="wizard-guest-search"
                />
              </div>
              <Button
                type="button"
                variant={createGuestMode ? 'primary' : 'secondary'}
                onClick={() => setCreateGuestMode((v) => !v)}
                data-testid="wizard-toggle-create-guest"
              >
                <UserPlus className="h-4 w-4" strokeWidth={1.5} />
                {createGuestMode ? 'Back to Search' : 'Create Guest Inline'}
              </Button>
            </div>

            {createGuestMode ? (
              <form
                onSubmit={handleCreateGuestInline}
                className="grid grid-cols-1 gap-3 rounded-[var(--radius-card)] border border-line bg-white p-4 sm:grid-cols-2"
              >
                <Input
                  label="First Name"
                  required
                  value={newGuestForm.firstName}
                  onChange={(e) => setNewGuestForm((p) => ({ ...p, firstName: e.target.value }))}
                  error={guestErrors.firstName}
                  data-testid="inline-guest-first-name"
                />
                <Input
                  label="Last Name"
                  required
                  value={newGuestForm.lastName}
                  onChange={(e) => setNewGuestForm((p) => ({ ...p, lastName: e.target.value }))}
                  error={guestErrors.lastName}
                  data-testid="inline-guest-last-name"
                />
                <Input
                  label="Email"
                  type="email"
                  value={newGuestForm.email}
                  onChange={(e) => setNewGuestForm((p) => ({ ...p, email: e.target.value }))}
                  error={guestErrors.email}
                  data-testid="inline-guest-email"
                />
                <Input
                  label="Phone"
                  value={newGuestForm.phone}
                  onChange={(e) => setNewGuestForm((p) => ({ ...p, phone: e.target.value }))}
                  data-testid="inline-guest-phone"
                />
                <Input
                  label="Nationality"
                  value={newGuestForm.nationality}
                  onChange={(e) => setNewGuestForm((p) => ({ ...p, nationality: e.target.value }))}
                />
                <Select
                  label="VIP Tier"
                  value={newGuestForm.vipTier}
                  onChange={(e) => setNewGuestForm((p) => ({ ...p, vipTier: e.target.value }))}
                  options={['None', 'Silver', 'Gold', 'Patron'].map((t) => ({
                    value: t,
                    label: t,
                  }))}
                />
                <div className="sm:col-span-2 flex justify-end">
                  <Button type="submit" loading={creatingGuest} data-testid="inline-guest-submit">
                    Save &amp; Select Guest
                  </Button>
                </div>
              </form>
            ) : loadingGuests ? (
              <Skeleton className="h-32 w-full" />
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(guestsData?.items || []).map((g) => {
                  const active = selectedGuest?._id === g._id;
                  return (
                    <button
                      key={g._id}
                      type="button"
                      data-testid={`wizard-guest-option-${g._id}`}
                      onClick={() => handleSelectGuest(g)}
                      className={cn(
                        'flex items-start justify-between gap-2 rounded-[var(--radius-control)] border p-3 text-left transition-colors',
                        active
                          ? 'border-gold bg-gold/10'
                          : 'border-line bg-white hover:border-gold/60'
                      )}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink">
                          {g.firstName} {g.lastName}
                        </p>
                        <p className="truncate text-xs text-slate">
                          {g.email || 'No email'} · {g.phone || 'No phone'}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        {g.vipTier && g.vipTier !== 'None' && (
                          <Badge variant="gold">{g.vipTier}</Badge>
                        )}
                        {g.doNotRent && <Badge variant="danger">DNR</Badge>}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {selectedGuest && (
              <div className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink">
                    Primary Stay Contact
                  </p>
                  <Badge variant="success">
                    Selected: {selectedGuest.firstName} {selectedGuest.lastName}
                  </Badge>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    label="Contact First Name"
                    value={contact.firstName}
                    onChange={(e) => setContact((p) => ({ ...p, firstName: e.target.value }))}
                  />
                  <Input
                    label="Contact Last Name"
                    value={contact.lastName}
                    onChange={(e) => setContact((p) => ({ ...p, lastName: e.target.value }))}
                  />
                  <Input
                    label="Contact Email"
                    type="email"
                    value={contact.email}
                    onChange={(e) => setContact((p) => ({ ...p, email: e.target.value }))}
                  />
                  <Input
                    label="Contact Phone"
                    value={contact.phone}
                    onChange={(e) => setContact((p) => ({ ...p, phone: e.target.value }))}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-4 border-t border-line/70 pt-3">
                  <Switch
                    label="Group booking (multiple rooms, one contact)"
                    checked={isGroup}
                    onChange={setIsGroup}
                  />
                  {isGroup && (
                    <Input
                      placeholder="Group or party name (e.g. Alpine Summit)"
                      value={groupName}
                      onChange={(e) => setGroupName(e.target.value)}
                      className="flex-1 min-w-56"
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 rounded-[var(--radius-card)] border border-line bg-white p-4 sm:grid-cols-3">
              <Input
                label="Check-in"
                type="date"
                value={checkIn}
                onChange={(e) => {
                  const val = e.target.value;
                  setCheckIn(val);
                  if (val && diffIsoDays(val, checkOut) < 1) {
                    setCheckOut(shiftIsoDay(val, 1));
                  }
                }}
                data-testid="wizard-checkin-input"
              />
              <Input
                label="Check-out"
                type="date"
                value={checkOut}
                onChange={(e) => setCheckOut(e.target.value)}
                data-testid="wizard-checkout-input"
              />
              <div className="flex flex-col justify-end pb-2 text-sm text-ink">
                <span className="text-xs text-muted">Duration</span>
                <strong className="tabular-nums">
                  {nights} night{nights === 1 ? '' : 's'}
                </strong>
              </div>
            </div>

            {loadingAvailability ? (
              <Skeleton className="h-32 w-full" />
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-serif text-lg font-medium text-ink">
                    Room Lines ({lines.reduce((s, l) => s + Number(l.quantity || 1), 0)} room
                    {lines.reduce((s, l) => s + Number(l.quantity || 1), 0) === 1 ? '' : 's'})
                  </h4>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={handleAddLine}
                    data-testid="wizard-add-room-line"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Add Room Category (Group)
                  </Button>
                </div>

                {lines.map((line, idx) => {
                  const avEntry = availableTypes.find(
                    (t) => String(t.roomType._id) === String(line.roomTypeId)
                  );
                  const roomOptions = assignableByLine[line.key] || [];
                  return (
                    <div
                      key={line.key}
                      className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink">
                          <BedDouble className="h-4 w-4 text-gold" strokeWidth={1.5} />
                          Room Line {idx + 1}
                        </span>
                        <div className="flex items-center gap-2">
                          {avEntry && (
                            <Badge
                              variant={
                                avEntry.availableCount >= line.quantity ? 'success' : 'danger'
                              }
                            >
                              {avEntry.availableCount} available
                            </Badge>
                          )}
                          {lines.length > 1 && (
                            <button
                              type="button"
                              aria-label="Remove room line"
                              onClick={() =>
                                setLines((prev) => prev.filter((x) => x.key !== line.key))
                              }
                              className="rounded p-1 text-muted hover:bg-danger/10 hover:text-danger"
                            >
                              <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                        <Select
                          label="Category"
                          value={line.roomTypeId}
                          onChange={(e) =>
                            updateLine(line.key, {
                              roomTypeId: e.target.value,
                              assignedRoomIds: [],
                            })
                          }
                          options={availableTypes.map((t) => ({
                            value: String(t.roomType._id),
                            label: `${t.roomType.name} (${t.availableCount} left · ${formatMoney(t.roomType.baseRateMinor, currency)})`,
                          }))}
                          className="sm:col-span-2"
                        />
                        <Select
                          label="Rate Plan"
                          value={line.ratePlanId}
                          onChange={(e) => updateLine(line.key, { ratePlanId: e.target.value })}
                          options={[
                            { value: '', label: 'Best Available' },
                            ...ratePlans.map((rp) => ({
                              value: String(rp._id),
                              label: `${rp.name} (${rp.code})`,
                            })),
                          ]}
                        />
                        <Input
                          label="Qty"
                          type="number"
                          min={1}
                          max={Math.max(1, avEntry?.availableCount || 10)}
                          value={line.quantity}
                          onChange={(e) =>
                            updateLine(line.key, {
                              quantity: Math.max(1, Number(e.target.value) || 1),
                              assignedRoomIds: [],
                            })
                          }
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <Input
                            label="Adults"
                            type="number"
                            min={1}
                            max={20}
                            value={line.adults}
                            onChange={(e) =>
                              updateLine(line.key, {
                                adults: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                          />
                          <Input
                            label="Children"
                            type="number"
                            min={0}
                            max={20}
                            value={line.children}
                            onChange={(e) =>
                              updateLine(line.key, {
                                children: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                          />
                        </div>
                      </div>

                      <div className="border-t border-line/60 pt-3">
                        <Switch
                          label={`Assign physical room${line.quantity > 1 ? 's' : ''} now (otherwise assign later)`}
                          checked={line.assignNow}
                          onChange={(checked) =>
                            updateLine(line.key, {
                              assignNow: checked,
                              assignedRoomIds: checked ? line.assignedRoomIds : [],
                            })
                          }
                        />
                        {line.assignNow && (
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            {roomOptions.length === 0 ? (
                              <span className="text-xs text-muted">
                                No unassigned clean rooms match these dates.
                              </span>
                            ) : (
                              roomOptions.map((r) => {
                                const picked = (line.assignedRoomIds || []).includes(String(r._id));
                                return (
                                  <button
                                    key={r._id}
                                    type="button"
                                    onClick={() => toggleLineRoom(line, String(r._id))}
                                    className={cn(
                                      'rounded-[var(--radius-control)] border px-2.5 py-1 text-xs font-medium transition-colors',
                                      picked
                                        ? 'border-gold bg-navy text-ivory'
                                        : 'border-line bg-ivory text-ink hover:border-gold'
                                    )}
                                  >
                                    Room {r.roomNumber} · F{r.floor} ({r.status})
                                  </button>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <div className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink">
                  Promotions, Corporate &amp; Booking Channel
                </p>
                <div className="flex items-end gap-2">
                  <Input
                    label="Promo Code"
                    placeholder="e.g. WINTER15"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    className="flex-1"
                  />
                  <Button type="button" variant="secondary" onClick={handleApplyPromo}>
                    Apply
                  </Button>
                </div>
                {promoFeedback && (
                  <p className={cn('text-xs', promoFeedback.ok ? 'text-success' : 'text-danger')}>
                    {promoFeedback.message}
                  </p>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    label="Corporate Code (optional)"
                    placeholder="e.g. ACME2026"
                    value={companyCode}
                    onChange={(e) => setCompanyCode(e.target.value)}
                  />
                  <Select
                    label="Booking Source"
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                    options={['FrontDesk', 'Phone', 'Corporate', 'WalkIn'].map((s) => ({
                      value: s,
                      label: s,
                    }))}
                  />
                </div>
              </div>

              <div className="space-y-2.5 rounded-[var(--radius-card)] border border-line bg-white p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink">
                  Stay Extras
                </p>
                {extrasCatalog.map((item) => {
                  const qty = selectedExtras[item.code] || 0;
                  return (
                    <div
                      key={item.code}
                      className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-line/70 px-3 py-2"
                    >
                      <div>
                        <p className="text-sm font-medium text-ink">{item.name}</p>
                        <p className="text-xs text-muted">
                          {formatMoney(item.unitPriceMinor, currency)} {item.unitLabel}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            setSelectedExtras((prev) => ({
                              ...prev,
                              [item.code]: Math.max(0, (prev[item.code] || 0) - 1),
                            }))
                          }
                        >
                          -
                        </Button>
                        <span className="tabular-nums w-6 text-center text-sm font-semibold">
                          {qty}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            setSelectedExtras((prev) => ({
                              ...prev,
                              [item.code]: Math.min(item.maxQuantity, (prev[item.code] || 0) + 1),
                            }))
                          }
                        >
                          +
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <Textarea
                label="Special Requests"
                rows={3}
                placeholder="High floor, hypoallergenic bedding, early check-in request..."
                value={specialRequests}
                onChange={(e) => setSpecialRequests(e.target.value)}
              />
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-[var(--radius-card)] border border-line bg-white p-4">
                <h4 className="font-serif text-xl font-medium text-ink">Price Breakdown</h4>
                {quoting ? (
                  <Skeleton className="mt-3 h-36 w-full" />
                ) : quoteError ? (
                  <p className="mt-3 text-sm text-danger">{quoteError}</p>
                ) : quoteSummary ? (
                  <dl className="mt-4 space-y-2 text-sm">
                    <div className="flex justify-between">
                      <dt className="text-slate">Room &amp; meals ({nights} nights)</dt>
                      <dd className="tabular-nums font-medium text-ink">
                        {formatMoney(quoteSummary.roomSubtotalMinor, currency)}
                      </dd>
                    </div>
                    {quoteSummary.discountTotalMinor > 0 && (
                      <div className="flex justify-between text-success">
                        <dt>Discounts &amp; promo</dt>
                        <dd className="tabular-nums font-medium">
                          -{formatMoney(quoteSummary.discountTotalMinor, currency)}
                        </dd>
                      </div>
                    )}
                    {quoteSummary.extrasTotalMinor > 0 && (
                      <div className="flex justify-between">
                        <dt className="text-slate">Selected extras</dt>
                        <dd className="tabular-nums font-medium text-ink">
                          {formatMoney(quoteSummary.extrasTotalMinor, currency)}
                        </dd>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <dt className="text-slate">Service charge &amp; fees</dt>
                      <dd className="tabular-nums font-medium text-ink">
                        {formatMoney(quoteSummary.serviceChargeMinor, currency)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate">Taxes</dt>
                      <dd className="tabular-nums font-medium text-ink">
                        {formatMoney(quoteSummary.taxTotalMinor, currency)}
                      </dd>
                    </div>
                    <div className="flex justify-between border-t border-line pt-2.5 text-base font-semibold text-ink">
                      <dt>Total Stay</dt>
                      <dd className="tabular-nums">
                        {formatMoney(quoteSummary.grandTotalMinor, currency)}
                      </dd>
                    </div>
                    <div className="flex justify-between text-xs text-slate">
                      <dt>Deposit policy due</dt>
                      <dd className="tabular-nums font-medium">
                        {formatMoney(quoteSummary.depositDueMinor, currency)}
                      </dd>
                    </div>
                  </dl>
                ) : null}
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            {!pendingCardBooking ? (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {[
                    {
                      id: 'PayAtHotel',
                      title: 'Pay at Hotel',
                      desc: 'Confirm booking with pay-at-arrival guarantee.',
                      icon: Hotel,
                    },
                    {
                      id: 'Cash',
                      title: 'Cash (Staff Recorded)',
                      desc: 'Collect cash deposit or full payment now.',
                      icon: Banknote,
                    },
                    {
                      id: 'Card',
                      title: 'Virtual Card Terminal',
                      desc: 'Process card payment via the virtual terminal.',
                      icon: CreditCard,
                    },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const active = paymentMethod === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`wizard-pay-method-${opt.id}`}
                        onClick={() => setPaymentMethod(opt.id)}
                        className={cn(
                          'flex flex-col items-start gap-2 rounded-[var(--radius-card)] border p-4 text-left transition-colors',
                          active
                            ? 'border-gold bg-gold/10'
                            : 'border-line bg-white hover:border-gold/60'
                        )}
                      >
                        <Icon className="h-5 w-5 text-gold" strokeWidth={1.5} />
                        <p className="font-medium text-ink">{opt.title}</p>
                        <p className="text-xs text-slate">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>

                {(paymentMethod === 'Cash' || paymentMethod === 'Card') && quoteSummary && (
                  <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-control)] border border-line bg-white p-3.5 text-sm">
                    <span className="font-medium text-ink">Amount to collect:</span>
                    <button
                      type="button"
                      onClick={() => setPaymentSchedule('deposit')}
                      className={cn(
                        'rounded-[var(--radius-control)] border px-3 py-1.5 text-xs font-medium',
                        paymentSchedule === 'deposit'
                          ? 'border-gold bg-navy text-ivory'
                          : 'border-line bg-ivory text-ink'
                      )}
                    >
                      Deposit (
                      {formatMoney(
                        quoteSummary.depositDueMinor || quoteSummary.grandTotalMinor,
                        currency
                      )}
                      )
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentSchedule('full')}
                      className={cn(
                        'rounded-[var(--radius-control)] border px-3 py-1.5 text-xs font-medium',
                        paymentSchedule === 'full'
                          ? 'border-gold bg-navy text-ivory'
                          : 'border-line bg-ivory text-ink'
                      )}
                    >
                      Full Stay ({formatMoney(quoteSummary.grandTotalMinor, currency)})
                    </button>
                  </div>
                )}

                {quoteSummary && (
                  <div className="flex items-center justify-between rounded-[var(--radius-card)] border border-line bg-white px-4 py-3 text-sm">
                    <span className="text-slate">
                      {selectedGuest?.firstName} {selectedGuest?.lastName} · {nights} night
                      {nights === 1 ? '' : 's'}
                      {(isGroup || lines.length > 1) && (
                        <span className="ml-2 inline-flex items-center gap-1 font-medium text-ink">
                          <Users className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                          Group
                        </span>
                      )}
                    </span>
                    <strong className="tabular-nums text-base text-ink">
                      Total {formatMoney(quoteSummary.grandTotalMinor, currency)}
                    </strong>
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-[var(--radius-control)] border border-success/40 bg-success/10 px-4 py-2.5 text-sm text-ink">
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-success" strokeWidth={1.5} />
                    Hold placed: <strong>{pendingCardBooking.reference}</strong>
                  </span>
                  <span className="text-xs text-slate">Authorise card below to confirm</span>
                </div>
                <DummyCardPayment
                  bookingId={pendingCardBooking._id}
                  amountMinor={cardChargeMinor}
                  currency={currency}
                  mode={paymentSchedule}
                  defaultName={`${contact.firstName} ${contact.lastName}`.trim()}
                  defaultEmail={contact.email}
                  holdExpiresAt={pendingCardBooking.holdExpiresAt}
                  onCreateIntent={(payload) => reservationsApi.createPaymentIntent(payload)}
                  onConfirmIntent={(intentId, payload) =>
                    reservationsApi.confirmPaymentIntent(intentId, payload)
                  }
                  onSuccess={(res) => {
                    toast.success(
                      `Card payment authorised & ${pendingCardBooking.reference} confirmed`
                    );
                    finishWizard(res?.booking || pendingCardBooking);
                  }}
                />
              </div>
            )}
          </div>
        )}

        {!pendingCardBooking && (
          <div className="flex items-center justify-between border-t border-line pt-4">
            <Button
              type="button"
              variant="secondary"
              onClick={() => (step === 0 ? onClose?.() : setStep((s) => s - 1))}
            >
              {step === 0 ? 'Cancel' : 'Back'}
            </Button>

            {step < WIZARD_STEPS.length - 1 ? (
              <Button type="button" onClick={validateStepAndAdvance} data-testid="wizard-next-btn">
                Continue
              </Button>
            ) : (
              <Button
                type="button"
                loading={submitting}
                disabled={quoting || Boolean(quoteError)}
                onClick={handleSubmitBooking}
                data-testid="wizard-submit-btn"
              >
                {paymentMethod === 'Card'
                  ? 'Hold & Open Card Terminal'
                  : paymentMethod === 'Cash'
                    ? 'Record Cash & Confirm'
                    : 'Confirm Pay at Hotel'}
              </Button>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
