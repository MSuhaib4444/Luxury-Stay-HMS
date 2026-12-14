import { useState } from 'react';
import { Button, Input, Modal, Select, Textarea, toast } from '../../../shared/components/index.js';
import { servicesApi } from '../api/servicesApi.js';

export function StaffCreateRequestModal({
  open,
  onClose,
  bookings = [],
  rooms = [],
  catalog = [],
  onCreated,
}) {
  const [form, setForm] = useState({
    bookingId: '',
    roomId: '',
    catalogItemId: '',
    quantity: 1,
    category: 'RoomService',
    summary: '',
    notes: '',
    preferredTime: '',
    flightNumber: '',
    vehicleType: 'Mercedes S-Class',
    dropoffLocation: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const selectedCat = catalog.find((c) => c._id === form.catalogItemId);
  const effectiveCategory = selectedCat?.category || form.category;
  const isTransport = effectiveCategory === 'Transport';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.bookingId && !form.roomId) {
      toast.error('Select a guest stay or an occupied room');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        ...(form.bookingId ? { bookingId: form.bookingId } : {}),
        ...(form.roomId ? { roomId: form.roomId } : {}),
        category: effectiveCategory,
        ...(form.catalogItemId
          ? {
              items: [
                {
                  catalogItemId: form.catalogItemId,
                  quantity: Number(form.quantity || 1),
                },
              ],
            }
          : {
              summary: form.summary || `${effectiveCategory} Service`,
            }),
        notes: form.notes,
        ...(form.preferredTime
          ? { preferredTime: new Date(form.preferredTime).toISOString() }
          : {}),
        ...(isTransport
          ? {
              transportDetails: {
                flightNumber: form.flightNumber,
                vehicleType: form.vehicleType,
                dropoffLocation: form.dropoffLocation,
              },
            }
          : {}),
      };

      const created = await servicesApi.createRequest(payload);
      toast.success(`Request ${created.requestNumber} dispatched to ${created.department}`);
      setForm({
        bookingId: '',
        roomId: '',
        catalogItemId: '',
        quantity: 1,
        category: 'RoomService',
        summary: '',
        notes: '',
        preferredTime: '',
        flightNumber: '',
        vehicleType: 'Mercedes S-Class',
        dropoffLocation: '',
      });
      await onCreated?.(created);
      onClose?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to create service request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Create Guest Service Order" size="lg">
      <form onSubmit={handleSubmit} className="space-y-4" data-testid="staff-service-modal">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            label="Reservation (optional if selecting room)"
            placeholder="Pick reservation..."
            value={form.bookingId}
            onChange={(e) => setForm((f) => ({ ...f, bookingId: e.target.value }))}
            options={bookings.map((b) => ({
              value: b._id,
              label: `${b.reference} — ${b.guest ? `${b.guest.firstName} ${b.guest.lastName}` : 'Guest'} (${b.status})`,
            }))}
            data-testid="svc-modal-booking"
          />
          <Select
            label="Occupied Room (optional if booking picked)"
            placeholder="Pick occupied room..."
            value={form.roomId}
            onChange={(e) => setForm((f) => ({ ...f, roomId: e.target.value }))}
            options={rooms
              .filter((r) => r.status === 'Occupied' || rooms.length <= 15)
              .map((r) => ({
                value: r._id,
                label: `Room ${r.roomNumber} (${r.status})`,
              }))}
            data-testid="svc-modal-room"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Select
              label="Catalogue Item (optional for custom request)"
              placeholder="Choose menu / service item..."
              value={form.catalogItemId}
              onChange={(e) => setForm((f) => ({ ...f, catalogItemId: e.target.value }))}
              options={catalog.map((c) => ({
                value: c._id,
                label: `${c.name} ($${(c.priceMinor / 100).toFixed(2)}) — ${c.category}`,
              }))}
              data-testid="svc-modal-catalog"
            />
          </div>
          <Input
            label="Quantity"
            type="number"
            min="1"
            value={form.quantity}
            onChange={(e) => setForm((f) => ({ ...f, quantity: Number(e.target.value) }))}
            data-testid="svc-modal-qty"
          />
        </div>

        {!form.catalogItemId && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Service Category"
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              options={[
                'RoomService',
                'InRoomDining',
                'Laundry',
                'Spa',
                'Transport',
                'Amenities',
                'TableReservation',
                'Concierge',
              ].map((c) => ({ value: c, label: c }))}
            />
            <Input
              label="Complimentary Item / Summary"
              placeholder="e.g. Extra Feather Pillows"
              value={form.summary}
              onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))}
            />
          </div>
        )}

        {isTransport && (
          <div className="grid grid-cols-1 gap-3 rounded border border-line bg-ivory p-3 sm:grid-cols-3">
            <Input
              label="Flight Number"
              placeholder="e.g. LX 2814"
              value={form.flightNumber}
              onChange={(e) => setForm((f) => ({ ...f, flightNumber: e.target.value }))}
            />
            <Input
              label="Vehicle"
              value={form.vehicleType}
              onChange={(e) => setForm((f) => ({ ...f, vehicleType: e.target.value }))}
            />
            <Input
              label="Dropoff / Pickup"
              placeholder="e.g. GVA Terminal 1"
              value={form.dropoffLocation}
              onChange={(e) => setForm((f) => ({ ...f, dropoffLocation: e.target.value }))}
            />
          </div>
        )}

        <Input
          label="Preferred Time (optional)"
          type="datetime-local"
          value={form.preferredTime}
          onChange={(e) => setForm((f) => ({ ...f, preferredTime: e.target.value }))}
        />

        <Textarea
          label="Notes / Guest Instructions"
          rows={2}
          value={form.notes}
          onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
        />

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting} data-testid="svc-modal-submit">
            Submit Order
          </Button>
        </div>
      </form>
    </Modal>
  );
}
