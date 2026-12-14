import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BedDouble, CheckCircle2, KeyRound, Search } from 'lucide-react';
import {
  Button,
  DummyCardPayment,
  Input,
  Modal,
  Select,
  StatusPill,
  toast,
} from '../../../shared/components/index.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { frontDeskApi } from '../api/frontDeskApi.js';

function addDaysIso(iso, days) {
  const dt = new Date(`${String(iso).slice(0, 10)}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function WalkInCheckInModal({ open, branchId, currency = 'USD', onClose, onCompleted }) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [checkOut, setCheckOut] = useState(() => addDaysIso(todayIso, 1));
  const [roomTypeId, setRoomTypeId] = useState('');
  const [ratePlanId, setRatePlanId] = useState('');
  const [selectedRoomIds, setSelectedRoomIds] = useState([]);
  const adults = 2;

  const [guestSearch, setGuestSearch] = useState('');
  const [guestResults, setGuestResults] = useState([]);
  const [selectedGuestId, setSelectedGuestId] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  const [idType, setIdType] = useState('Passport');
  const [idNumber, setIdNumber] = useState('');
  const [keysIssuedCount, setKeysIssuedCount] = useState(2);
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [cashPaidDollars, setCashPaidDollars] = useState('0');
  const [cardResult, setCardResult] = useState(null);
  const [quote, setQuote] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setCheckOut(addDaysIso(todayIso, 1));
      setSelectedRoomIds([]);
      setSelectedGuestId('');
      setFirstName('');
      setLastName('');
      setPhone('');
      setEmail('');
      setIdNumber('');
      setPaymentMethod('Cash');
      setCardResult(null);
      setErrorMsg('');
    }
  }, [open, todayIso]);

  const { data: roomTypesData } = useQuery({
    queryKey: ['front-desk-walkin-rt', branchId],
    queryFn: () => frontDeskApi.listBranchRoomTypes({ branchId }),
    enabled: Boolean(open && branchId),
  });
  const { data: ratePlansData } = useQuery({
    queryKey: ['front-desk-walkin-rp', branchId],
    queryFn: () => frontDeskApi.listRatePlans({ branchId }),
    enabled: Boolean(open && branchId),
  });
  const { data: roomsData } = useQuery({
    queryKey: ['front-desk-rooms', branchId],
    queryFn: () => frontDeskApi.listBranchRooms({ branchId }),
    enabled: Boolean(open && branchId),
  });

  const roomTypes = useMemo(() => roomTypesData?.items || [], [roomTypesData]);
  const ratePlans = useMemo(() => ratePlansData?.items || [], [ratePlansData]);
  const rooms = roomsData?.items || [];

  useEffect(() => {
    if (open && roomTypes.length && !roomTypeId) {
      setRoomTypeId(roomTypes[0]._id);
    }
  }, [open, roomTypes, roomTypeId]);

  useEffect(() => {
    if (open && ratePlans.length && !ratePlanId) {
      const def = ratePlans.find((rp) => rp.isDefault) || ratePlans[0];
      setRatePlanId(def?._id || '');
    }
  }, [open, ratePlans, ratePlanId]);

  useEffect(() => {
    if (!open || !branchId || !roomTypeId || !checkOut || checkOut <= todayIso) return;
    let active = true;
    frontDeskApi
      .quoteStay({
        branchId,
        roomTypeId,
        ratePlanId: ratePlanId || null,
        checkIn: todayIso,
        checkOut,
        adults: Number(adults || 2),
        children: 0,
        quantity: Math.max(1, selectedRoomIds.length || 1),
      })
      .then((q) => {
        if (active) {
          setQuote(q);
          setCashPaidDollars(((q?.totals?.grandTotalMinor || 0) / 100).toFixed(2));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, branchId, roomTypeId, ratePlanId, checkOut, adults, selectedRoomIds.length, todayIso]);

  const matchingRooms = rooms.filter(
    (r) => String(r.roomType?._id || r.roomType) === String(roomTypeId)
  );

  const handleGuestSearch = async () => {
    if (!guestSearch.trim()) return;
    try {
      const res = await frontDeskApi.searchGuests(guestSearch.trim());
      setGuestResults(res.items || []);
    } catch {
      toast.error('Guest search failed');
    }
  };

  const handlePickGuest = (g) => {
    setSelectedGuestId(g._id);
    setFirstName(g.firstName || '');
    setLastName(g.lastName || '');
    setPhone(g.phone || '');
    setEmail(g.email || '');
    setGuestResults([]);
  };

  const handleSubmit = async () => {
    setErrorMsg('');
    if (selectedRoomIds.length === 0) {
      setErrorMsg('Select at least one Ready or Available room.');
      return;
    }
    if (!selectedGuestId && (!firstName.trim() || !lastName.trim() || !phone.trim())) {
      setErrorMsg('Provide guest first name, last name, and phone number.');
      return;
    }
    if (!idNumber.trim() || idNumber.trim().length < 3) {
      setErrorMsg('Identity document number is required for walk-in check-in.');
      return;
    }
    if (paymentMethod === 'Card' && !cardResult?.intent?._id) {
      setErrorMsg('Complete the simulated card authorisation first.');
      return;
    }

    const cashMinor =
      paymentMethod === 'Cash'
        ? Math.max(0, Math.round((Number.parseFloat(cashPaidDollars || '0') || 0) * 100))
        : 0;

    setSubmitting(true);
    try {
      const res = await frontDeskApi.walkInCheckIn({
        branchId,
        guestId: selectedGuestId || undefined,
        guest: selectedGuestId
          ? undefined
          : {
              firstName: firstName.trim(),
              lastName: lastName.trim(),
              phone: phone.trim(),
              email: email.trim(),
            },
        roomTypeId,
        ratePlanId: ratePlanId || null,
        roomIds: selectedRoomIds,
        checkIn: todayIso,
        checkOut,
        adults: Number(adults || 2),
        children: 0,
        idDocument: {
          type: idType,
          number: idNumber.trim(),
        },
        keysIssuedCount: Number(keysIssuedCount || 1),
        paymentMethod,
        cashPaidMinor: cashMinor,
        preauthIntentId: cardResult?.intent?._id || null,
      });
      toast.success(`Walk-in ${res.booking?.reference} checked in cleanly.`);
      onCompleted?.(res);
      onClose?.();
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || 'Unable to process walk-in check-in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Walk-In Guest Check-In"
      subtitle="Creates reservation, opens folio, and checks guest into a Ready or Available room"
      size="xl"
    >
      <div className="space-y-4" data-testid="walkin-modal">
        {errorMsg && (
          <div
            role="alert"
            className="rounded-[var(--radius-control)] border border-danger/40 bg-danger/10 p-3 text-sm text-danger"
          >
            {errorMsg}
          </div>
        )}

        <div className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-4">
          <div className="flex flex-wrap gap-2">
            <Input
              placeholder="Search existing guest by name, email, or phone"
              value={guestSearch}
              onChange={(e) => setGuestSearch(e.target.value)}
              className="flex-1"
            />
            <Button
              type="button"
              variant="secondary"
              leftIcon={<Search className="h-4 w-4" strokeWidth={1.5} />}
              onClick={handleGuestSearch}
            >
              Find Guest
            </Button>
          </div>
          {guestResults.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {guestResults.map((g) => (
                <button
                  key={g._id}
                  type="button"
                  onClick={() => handlePickGuest(g)}
                  className="rounded border border-gold/50 bg-ivory px-2.5 py-1 text-xs font-medium text-ink hover:bg-gold/15"
                >
                  {g.firstName} {g.lastName} · {g.email || g.phone}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <Input
              label="First Name"
              required
              disabled={Boolean(selectedGuestId)}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              data-testid="walkin-first-name"
            />
            <Input
              label="Last Name"
              required
              disabled={Boolean(selectedGuestId)}
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              data-testid="walkin-last-name"
            />
            <Input
              label="Phone"
              required
              disabled={Boolean(selectedGuestId)}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              data-testid="walkin-phone"
            />
            <Input
              label="Email (optional)"
              disabled={Boolean(selectedGuestId)}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              data-testid="walkin-email"
            />
          </div>
          {selectedGuestId && (
            <button
              type="button"
              className="text-xs font-medium text-gold underline"
              onClick={() => {
                setSelectedGuestId('');
                setFirstName('');
                setLastName('');
                setPhone('');
                setEmail('');
              }}
            >
              Clear matched guest and enter new guest
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <Input label="Check-In" value={todayIso} disabled />
          <Input
            label="Check-Out"
            type="date"
            min={addDaysIso(todayIso, 1)}
            value={checkOut}
            onChange={(e) => setCheckOut(e.target.value)}
            data-testid="walkin-checkout"
          />
          <Select
            label="Room Category"
            value={roomTypeId}
            onChange={(e) => {
              setRoomTypeId(e.target.value);
              setSelectedRoomIds([]);
            }}
            options={roomTypes.map((rt) => ({ value: rt._id, label: rt.name }))}
            data-testid="walkin-roomtype"
          />
          <Select
            label="Rate Plan"
            value={ratePlanId}
            onChange={(e) => setRatePlanId(e.target.value)}
            options={ratePlans.map((rp) => ({ value: rp._id, label: rp.name }))}
          />
        </div>

        <div className="rounded-[var(--radius-card)] border border-line bg-white p-3.5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
            Select Ready or Available Room(s)
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {matchingRooms.map((r) => {
              const ready = ['Ready', 'Available'].includes(r.status);
              const picked = selectedRoomIds.includes(r._id);
              return (
                <button
                  key={r._id}
                  type="button"
                  disabled={!ready}
                  data-testid={`walkin-room-${r.roomNumber}`}
                  onClick={() =>
                    setSelectedRoomIds((prev) =>
                      prev.includes(r._id) ? prev.filter((x) => x !== r._id) : [...prev, r._id]
                    )
                  }
                  className={`flex items-center justify-between rounded-[var(--radius-control)] border px-3 py-2 text-xs ${
                    picked
                      ? 'border-gold bg-gold/15 font-semibold text-ink'
                      : ready
                        ? 'border-line bg-ivory text-ink hover:border-gold'
                        : 'cursor-not-allowed border-line/60 bg-sand/40 text-muted opacity-60'
                  }`}
                >
                  <span className="inline-flex items-center gap-1">
                    <BedDouble className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} />
                    {r.roomNumber}
                  </span>
                  <StatusPill status={r.status} />
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <Select
            label="ID Type"
            value={idType}
            onChange={(e) => setIdType(e.target.value)}
            options={[
              { value: 'Passport', label: 'Passport' },
              { value: 'NationalID', label: 'National ID' },
              { value: 'DriversLicense', label: "Driver's License" },
              { value: 'Other', label: 'Other' },
            ]}
          />
          <Input
            label="ID Number"
            required
            value={idNumber}
            onChange={(e) => setIdNumber(e.target.value)}
            data-testid="walkin-id-number"
          />
          <Input
            label="Keys Issued"
            type="number"
            min="1"
            value={keysIssuedCount}
            onChange={(e) => setKeysIssuedCount(e.target.value)}
          />
          <Select
            label="Payment Method"
            value={paymentMethod}
            onChange={(e) => {
              setPaymentMethod(e.target.value);
              setCardResult(null);
            }}
            data-testid="walkin-payment-method"
            options={[
              { value: 'Cash', label: 'Cash Collected' },
              { value: 'Card', label: 'Card Terminal' },
              { value: 'PayAtHotel', label: 'Pay at Check-Out' },
              { value: 'CorporateAccount', label: 'Corporate Account' },
            ]}
          />
        </div>

        {quote?.totals && (
          <div className="flex items-center justify-between rounded-[var(--radius-control)] border border-line bg-sand/50 px-4 py-2.5 text-sm">
            <span className="text-slate">Server-Calculated Walk-In Total</span>
            <strong className="tabular-nums text-ink">
              {formatMoney(quote.totals.grandTotalMinor, currency)}
            </strong>
          </div>
        )}

        {paymentMethod === 'Cash' && (
          <Input
            label={`Cash Amount Collected (${currency})`}
            type="number"
            min="0"
            step="0.01"
            value={cashPaidDollars}
            onChange={(e) => setCashPaidDollars(e.target.value)}
            data-testid="walkin-cash-input"
          />
        )}

        {paymentMethod === 'Card' &&
          (cardResult?.intent ? (
            <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-success/40 bg-success/10 p-3 text-sm text-ink">
              <CheckCircle2 className="h-4 w-4 text-success" strokeWidth={1.5} />
              <span>
                Card Authorised ({cardResult.intent.authCode}) —{' '}
                {formatMoney(cardResult.intent.amountMinor, currency)}
              </span>
            </div>
          ) : (
            <DummyCardPayment
              mode="preauth"
              amountMinor={quote?.totals?.grandTotalMinor || 15000}
              currency={currency}
              defaultName={`${firstName} ${lastName}`.trim() || 'Walk-In Guest'}
              defaultEmail={email || 'walkin@luxurystay.example'}
              submitLabel="Authorise Walk-In Card"
              onCreateIntent={({ idempotencyKey }) =>
                frontDeskApi.createWalkInPaymentIntent({
                  branchId,
                  roomTypeId,
                  ratePlanId: ratePlanId || null,
                  checkIn: todayIso,
                  checkOut,
                  adults: Number(adults || 2),
                  quantity: Math.max(1, selectedRoomIds.length || 1),
                  purpose: 'preauth',
                  idempotencyKey,
                })
              }
              onConfirmIntent={(intentId, payload) =>
                frontDeskApi.confirmPaymentIntent(intentId, payload)
              }
              onSuccess={(res) => setCardResult(res)}
            />
          ))}

        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            loading={submitting}
            leftIcon={<KeyRound className="h-4 w-4" strokeWidth={1.5} />}
            onClick={handleSubmit}
            data-testid="walkin-submit-btn"
          >
            Create &amp; Check In Walk-In
          </Button>
        </div>
      </div>
    </Modal>
  );
}
