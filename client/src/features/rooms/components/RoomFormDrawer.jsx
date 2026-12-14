import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import {
  Button,
  Drawer,
  Input,
  Select,
  Switch,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { cn } from '../../../shared/utils/cn.js';
import { roomsApi } from '../api/roomsApi.js';

export function RoomFormDrawer({
  open,
  onClose,
  branchId,
  editingRoom = null,
  roomTypes = [],
  allRooms = [],
  onSaved,
}) {
  const isEditing = Boolean(editingRoom);

  const [roomNumber, setRoomNumber] = useState('');
  const [roomType, setRoomType] = useState('');
  const [floor, setFloor] = useState('1');
  const [wing, setWing] = useState('');
  const [featuresText, setFeaturesText] = useState('');
  const [connectingRooms, setConnectingRooms] = useState([]);
  const [isAccessible, setIsAccessible] = useState(false);
  const [isSmoking, setIsSmoking] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingRoom) {
      setRoomNumber(editingRoom.roomNumber || '');
      setRoomType(String(editingRoom.roomType?._id || editingRoom.roomType || ''));
      setFloor(String(editingRoom.floor ?? 1));
      setWing(editingRoom.wing || '');
      setFeaturesText((editingRoom.features || []).join(', '));
      setConnectingRooms((editingRoom.connectingRooms || []).map((c) => String(c._id || c)));
      setIsAccessible(Boolean(editingRoom.isAccessible));
      setIsSmoking(Boolean(editingRoom.isSmoking));
      setIsActive(editingRoom.isActive !== false);
      setNotes(editingRoom.notes || '');
    } else {
      setRoomNumber('');
      setRoomType(String(roomTypes[0]?._id || ''));
      setFloor('1');
      setWing('');
      setFeaturesText('');
      setConnectingRooms([]);
      setIsAccessible(false);
      setIsSmoking(false);
      setIsActive(true);
      setNotes('');
    }
  }, [editingRoom, open, roomTypes]);

  const toggleConnecting = (targetId) => {
    const idStr = String(targetId);
    setConnectingRooms((prev) =>
      prev.includes(idStr) ? prev.filter((x) => x !== idStr) : [...prev, idStr]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const effectiveType = roomType || roomTypes[0]?._id;
    if (!effectiveType) {
      toast.error('Select a room category');
      return;
    }

    setSaving(true);
    try {
      const features = featuresText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const payload = {
        roomType: String(effectiveType),
        roomNumber: roomNumber.trim(),
        floor: Number(floor),
        wing: wing.trim(),
        features,
        connectingRooms,
        isAccessible,
        isSmoking,
        isActive,
        notes: notes.trim(),
      };

      if (isEditing) {
        await roomsApi.updateRoom(editingRoom._id, payload);
        toast.success(`Room ${payload.roomNumber} updated`);
      } else {
        await roomsApi.createRoom({
          ...payload,
          branch: branchId || undefined,
        });
        toast.success(`Room ${payload.roomNumber} created`);
      }

      onSaved?.();
      onClose?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to save room');
    } finally {
      setSaving(false);
    }
  };

  const candidateConnecting = allRooms.filter(
    (r) => !editingRoom || String(r._id) !== String(editingRoom._id)
  );

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEditing ? `Edit Room ${editingRoom.roomNumber}` : 'Add Physical Room'}
      subtitle="Configure floor location, accessibility, connecting doors, and operational notes."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="room-form-drawer"
            loading={saving}
            data-testid="save-room-btn"
          >
            {isEditing ? 'Save Changes' : 'Create Room'}
          </Button>
        </>
      }
    >
      <form id="room-form-drawer" onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Room Number"
            required
            placeholder="e.g. 304"
            value={roomNumber}
            onChange={(e) => setRoomNumber(e.target.value)}
          />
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
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Floor"
            type="number"
            required
            value={floor}
            onChange={(e) => setFloor(e.target.value)}
          />
          <Input
            label="Wing"
            placeholder="Lake Wing"
            value={wing}
            onChange={(e) => setWing(e.target.value)}
          />
        </div>

        <Input
          label="Features (comma-separated)"
          placeholder="Balcony, Fireplace, Corner Suite, DND"
          value={featuresText}
          onChange={(e) => setFeaturesText(e.target.value)}
        />

        {candidateConnecting.length > 0 && (
          <div className="space-y-1.5">
            <span className="text-sm font-medium text-ink">Connecting Rooms</span>
            <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-[var(--radius-control)] border border-line bg-ivory p-2.5">
              {candidateConnecting.map((r) => {
                const selected = connectingRooms.includes(String(r._id));
                return (
                  <button
                    key={r._id}
                    type="button"
                    onClick={() => toggleConnecting(r._id)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                      selected
                        ? 'border-gold bg-gold/20 text-ink'
                        : 'border-line bg-white text-slate hover:border-gold/60'
                    )}
                  >
                    {selected && <Check className="h-3 w-3 text-gold" strokeWidth={2} />}
                    <span className="tabular-nums">{r.roomNumber}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="space-y-3 rounded-[var(--radius-control)] border border-line bg-ivory/70 p-3.5">
          <Switch
            label="Wheelchair accessible room"
            checked={isAccessible}
            onChange={setIsAccessible}
          />
          <Switch label="Smoking permitted" checked={isSmoking} onChange={setIsSmoking} />
          <Switch label="Room active for inventory" checked={isActive} onChange={setIsActive} />
        </div>

        <Textarea
          label="Staff Operational Notes"
          rows={3}
          placeholder="Private elevator foyer, quiet courtyard exposure..."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </form>
    </Drawer>
  );
}
