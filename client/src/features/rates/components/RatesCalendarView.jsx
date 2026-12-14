import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Calendar, ChevronLeft, ChevronRight, Layers, RotateCcw } from 'lucide-react';
import {
  Button,
  Can,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
  Switch,
  toast,
} from '../../../shared/components/index.js';
import { formatMoney } from '../../../shared/utils/format.js';
import { cn } from '../../../shared/utils/cn.js';
import { pricingApi } from '../api/pricingApi.js';

const DOW_LABELS = [
  { value: 0, label: 'Sun' },
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
];

function shiftIsoDate(iso, deltaDays) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function formatShortHeader(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  return {
    dow: d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
    day: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
    isWeekend: d.getUTCDay() === 5 || d.getUTCDay() === 6,
  };
}

export function RatesCalendarView({ branchId }) {
  const queryClient = useQueryClient();
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [days, setDays] = useState(14);

  const [editCell, setEditCell] = useState(null);
  const [cellRateDollars, setCellRateDollars] = useState('');
  const [cellBlackout, setCellBlackout] = useState(false);
  const [cellReason, setCellReason] = useState('');
  const [savingCell, setSavingCell] = useState(false);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkForm, setBulkForm] = useState({
    startDate: new Date().toISOString().slice(0, 10),
    endDate: shiftIsoDate(new Date().toISOString().slice(0, 10), 6),
    roomTypes: [],
    daysOfWeek: [],
    mode: 'fixed',
    valueDollars: '250.00',
    adjustmentPercent: '10',
    reason: '',
  });
  const [savingBulk, setSavingBulk] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['pricing-calendar', branchId || 'default', startDate, days],
    queryFn: () => pricingApi.getCalendar({ branchId: branchId || undefined, startDate, days }),
    enabled: Boolean(branchId),
  });

  const currency = data?.branch?.currency || 'USD';
  const grid = data?.grid || [];
  const dates = data?.dates || [];
  const roomTypes = data?.roomTypes || [];

  const openCellEdit = (row, cell) => {
    setEditCell({ roomType: row.roomType, cell });
    setCellRateDollars((cell.effectiveRateMinor / 100).toFixed(2));
    setCellBlackout(Boolean(cell.isBlackout));
    setCellReason(cell.blackoutReason || (cell.isOverridden ? cell.label : '') || '');
  };

  const handleSaveCell = async (clear = false) => {
    if (!editCell) return;
    setSavingCell(true);
    try {
      const rateMinor = Math.round(Number(cellRateDollars || 0) * 100);
      if (!clear && !cellBlackout && (!Number.isFinite(rateMinor) || rateMinor < 0)) {
        toast.error('Enter a valid non-negative nightly rate.');
        setSavingCell(false);
        return;
      }
      await pricingApi.upsertOverride({
        branch: branchId,
        roomType: editCell.roomType._id,
        date: editCell.cell.date,
        overrideRateMinor: clear || cellBlackout ? null : rateMinor,
        isBlackout: clear ? false : cellBlackout,
        reason: cellReason.trim(),
        clear,
      });
      toast.success(clear ? 'Cell override cleared' : 'Rate updated');
      setEditCell(null);
      queryClient.invalidateQueries({ queryKey: ['pricing-calendar'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to update rate');
    } finally {
      setSavingCell(false);
    }
  };

  const toggleBulkRoomType = (id) => {
    setBulkForm((prev) => {
      const exists = prev.roomTypes.includes(id);
      return {
        ...prev,
        roomTypes: exists ? prev.roomTypes.filter((x) => x !== id) : [...prev.roomTypes, id],
      };
    });
  };

  const toggleBulkDow = (dow) => {
    setBulkForm((prev) => {
      const exists = prev.daysOfWeek.includes(dow);
      return {
        ...prev,
        daysOfWeek: exists ? prev.daysOfWeek.filter((x) => x !== dow) : [...prev.daysOfWeek, dow],
      };
    });
  };

  const handleBulkSubmit = async (e) => {
    e.preventDefault();
    setSavingBulk(true);
    try {
      const payload = {
        branch: branchId,
        startDate: bulkForm.startDate,
        endDate: bulkForm.endDate,
        roomTypes: bulkForm.roomTypes,
        daysOfWeek: bulkForm.daysOfWeek,
        mode: bulkForm.mode,
        reason: bulkForm.reason.trim(),
      };
      if (bulkForm.mode === 'fixed') {
        payload.valueMinor = Math.round(Number(bulkForm.valueDollars || 0) * 100);
      } else if (bulkForm.mode === 'percent') {
        payload.adjustmentPercent = Number(bulkForm.adjustmentPercent || 0);
      }
      const res = await pricingApi.bulkApplyCalendar(payload);
      toast.success(`Updated ${res.affectedCount} calendar rate cell(s).`);
      setBulkOpen(false);
      queryClient.invalidateQueries({ queryKey: ['pricing-calendar'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Bulk update failed');
    } finally {
      setSavingBulk(false);
    }
  };

  if (!branchId) {
    return (
      <EmptyState
        icon={Calendar}
        title="Select a branch"
        description="Choose a property from the branch switcher to view and manage its nightly rates calendar."
      />
    );
  }

  if (isLoading) {
    return (
      <Card>
        <CardBody className="space-y-3">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-64 w-full" />
        </CardBody>
      </Card>
    );
  }

  if (isError) {
    return <ErrorState message="Could not load the rates calendar." onRetry={refetch} />;
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Rates Calendar"
          subtitle="Effective nightly room rates across seasons, events, weekend rules, and manual overrides. Click any cell to edit."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-[var(--radius-control)] border border-line bg-ivory/60 p-0.5">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label="Previous 7 days"
                  onClick={() => setStartDate((d) => shiftIsoDate(d, -7))}
                >
                  <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
                </Button>
                <input
                  type="date"
                  aria-label="Calendar start date"
                  value={startDate}
                  onChange={(e) => e.target.value && setStartDate(e.target.value)}
                  className="bg-transparent px-2 text-xs font-medium text-ink focus:outline-none"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label="Next 7 days"
                  onClick={() => setStartDate((d) => shiftIsoDate(d, 7))}
                >
                  <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
                </Button>
              </div>

              <Select
                aria-label="Window days"
                value={String(days)}
                onChange={(e) => setDays(Number(e.target.value))}
                options={[
                  { value: '7', label: '7 Days' },
                  { value: '14', label: '14 Days' },
                  { value: '21', label: '21 Days' },
                ]}
                className="w-28"
              />

              <Can permission="rates.manage">
                <Button
                  type="button"
                  size="sm"
                  data-testid="bulk-apply-btn"
                  onClick={() => {
                    setBulkForm((prev) => ({
                      ...prev,
                      startDate,
                      endDate: shiftIsoDate(startDate, 6),
                    }));
                    setBulkOpen(true);
                  }}
                >
                  <Layers className="h-4 w-4" strokeWidth={1.5} /> Bulk Apply
                </Button>
              </Can>
            </div>
          }
        />

        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-gold" /> Override
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-info" /> Season / Event
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-danger" /> Blackout
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-navy" /> Weekend rule
            </span>
          </div>

          {grid.length === 0 ? (
            <EmptyState
              icon={Calendar}
              title="No room categories found"
              description="Create room categories under Rooms & Rack before configuring nightly rates."
            />
          ) : (
            <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
              <table className="min-w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line bg-sand/70">
                    <th className="sticky left-0 z-10 min-w-44 bg-sand/95 px-4 py-3 text-xs font-semibold uppercase tracking-wider text-ink">
                      Room Category
                    </th>
                    {dates.map((iso) => {
                      const hdr = formatShortHeader(iso);
                      return (
                        <th
                          key={iso}
                          className={cn(
                            'min-w-24 border-l border-line px-2.5 py-2.5 text-center text-xs',
                            hdr.isWeekend && 'bg-gold/10'
                          )}
                        >
                          <div className="font-semibold text-ink">{hdr.dow}</div>
                          <div className="tabular-nums text-[11px] text-muted">{hdr.day}</div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line bg-white">
                  {grid.map((row) => (
                    <tr key={row.roomType._id} className="hover:bg-ivory/50">
                      <td className="sticky left-0 z-10 border-r border-line bg-white px-4 py-3">
                        <div className="font-medium text-ink">{row.roomType.name}</div>
                        <div className="tabular-nums text-xs text-muted">
                          {row.roomType.code} · Base{' '}
                          {formatMoney(row.roomType.baseRateMinor, currency)}
                        </div>
                      </td>
                      {row.cells.map((cell) => (
                        <td
                          key={cell.date}
                          className={cn(
                            'border-l border-line p-1.5 text-center align-middle',
                            cell.isBlackout && 'bg-danger/10',
                            !cell.isBlackout && cell.isOverridden && 'bg-gold/15',
                            !cell.isBlackout &&
                              !cell.isOverridden &&
                              (cell.source === 'season' || cell.source === 'event') &&
                              'bg-info/10'
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => openCellEdit(row, cell)}
                            data-testid={`rate-cell-${row.roomType.code}-${cell.date}`}
                            className="flex w-full flex-col items-center justify-center rounded-[var(--radius-control)] px-1.5 py-1.5 transition-colors hover:bg-sand/70 focus-visible:outline-2 focus-visible:outline-gold"
                            title={
                              cell.isBlackout
                                ? `Blackout: ${cell.blackoutReason || 'Unavailable'}`
                                : cell.label || 'Base rate'
                            }
                          >
                            {cell.isBlackout ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-danger">
                                <Ban className="h-3 w-3" strokeWidth={1.5} /> Closed
                              </span>
                            ) : (
                              <span className="tabular-nums text-xs font-semibold text-ink">
                                {formatMoney(cell.effectiveRateMinor, currency)}
                              </span>
                            )}
                            <span className="mt-0.5 flex items-center gap-1 text-[10px] text-muted">
                              {cell.isOverridden && !cell.isBlackout && (
                                <span className="h-1.5 w-1.5 rounded-full bg-gold" />
                              )}
                              {(cell.source === 'season' || cell.source === 'event') && (
                                <span className="h-1.5 w-1.5 rounded-full bg-info" />
                              )}
                              {cell.hasDowRule && (
                                <span className="h-1.5 w-1.5 rounded-full bg-navy" />
                              )}
                              <span className="max-w-16 truncate">
                                {cell.isBlackout
                                  ? 'Blackout'
                                  : cell.isOverridden
                                    ? 'Override'
                                    : cell.label || 'Base'}
                              </span>
                            </span>
                          </button>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      <Modal
        open={Boolean(editCell)}
        onClose={() => setEditCell(null)}
        title={editCell ? `${editCell.roomType.name} — ${editCell.cell.date}` : ''}
        subtitle={
          editCell
            ? `Rack base: ${formatMoney(editCell.roomType.baseRateMinor, currency)}`
            : undefined
        }
        size="sm"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            {editCell?.cell?.isOverridden || editCell?.cell?.isBlackout ? (
              <Can permission="rates.manage">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  loading={savingCell}
                  onClick={() => handleSaveCell(true)}
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} /> Clear Override
                </Button>
              </Can>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" onClick={() => setEditCell(null)}>
                Cancel
              </Button>
              <Can permission="rates.manage">
                <Button type="button" loading={savingCell} onClick={() => handleSaveCell(false)}>
                  Save Rate
                </Button>
              </Can>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <Switch
            label="Blackout date (close for bookings)"
            checked={cellBlackout}
            onChange={setCellBlackout}
          />
          {!cellBlackout && (
            <Input
              label={`Nightly Rate (${currency})`}
              type="number"
              step="0.01"
              min="0"
              value={cellRateDollars}
              onChange={(e) => setCellRateDollars(e.target.value)}
            />
          )}
          <Input
            label="Reason / Note"
            placeholder={
              cellBlackout ? 'e.g. Private property buyout' : 'e.g. Gala weekend override'
            }
            value={cellReason}
            onChange={(e) => setCellReason(e.target.value)}
          />
        </div>
      </Modal>

      <Modal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Bulk Apply Calendar Rates"
        subtitle="Update multiple dates and room categories in one audited batch."
        size="md"
        footer={
          <>
            <Button type="button" variant="ghost" onClick={() => setBulkOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="bulk-rates-form" loading={savingBulk}>
              Apply Bulk Update
            </Button>
          </>
        }
      >
        <form id="bulk-rates-form" onSubmit={handleBulkSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Start Date"
              type="date"
              required
              value={bulkForm.startDate}
              onChange={(e) => setBulkForm((p) => ({ ...p, startDate: e.target.value }))}
            />
            <Input
              label="End Date"
              type="date"
              required
              value={bulkForm.endDate}
              onChange={(e) => setBulkForm((p) => ({ ...p, endDate: e.target.value }))}
            />
          </div>

          <Select
            label="Operation Mode"
            value={bulkForm.mode}
            onChange={(e) => setBulkForm((p) => ({ ...p, mode: e.target.value }))}
            options={[
              { value: 'fixed', label: 'Set Fixed Nightly Rate' },
              { value: 'percent', label: 'Adjust by Percentage (+/- %)' },
              { value: 'blackout', label: 'Mark as Blackout Dates' },
              { value: 'clear', label: 'Clear Overrides in Range' },
            ]}
          />

          {bulkForm.mode === 'fixed' && (
            <Input
              label={`Fixed Nightly Rate (${currency})`}
              type="number"
              step="0.01"
              min="0"
              required
              value={bulkForm.valueDollars}
              onChange={(e) => setBulkForm((p) => ({ ...p, valueDollars: e.target.value }))}
            />
          )}

          {bulkForm.mode === 'percent' && (
            <Input
              label="Percentage Adjustment (e.g. 15 or -10)"
              type="number"
              step="0.5"
              required
              value={bulkForm.adjustmentPercent}
              onChange={(e) => setBulkForm((p) => ({ ...p, adjustmentPercent: e.target.value }))}
            />
          )}

          <div>
            <p className="mb-2 text-xs font-medium text-ink">
              Room Categories (leave unchecked for all)
            </p>
            <div className="flex flex-wrap gap-3">
              {roomTypes.map((rt) => (
                <Checkbox
                  key={rt._id}
                  label={`${rt.name} (${rt.code})`}
                  checked={bulkForm.roomTypes.includes(String(rt._id))}
                  onChange={() => toggleBulkRoomType(String(rt._id))}
                />
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-ink">Days of Week Filter (optional)</p>
            <div className="flex flex-wrap gap-2">
              {DOW_LABELS.map((d) => {
                const active = bulkForm.daysOfWeek.includes(d.value);
                return (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => toggleBulkDow(d.value)}
                    className={cn(
                      'rounded-[var(--radius-control)] border px-2.5 py-1 text-xs font-medium transition-colors',
                      active
                        ? 'border-gold bg-gold text-ink'
                        : 'border-line bg-white text-slate hover:bg-sand'
                    )}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>

          <Input
            label="Reason / Note"
            placeholder="e.g. Summer Peak Weekend Adjustment"
            value={bulkForm.reason}
            onChange={(e) => setBulkForm((p) => ({ ...p, reason: e.target.value }))}
          />
        </form>
      </Modal>
    </div>
  );
}
