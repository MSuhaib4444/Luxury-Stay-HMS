import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRightLeft } from 'lucide-react';
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Modal,
  Skeleton,
  toast,
} from '../../../shared/components/index.js';
import { usersApi } from '../api/usersApi.js';

export function MergeGuestsModal({ open, onClose, initialGuestId = null, onMerged }) {
  const [selectedPair, setSelectedPair] = useState(null); // { targetId, sourceId }
  const [preview, setPreview] = useState(null);
  const [reason, setReason] = useState('Consolidated duplicate guest records');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [merging, setMerging] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['guest-duplicates', initialGuestId],
    queryFn: () => usersApi.findDuplicates(initialGuestId),
    enabled: open,
  });

  const groups = data?.groups || [];

  const handleClose = () => {
    setSelectedPair(null);
    setPreview(null);
    onClose?.();
  };

  const loadPreview = async (targetId, sourceId) => {
    setSelectedPair({ targetId, sourceId });
    setLoadingPreview(true);
    try {
      const res = await usersApi.mergeGuests({ targetId, sourceId, previewOnly: true, reason });
      setPreview(res);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to preview merge');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleExecuteMerge = async () => {
    if (!selectedPair) return;
    setMerging(true);
    try {
      await usersApi.mergeGuests({
        targetId: selectedPair.targetId,
        sourceId: selectedPair.sourceId,
        previewOnly: false,
        reason,
      });
      toast.success('Duplicate guest profiles merged');
      onMerged?.();
      handleClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Merge failed');
    } finally {
      setMerging(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Duplicate Guest Detection & Merge"
      subtitle="Preview how bookings, tags, and staff notes consolidate before merging."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={merging}>
            Close
          </Button>
          {preview && (
            <Button onClick={handleExecuteMerge} loading={merging}>
              Confirm &amp; Merge Profiles
            </Button>
          )}
        </>
      }
    >
      {isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : groups.length === 0 ? (
        <EmptyState
          title="No potential duplicates found"
          description="All active guest profiles appear distinct by phone, name, and ID digits."
        />
      ) : (
        <div className="space-y-5">
          {!preview ? (
            <div className="space-y-3">
              {groups.map((group, idx) => {
                const [g1, g2] = group.guests;
                if (!g1 || !g2) return null;
                return (
                  <div
                    key={idx}
                    className="rounded-[var(--radius-card)] border border-line bg-white p-4"
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <Badge variant="gold">{group.reason}</Badge>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => loadPreview(g1._id, g2._id)}
                      >
                        Preview Merge
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                      {[g1, g2].map((g) => (
                        <div key={g._id} className="rounded bg-ivory p-2.5">
                          <p className="font-medium text-ink">
                            {g.firstName} {g.lastName}
                          </p>
                          <p className="text-muted">{g.email || 'No email'}</p>
                          <p className="text-muted">{g.phone || 'No phone'}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : loadingPreview ? (
            <Skeleton className="h-44 w-full" />
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => loadPreview(selectedPair.sourceId, selectedPair.targetId)}
                  leftIcon={<ArrowRightLeft className="h-3.5 w-3.5" strokeWidth={1.5} />}
                >
                  Swap Primary Profile
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setPreview(null)}>
                  Back to Matches
                </Button>
              </div>

              <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                <div className="rounded-[var(--radius-control)] border border-success/40 bg-success/5 p-3">
                  <p className="mb-1 font-semibold uppercase tracking-wider text-success">
                    Primary (Kept)
                  </p>
                  <p className="text-sm font-medium text-ink">
                    {preview.target.firstName} {preview.target.lastName}
                  </p>
                  <p className="text-muted">{preview.target.email || '—'}</p>
                  <p className="text-muted">{preview.target.phone || '—'}</p>
                </div>

                <div className="rounded-[var(--radius-control)] border border-danger/30 bg-danger/5 p-3">
                  <p className="mb-1 font-semibold uppercase tracking-wider text-danger">
                    Duplicate (Merged &amp; Archived)
                  </p>
                  <p className="text-sm font-medium text-ink">
                    {preview.source.firstName} {preview.source.lastName}
                  </p>
                  <p className="text-muted">{preview.source.email || '—'}</p>
                  <p className="text-muted">{preview.source.phone || '—'}</p>
                </div>
              </div>

              <div className="rounded-[var(--radius-control)] border border-line bg-white p-3 text-xs text-slate">
                <p className="font-medium text-ink">Records transferring to Primary:</p>
                <p className="mt-1 tabular-nums">
                  Bookings: {preview.affectedCounts.bookings} &middot; Folios:{' '}
                  {preview.affectedCounts.folios} &middot; Invoices:{' '}
                  {preview.affectedCounts.invoices} &middot; Service Requests:{' '}
                  {preview.affectedCounts.serviceRequests}
                </p>
              </div>

              <Input
                label="Merge Audit Reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
