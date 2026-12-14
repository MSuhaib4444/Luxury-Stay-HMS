import { useEffect, useState } from 'react';
import { CheckCircle2, FileCheck2, ShieldCheck, Upload } from 'lucide-react';
import {
  Badge,
  Button,
  Checkbox,
  Input,
  Modal,
  Select,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { portalApi } from '../api/portalApi.js';

const ID_TYPE_OPTIONS = [
  { value: 'Passport', label: 'Passport' },
  { value: 'NationalID', label: 'National ID' },
  { value: 'DriversLicense', label: "Driver's License" },
  { value: 'Other', label: 'Other Government ID' },
];

const BED_OPTIONS = [
  { value: '', label: 'Property recommendation' },
  { value: 'King', label: 'King Bed' },
  { value: 'Queen', label: 'Queen Bed' },
  { value: 'Twin', label: 'Two Twin Beds' },
];

const FLOOR_OPTIONS = [
  { value: '', label: 'No preference' },
  { value: 'High', label: 'High Floor (Quiet Panorama)' },
  { value: 'Mid', label: 'Mid Floor' },
  { value: 'Low', label: 'Lower Floor (Swift Elevator Access)' },
];

const EMPTY_PREFS = {};

const PILLOW_OPTIONS = [
  { value: '', label: 'Standard Down & Feather' },
  { value: 'Feather', label: 'Soft Down Feather' },
  { value: 'Hypoallergenic', label: 'Hypoallergenic Fibre' },
  { value: 'MemoryFoam', label: 'Ergonomic Contour' },
];

export function PreCheckInModal({
  open,
  booking,
  defaultPreferences = EMPTY_PREFS,
  onClose,
  onCompleted,
}) {
  const [estimatedArrivalTime, setEstimatedArrivalTime] = useState('15:00');
  const [bedType, setBedType] = useState('');
  const [floorPreference, setFloorPreference] = useState('');
  const [pillowType, setPillowType] = useState('');
  const [quietRoom, setQuietRoom] = useState(false);
  const [dietary, setDietary] = useState('');
  const [notes, setNotes] = useState('');

  const [idType, setIdType] = useState('Passport');
  const [idNumber, setIdNumber] = useState('');
  const [idCountry, setIdCountry] = useState('');
  const [idExpiryDate, setIdExpiryDate] = useState('');
  const [documentUrl, setDocumentUrl] = useState('');
  const [documentName, setDocumentName] = useState('');
  const [uploading, setUploading] = useState(false);

  const [registrationAcknowledged, setRegistrationAcknowledged] = useState(false);
  const [signedName, setSignedName] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !booking) return;
    const pre = booking.preCheckIn || {};
    const prefs = pre.preferences || defaultPreferences || {};
    setEstimatedArrivalTime(pre.estimatedArrivalTime || '15:00');
    setBedType(prefs.bedType || defaultPreferences.bedType || '');
    setFloorPreference(prefs.floorPreference || defaultPreferences.floorPreference || '');
    setPillowType(prefs.pillowType || defaultPreferences.pillowType || '');
    setQuietRoom(Boolean(prefs.quietRoom ?? defaultPreferences.quietRoom));
    setDietary(prefs.dietary || defaultPreferences.dietary || '');
    setNotes(prefs.notes || booking.specialRequests || '');

    setIdType(pre.idDocument?.type || 'Passport');
    setIdNumber('');
    setIdCountry(pre.idDocument?.country || '');
    setIdExpiryDate(
      pre.idDocument?.expiryDate ? String(pre.idDocument.expiryDate).slice(0, 10) : ''
    );
    setDocumentUrl(pre.idDocument?.documentUrl || '');
    setDocumentName(pre.idDocument?.documentUrl ? 'Document attached' : '');
    setRegistrationAcknowledged(Boolean(pre.registrationAcknowledged));
    setSignedName(
      pre.signedName ||
        `${booking.contact?.firstName || ''} ${booking.contact?.lastName || ''}`.trim()
    );
    setError('');
  }, [open, booking, defaultPreferences]);

  if (!booking) return null;

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const res = await portalApi.uploadPreCheckInDoc(file);
      setDocumentUrl(res.url);
      setDocumentName(res.originalName || file.name);
      toast.success('ID document uploaded securely');
    } catch (err) {
      setError(err?.response?.data?.message || 'Unable to upload ID document');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(estimatedArrivalTime)) {
      setError('Please enter an estimated arrival time (HH:MM).');
      return;
    }
    if (!idNumber.trim() || idNumber.trim().length < 4) {
      setError('Please enter your identification or passport number (minimum 4 characters).');
      return;
    }
    if (!registrationAcknowledged || signedName.trim().length < 2) {
      setError(
        'Please accept the registration acknowledgement and enter your full signature name.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await portalApi.submitPreCheckIn(booking._id, {
        estimatedArrivalTime,
        preferences: {
          bedType,
          floorPreference,
          pillowType,
          quietRoom,
          dietary,
          notes,
        },
        idType,
        idNumber: idNumber.trim(),
        idCountry: idCountry.trim(),
        idExpiryDate,
        documentUrl,
        registrationAcknowledged: true,
        signedName: signedName.trim(),
      });
      toast.success('Digital pre-check-in saved — your arrival card awaits at reception');
      onCompleted?.(result);
      onClose?.();
    } catch (err) {
      setError(err?.response?.data?.message || 'Unable to complete digital pre-check-in');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Digital Pre-Check-In"
      subtitle={`${booking.reference} · ${booking.branch?.name || 'LuxuryStay Property'}`}
      size="lg"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5" data-testid="pre-checkin-form">
        {booking.preCheckIn?.status === 'Ready' && (
          <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-success/40 bg-success/10 px-3.5 py-2.5 text-xs text-success">
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            Your pre-check-in is already marked ready for reception. Submitting again updates your
            arrival details.
          </div>
        )}

        {error && (
          <div
            role="alert"
            data-testid="pre-checkin-error"
            className="rounded-[var(--radius-control)] border border-danger/40 bg-danger/10 p-3 text-sm text-danger"
          >
            {error}
          </div>
        )}

        <div className="space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gold">
            Arrival & Suite Preferences
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Estimated Arrival Time"
              type="time"
              required
              value={estimatedArrivalTime}
              onChange={(e) => setEstimatedArrivalTime(e.target.value)}
              data-testid="precheckin-eta"
            />
            <Select
              label="Bed Configuration"
              value={bedType}
              onChange={(e) => setBedType(e.target.value)}
              options={BED_OPTIONS}
              data-testid="precheckin-bed"
            />
            <Select
              label="Floor Preference"
              value={floorPreference}
              onChange={(e) => setFloorPreference(e.target.value)}
              options={FLOOR_OPTIONS}
            />
            <Select
              label="Pillow Selection"
              value={pillowType}
              onChange={(e) => setPillowType(e.target.value)}
              options={PILLOW_OPTIONS}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Dietary Requirements"
              placeholder="e.g. Vegetarian, nut-free"
              value={dietary}
              onChange={(e) => setDietary(e.target.value)}
            />
            <div className="flex items-end pb-1.5">
              <Checkbox
                label="Prioritise quiet sanctuary room away from lifts"
                checked={quietRoom}
                onChange={(e) => setQuietRoom(e.target.checked)}
              />
            </div>
          </div>
          <Textarea
            label="Arrival Requests or Occasion Note"
            rows={2}
            placeholder="Share champagne timing, airport greeting details, or pillow preferences..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="space-y-3 border-t border-line pt-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gold">
              Identity Verification (Encrypted & Masked)
            </p>
            <Badge variant="outline" className="text-[11px]">
              <ShieldCheck className="mr-1 h-3 w-3 text-success" strokeWidth={1.5} />
              Masked for privacy
            </Badge>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Document Type"
              required
              value={idType}
              onChange={(e) => setIdType(e.target.value)}
              options={ID_TYPE_OPTIONS}
              data-testid="precheckin-id-type"
            />
            <Input
              label="Passport / ID Number"
              required
              placeholder="e.g. AB9482710"
              value={idNumber}
              onChange={(e) => setIdNumber(e.target.value)}
              data-testid="precheckin-id-number"
            />
            <Input
              label="Issuing Country"
              placeholder="e.g. United Kingdom"
              value={idCountry}
              onChange={(e) => setIdCountry(e.target.value)}
            />
            <Input
              label="Expiry Date"
              type="date"
              value={idExpiryDate}
              onChange={(e) => setIdExpiryDate(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-dashed border-line bg-ivory/70 p-3">
            <div className="flex items-center gap-2 text-xs text-slate">
              <FileCheck2 className="h-4 w-4 text-gold" strokeWidth={1.5} />
              <span>
                {documentName
                  ? `Attached: ${documentName}`
                  : 'Optional: upload passport or photo ID scan (JPEG, PNG, PDF)'}
              </span>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-white px-3 py-1.5 text-xs font-medium text-ink transition hover:border-gold">
              <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
              {uploading ? 'Uploading...' : documentUrl ? 'Replace File' : 'Upload Scan'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="sr-only"
                onChange={handleFileChange}
                disabled={uploading}
                data-testid="precheckin-id-upload"
              />
            </label>
          </div>
        </div>

        <div className="space-y-3 rounded-[var(--radius-card)] border border-line bg-sand/40 p-4">
          <p className="text-xs leading-relaxed text-slate">
            I confirm the stay dates, hotel house rules, non-smoking policy, and authorise{' '}
            <span className="font-medium text-ink">
              {booking.branch?.name || 'LuxuryStay Hospitality'}
            </span>{' '}
            to verify my identification upon key collection.
          </p>
          <Checkbox
            label="I acknowledge and sign the digital guest registration card"
            checked={registrationAcknowledged}
            onChange={(e) => setRegistrationAcknowledged(e.target.checked)}
            data-testid="precheckin-ack-checkbox"
          />
          <Input
            label="Full Signature Name"
            required
            placeholder="Type your full name as signature"
            value={signedName}
            onChange={(e) => setSignedName(e.target.value)}
            data-testid="precheckin-signature"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={submitting}
            disabled={uploading}
            data-testid="precheckin-submit"
          >
            Complete Pre-Check-In
          </Button>
        </div>
      </form>
    </Modal>
  );
}
