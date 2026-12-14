import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Calculator } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Input,
  Select,
  Skeleton,
  Textarea,
  toast,
} from '../../../shared/components/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { billingApi } from '../api/billingApi.js';

const METHODS = ['Cash', 'Card', 'BankTransfer', 'CorporateAccount'];

export function CashUpTab({ branchId, currency = 'USD' }) {
  const { can } = usePermission();
  const todayIso = new Date().toISOString().slice(0, 10);
  const [businessDate, setBusinessDate] = useState(todayIso);
  const [shiftName, setShiftName] = useState('FullDay');
  const [countedDollarsByMethod, setCountedDollarsByMethod] = useState({
    Cash: '0.00',
    Card: '0.00',
    BankTransfer: '0.00',
    CorporateAccount: '0.00',
  });
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const {
    data: preview,
    isLoading: loadingPreview,
    refetch: refetchPreview,
  } = useQuery({
    queryKey: ['billing-cashup-preview', branchId, businessDate],
    queryFn: () => billingApi.getCashUpPreview({ branchId, businessDate }),
    enabled: Boolean(branchId && businessDate),
  });

  const { data: historyData, refetch: refetchHistory } = useQuery({
    queryKey: ['billing-cashups', branchId],
    queryFn: () => billingApi.listCashUps({ branchId }),
    enabled: Boolean(branchId),
  });

  useEffect(() => {
    if (!preview?.expectedByMethod) return;
    setCountedDollarsByMethod({
      Cash: ((preview.expectedByMethod.Cash || 0) / 100).toFixed(2),
      Card: ((preview.expectedByMethod.Card || 0) / 100).toFixed(2),
      BankTransfer: ((preview.expectedByMethod.BankTransfer || 0) / 100).toFixed(2),
      CorporateAccount: ((preview.expectedByMethod.CorporateAccount || 0) / 100).toFixed(2),
    });
  }, [preview]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const byMethod = {};
      for (const m of METHODS) {
        byMethod[m] = {
          countedMinor: Math.round(
            (Number.parseFloat(countedDollarsByMethod[m] || '0') || 0) * 100
          ),
        };
      }
      const res = await billingApi.submitCashUp({
        branchId,
        businessDate,
        shiftName,
        byMethod,
        notes: notes.trim(),
      });
      toast.success(
        `Cash-up ${res.cashUp?.cashUpNumber} saved (${res.cashUp?.status}, variance ${formatMoney(res.cashUp?.varianceMinor || 0, currency)}).`
      );
      setNotes('');
      await Promise.all([refetchPreview(), refetchHistory()]);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to submit cash-up');
    } finally {
      setSubmitting(false);
    }
  };

  const history = historyData?.items || [];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12" data-testid="cashup-panel">
      <Card className="lg:col-span-7">
        <CardHeader
          title="Cashier Cash-Up Reconciliation"
          subtitle="Compare system-expected receipts by method against physically counted drawer & batch totals"
        />
        <CardBody>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Business Date"
                type="date"
                value={businessDate}
                onChange={(e) => setBusinessDate(e.target.value)}
                data-testid="cashup-date-input"
              />
              <Select
                label="Shift"
                value={shiftName}
                onChange={(e) => setShiftName(e.target.value)}
                options={[
                  { value: 'FullDay', label: 'Full Business Day' },
                  { value: 'Morning', label: 'Morning Shift' },
                  { value: 'Evening', label: 'Evening Shift' },
                  { value: 'Night', label: 'Night Shift' },
                ]}
              />
            </div>

            {loadingPreview ? (
              <Skeleton className="h-44 w-full" />
            ) : (
              <div className="space-y-2">
                {METHODS.map((m) => {
                  const expectedMinor = preview?.expectedByMethod?.[m] || 0;
                  const countedMinor = Math.round(
                    (Number.parseFloat(countedDollarsByMethod[m] || '0') || 0) * 100
                  );
                  const varianceMinor = countedMinor - expectedMinor;
                  return (
                    <div
                      key={m}
                      className="grid grid-cols-1 items-center gap-3 rounded-[var(--radius-control)] border border-line bg-ivory/40 p-3 sm:grid-cols-3"
                    >
                      <div>
                        <p className="text-xs font-semibold text-ink">{m}</p>
                        <p className="text-[11px] text-slate">
                          Expected:{' '}
                          <strong className="tabular-nums">
                            {formatMoney(expectedMinor, currency)}
                          </strong>
                        </p>
                      </div>
                      <Input
                        label={`Counted (${currency})`}
                        type="number"
                        step="0.01"
                        value={countedDollarsByMethod[m]}
                        onChange={(e) =>
                          setCountedDollarsByMethod((prev) => ({
                            ...prev,
                            [m]: e.target.value,
                          }))
                        }
                        data-testid={`cashup-counted-${m}`}
                      />
                      <div className="text-right">
                        <span className="text-[11px] uppercase tracking-wider text-muted">
                          Variance
                        </span>
                        <p
                          data-testid={`cashup-variance-${m}`}
                          className={`tabular-nums text-sm font-semibold ${
                            varianceMinor === 0 ? 'text-success' : 'text-danger'
                          }`}
                        >
                          {formatMoney(varianceMinor, currency)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <Textarea
              label="Drawer / Variance Notes"
              placeholder="Note any float adjustments, over/short explanations, or terminal batch slips…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />

            {can('billing.write') && (
              <div className="flex justify-end">
                <Button
                  type="submit"
                  loading={submitting}
                  leftIcon={<Calculator className="h-4 w-4" strokeWidth={1.5} />}
                  data-testid="cashup-submit-btn"
                >
                  Record Cash-Up
                </Button>
              </div>
            )}
          </form>
        </CardBody>
      </Card>

      <Card className="lg:col-span-5">
        <CardHeader title="Recent Cash-Ups" subtitle="Historical drawer reconciliations" />
        <CardBody className="space-y-2.5 text-xs">
          {history.length === 0 ? (
            <p className="text-muted">No cash-ups recorded yet for this branch.</p>
          ) : (
            history.map((c) => (
              <div key={c._id} className="rounded border border-line bg-ivory/40 p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-ink">{c.cashUpNumber || c.shiftName}</span>
                  <Badge variant={c.status === 'Balanced' ? 'success' : 'warning'}>
                    {c.status}
                  </Badge>
                </div>
                <p className="text-slate">
                  {formatDate(c.businessDate || c.reconciledAt)} · By {c.staff?.firstName}{' '}
                  {c.staff?.lastName}
                </p>
                <p className="tabular-nums font-medium text-ink">
                  Variance: {formatMoney(c.varianceMinor, currency)}
                </p>
              </div>
            ))
          )}
        </CardBody>
      </Card>
    </div>
  );
}
