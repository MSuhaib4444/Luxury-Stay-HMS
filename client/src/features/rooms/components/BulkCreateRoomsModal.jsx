import { useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Input,
  Modal,
  Select,
  Stepper,
  Switch,
  toast,
} from '../../../shared/components/index.js';
import { roomsApi } from '../api/roomsApi.js';

export function BulkCreateRoomsModal({ open, onClose, branchId, roomTypes = [], onCreated }) {
  const [step, setStep] = useState(0);
  const [roomType, setRoomType] = useState(roomTypes[0]?._id || '');
  const [floor, setFloor] = useState('3');
  const [startNumber, setStartNumber] = useState('301');
  const [endNumber, setEndNumber] = useState('310');
  const [prefix, setPrefix] = useState('');
  const [wing, setWing] = useState('');
  const [featuresText, setFeaturesText] = useState('');
  const [isAccessible, setIsAccessible] = useState(false);
  const [isSmoking, setIsSmoking] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const selectedType = roomTypes.find((rt) => String(rt._id) === String(roomType)) || roomTypes[0];

  const previewNumbers = useMemo(() => {
    const start = Number.parseInt(startNumber, 10);
    const end = Number.parseInt(endNumber, 10);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return [];
    const count = end - start + 1;
    if (count > 200) return [];
    const list = [];
    for (let n = start; n <= end; n += 1) {
      list.push(`${prefix.trim()}${n}`);
    }
    return list;
  }, [endNumber, prefix, startNumber]);

  const rangeError = useMemo(() => {
    const start = Number.parseInt(startNumber, 10);
    const end = Number.parseInt(endNumber, 10);
    if (!Number.isFinite(start) || !Number.isFinite(end))
      return 'Enter valid start and end numbers';
    if (end < start) return 'End number must be greater than or equal to start number';
    if (end - start + 1 > 200) return 'Maximum 200 rooms per batch';
    return null;
  }, [endNumber, startNumber]);

  const handleNext = () => {
    const effectiveType = roomType || roomTypes[0]?._id;
    if (!effectiveType) {
      toast.error('Create a room category first before bulk creating rooms');
      return;
    }
    if (rangeError) {
      toast.error(rangeError);
      return;
    }
    setStep(1);
  };

  const handleConfirm = async () => {
    const effectiveType = roomType || roomTypes[0]?._id;
    setSubmitting(true);
    try {
      const features = featuresText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await roomsApi.bulkCreateRooms({
        branch: branchId || undefined,
        roomType: String(effectiveType),
        floor: Number(floor),
        startNumber: Number(startNumber),
        endNumber: Number(endNumber),
        prefix: prefix.trim(),
        wing: wing.trim(),
        features,
        isAccessible,
        isSmoking,
      });
      toast.success(`Created ${res.createdCount} room(s) on Floor ${floor}`);
      setStep(0);
      onCreated?.();
      onClose?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to bulk create rooms');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        setStep(0);
        onClose?.();
      }}
      title="Bulk Create Rooms"
      subtitle="Generate sequential room numbers on a floor with live preview."
      size="lg"
    >
      <div className="space-y-5">
        <Stepper steps={['Range & Attributes', 'Preview Numbers']} currentStep={step} />

        {step === 0 ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select
                label="Room Category"
                required
                value={roomType || roomTypes[0]?._id || ''}
                onChange={(e) => setRoomType(e.target.value)}
                options={roomTypes.map((rt) => ({
                  value: String(rt._id),
                  label: `${rt.name} (${rt.code})`,
                }))}
              />
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Floor"
                  type="number"
                  required
                  value={floor}
                  onChange={(e) => setFloor(e.target.value)}
                />
                <Input
                  label="Wing (optional)"
                  placeholder="East Wing"
                  value={wing}
                  onChange={(e) => setWing(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Input
                label="Start Number"
                type="number"
                min="1"
                required
                value={startNumber}
                onChange={(e) => setStartNumber(e.target.value)}
              />
              <Input
                label="End Number"
                type="number"
                min="1"
                required
                error={rangeError || undefined}
                value={endNumber}
                onChange={(e) => setEndNumber(e.target.value)}
              />
              <Input
                label="Prefix (optional)"
                placeholder="e.g. W-"
                value={prefix}
                onChange={(e) => setPrefix(e.target.value)}
              />
            </div>

            <Input
              label="Room Features (comma-separated)"
              placeholder="Balcony, Corner View, Espresso Bar"
              value={featuresText}
              onChange={(e) => setFeaturesText(e.target.value)}
            />

            <div className="flex flex-wrap gap-6 pt-1">
              <Switch
                label="Wheelchair accessible"
                checked={isAccessible}
                onChange={setIsAccessible}
              />
              <Switch label="Smoking permitted" checked={isSmoking} onChange={setIsSmoking} />
            </div>

            <div className="rounded-[var(--radius-control)] border border-line bg-ivory p-3">
              <p className="text-xs font-medium uppercase tracking-wider text-muted">
                Quick Preview ({previewNumbers.length} room{previewNumbers.length === 1 ? '' : 's'})
              </p>
              <div
                className="mt-2 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto"
                data-testid="bulk-preview-numbers"
              >
                {previewNumbers.slice(0, 40).map((num) => (
                  <Badge key={num} variant="neutral">
                    {num}
                  </Badge>
                ))}
                {previewNumbers.length > 40 && (
                  <Badge variant="gold">+{previewNumbers.length - 40} more</Badge>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button
                onClick={handleNext}
                disabled={Boolean(rangeError) || previewNumbers.length === 0}
                data-testid="bulk-next-btn"
              >
                Review {previewNumbers.length} Room(s)
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-[var(--radius-card)] border border-line bg-ivory p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-serif text-xl font-medium text-ink">
                    Floor {floor} {wing ? `• ${wing}` : ''}
                  </p>
                  <p className="text-sm text-slate">
                    Category: <span className="font-medium text-ink">{selectedType?.name}</span>
                  </p>
                </div>
                <Badge variant="gold">{previewNumbers.length} Rooms Ready to Create</Badge>
              </div>

              <div className="mt-4 grid max-h-56 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-6 md:grid-cols-8">
                {previewNumbers.map((num) => (
                  <div
                    key={num}
                    className="tabular-nums rounded-[var(--radius-control)] border border-line bg-white px-2.5 py-1.5 text-center text-xs font-semibold text-ink"
                  >
                    {num}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-between gap-3 pt-2">
              <Button variant="secondary" onClick={() => setStep(0)} disabled={submitting}>
                Back
              </Button>
              <Button onClick={handleConfirm} loading={submitting} data-testid="bulk-confirm-btn">
                Create {previewNumbers.length} Room(s)
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
