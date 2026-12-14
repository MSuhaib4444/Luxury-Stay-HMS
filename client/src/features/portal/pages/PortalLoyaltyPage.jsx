import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, Crown, Gift, Sparkles } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
  toast,
} from '../../../shared/components/index.js';
import { Reveal } from '../../../shared/motion/index.js';
import { formatDate, formatMoney } from '../../../shared/utils/format.js';
import { portalApi } from '../api/portalApi.js';
import { LoyaltyRingCard } from '../components/LoyaltyRingCard.jsx';

const TXN_BADGE_VARIANT = {
  Earn: 'success',
  Redeem: 'gold',
  Adjust: 'info',
  Expire: 'danger',
};

export function PortalLoyaltyPage() {
  const queryClient = useQueryClient();
  const [redemptionType, setRedemptionType] = useState('BillDiscount');
  const [bookingId, setBookingId] = useState('');
  const [points, setPoints] = useState('500');
  const [requestedRoomTypeId, setRequestedRoomTypeId] = useState('');
  const [notes, setNotes] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  const loyaltyQuery = useQuery({
    queryKey: ['portal-loyalty'],
    queryFn: () => portalApi.getMyLoyalty(),
  });

  const staysQuery = useQuery({
    queryKey: ['portal-stays', 'all'],
    queryFn: () => portalApi.listStays({ filter: 'all', limit: 30 }),
  });

  const allStays = staysQuery.data?.items || [];
  const redeemableStays = allStays.filter((b) =>
    redemptionType === 'UpgradeRequest'
      ? ['Pending', 'Confirmed'].includes(b.status)
      : ['Pending', 'Confirmed', 'Checked-in'].includes(b.status)
  );

  useEffect(() => {
    if (redeemableStays.length > 0 && !redeemableStays.some((s) => s._id === bookingId)) {
      setBookingId(redeemableStays[0]._id);
      setRequestedRoomTypeId('');
    }
  }, [redemptionType, redeemableStays, bookingId]);

  useEffect(() => {
    if (redemptionType === 'UpgradeRequest' && Number(points) < 750) {
      setPoints('750');
    }
  }, [redemptionType, points]);

  const selectedStay = redeemableStays.find((s) => s._id === bookingId) || null;
  const roomTypeChoices = selectedStay?.branchRoomTypes || [];

  const handleRedeem = async (e) => {
    e.preventDefault();
    if (!bookingId) {
      toast.error('Select a stay for your reward redemption');
      return;
    }
    const ptsNum = Number.parseInt(points, 10);
    if (!Number.isInteger(ptsNum) || ptsNum < 100) {
      toast.error('Enter at least 100 points');
      return;
    }

    setRedeeming(true);
    try {
      const result = await portalApi.redeemLoyalty({
        redemptionType,
        bookingId,
        points: ptsNum,
        ...(redemptionType === 'UpgradeRequest' && requestedRoomTypeId
          ? { requestedRoomTypeId }
          : {}),
        notes,
      });
      toast.success(
        redemptionType === 'BillDiscount'
          ? `Applied ${formatMoney(result.discountMinor, result.currency)} loyalty credit to ${result.bookingReference}`
          : `Upgrade request queued for ${result.bookingReference}`
      );
      setNotes('');
      loyaltyQuery.refetch();
      queryClient.invalidateQueries({ queryKey: ['portal-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['portal-stays'] });
      queryClient.invalidateQueries({ queryKey: ['portal-billing'] });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Unable to redeem points');
    } finally {
      setRedeeming(false);
    }
  };

  if (loyaltyQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (loyaltyQuery.isError || !loyaltyQuery.data) {
    return (
      <ErrorState
        title="Unable to load loyalty benefits"
        description="Retry retrieving your member circle and points ledger."
        onRetry={loyaltyQuery.refetch}
      />
    );
  }

  const loyalty = loyaltyQuery.data;
  const { account, currentTier, tiers = [], earnRules = [], transactions = [] } = loyalty;

  return (
    <div className="space-y-8" data-testid="portal-loyalty-page">
      <Reveal className="border-b border-line pb-5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">
          LuxuryStay Circle
        </span>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Loyalty & Rewards</h1>
        <p className="mt-1 text-sm text-slate">
          Track tier progression, redeem points for folio credits or suite upgrades, and review how
          points accrue.
        </p>
      </Reveal>

      <Reveal>
        <LoyaltyRingCard loyalty={loyalty} />
      </Reveal>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Card data-testid="loyalty-redeem-card">
            <CardHeader
              title="Redeem Your Points"
              subtitle={`Balance: ${Number(account.pointsBalance || 0).toLocaleString()} pts`}
            />
            <CardBody>
              {redeemableStays.length === 0 ? (
                <EmptyState
                  title="No eligible stay selected"
                  description={
                    redemptionType === 'UpgradeRequest'
                      ? 'An upcoming confirmed stay is needed to request a suite upgrade.'
                      : 'An upcoming or in-house stay is needed to apply a folio credit.'
                  }
                />
              ) : (
                <form onSubmit={handleRedeem} className="space-y-4">
                  <Select
                    label="Reward Type"
                    value={redemptionType}
                    onChange={(e) => setRedemptionType(e.target.value)}
                    options={[
                      { value: 'BillDiscount', label: 'Bill & Folio Credit (100 pts = $1.00)' },
                      {
                        value: 'UpgradeRequest',
                        label: 'Priority Suite Upgrade Request (750 pts)',
                      },
                    ]}
                    data-testid="redeem-type-select"
                  />

                  <Select
                    label="Apply to Stay"
                    value={bookingId}
                    onChange={(e) => setBookingId(e.target.value)}
                    options={redeemableStays.map((s) => ({
                      value: s._id,
                      label: `${s.reference} · ${s.branch?.name || 'Hotel'} (${s.status})`,
                    }))}
                    data-testid="redeem-booking-select"
                  />

                  <Input
                    label="Points to Redeem"
                    type="number"
                    min={redemptionType === 'UpgradeRequest' ? 750 : 100}
                    step={50}
                    max={Math.max(100, account.pointsBalance || 0)}
                    value={points}
                    onChange={(e) => setPoints(e.target.value)}
                    hint={
                      redemptionType === 'BillDiscount'
                        ? `Instant stay credit value: ${formatMoney(Number(points || 0), 'USD')}`
                        : 'Requests priority room upgrade recognition for Reception'
                    }
                    data-testid="redeem-points-input"
                  />

                  {redemptionType === 'UpgradeRequest' && roomTypeChoices.length > 0 && (
                    <Select
                      label="Preferred Suite Category"
                      value={requestedRoomTypeId}
                      onChange={(e) => setRequestedRoomTypeId(e.target.value)}
                      options={[
                        { value: '', label: 'Best higher suite available' },
                        ...roomTypeChoices.map((rt) => ({
                          value: rt._id,
                          label: rt.name,
                        })),
                      ]}
                    />
                  )}

                  <Input
                    label="Concierge Note (Optional)"
                    placeholder="High floor preference, celebration note..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />

                  <Button
                    type="submit"
                    leftIcon={<Gift className="h-4 w-4" strokeWidth={1.5} />}
                    loading={redeeming}
                    disabled={(account.pointsBalance || 0) < 100}
                    data-testid="redeem-submit-btn"
                  >
                    Redeem Points
                  </Button>
                </form>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-7">
          <h2 className="font-serif text-xl font-semibold text-ink">Circle Tiers & Benefits</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {tiers.map((tier) => {
              const isCurrent = String(tier._id) === String(currentTier?._id);
              return (
                <Card
                  key={tier._id}
                  className={isCurrent ? 'border-gold bg-ivory/70 shadow-sm' : 'bg-white'}
                >
                  <CardBody className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 font-serif text-xl font-semibold text-ink">
                        <Crown className="h-4 w-4 text-gold" strokeWidth={1.5} />
                        {tier.name}
                      </span>
                      {isCurrent && <Badge variant="gold">Current</Badge>}
                    </div>
                    <p className="text-xs text-muted">
                      {tier.minPoints === 0
                        ? 'Enrolled on first stay'
                        : `${Number(tier.minPoints).toLocaleString()} pts or ${tier.minNights} nights`}
                    </p>
                    <div className="grid grid-cols-2 gap-2 rounded bg-white p-2 text-xs border border-line/70">
                      <div>
                        <span className="text-muted">Earn</span>
                        <p className="font-semibold text-ink">{tier.pointsMultiplier}x pts</p>
                      </div>
                      <div>
                        <span className="text-muted">Savings</span>
                        <p className="font-semibold text-ink">{tier.discountPercent || 0}% off</p>
                      </div>
                      <div className="col-span-2">
                        <span className="text-muted">Late Check-Out: </span>
                        <span className="font-medium text-ink">
                          {tier.lateCheckoutHours ? `+${tier.lateCheckoutHours} hours` : 'Standard'}
                        </span>
                      </div>
                    </div>
                    <ul className="space-y-1 text-xs text-slate">
                      {(tier.perks || []).map((perk) => (
                        <li key={perk} className="flex items-start gap-1.5">
                          <Sparkles
                            className="mt-0.5 h-3 w-3 shrink-0 text-gold"
                            strokeWidth={1.5}
                          />
                          <span>{perk}</span>
                        </li>
                      ))}
                    </ul>
                  </CardBody>
                </Card>
              );
            })}
          </div>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Earning Rules by Spend Category"
          subtitle="Points accrue automatically upon check-out based on final settled stay and service charges"
        />
        <CardBody>
          <div className="space-y-3 md:hidden">
            {earnRules.map((rule) => (
              <div
                key={rule.category}
                className="rounded-[var(--radius-control)] border border-line bg-ivory/60 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">{rule.label}</span>
                  <span className="font-semibold tabular-nums text-gold">
                    {rule.eligible
                      ? `${Math.round(rule.pointsPerCurrencyUnit * (currentTier?.pointsMultiplier || 1))} pts / $1`
                      : '0 pts'}
                  </span>
                </div>
                <p className="mt-1 text-slate">{rule.note}</p>
              </div>
            ))}
          </div>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="py-2 pr-4 font-medium">Category</th>
                  <th className="py-2 pr-4 font-medium">Base Earn Rate</th>
                  <th className="py-2 pr-4 font-medium">
                    With Your {currentTier?.name} Multiplier
                  </th>
                  <th className="py-2 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {earnRules.map((rule) => (
                  <tr key={rule.category}>
                    <td className="py-2.5 pr-4 font-medium text-ink">{rule.label}</td>
                    <td className="py-2.5 pr-4 tabular-nums">
                      {rule.eligible ? `${rule.pointsPerCurrencyUnit} pts / $1` : 'Ineligible'}
                    </td>
                    <td className="py-2.5 pr-4 font-semibold tabular-nums text-gold">
                      {rule.eligible
                        ? `${Math.round(rule.pointsPerCurrencyUnit * (currentTier?.pointsMultiplier || 1))} pts / $1`
                        : '0 pts'}
                    </td>
                    <td className="py-2.5 text-slate">{rule.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Points Activity Ledger"
          subtitle={
            account.pointsExpiresAt
              ? `Active points valid through ${formatDate(account.pointsExpiresAt)}`
              : 'Complete a stay to start earning points'
          }
        />
        <CardBody>
          {transactions.length === 0 ? (
            <EmptyState
              title="No loyalty activity yet"
              description="Points earned at check-out and redemptions appear here automatically."
            />
          ) : (
            <div className="space-y-2.5" data-testid="loyalty-transactions-list">
              {transactions.map((txn) => {
                const positive = txn.points > 0;
                return (
                  <div
                    key={txn._id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-line bg-ivory/60 px-4 py-3 text-sm"
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`mt-0.5 rounded-full p-1.5 ${
                          positive ? 'bg-success/10 text-success' : 'bg-gold/15 text-gold'
                        }`}
                      >
                        {positive ? (
                          <ArrowDownLeft className="h-4 w-4" strokeWidth={1.5} />
                        ) : (
                          <ArrowUpRight className="h-4 w-4" strokeWidth={1.5} />
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <Badge variant={TXN_BADGE_VARIANT[txn.type] || 'outline'}>
                            {txn.type}
                          </Badge>
                          {txn.booking?.reference && (
                            <span className="font-mono text-xs text-muted">
                              {txn.booking.reference}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 font-medium text-ink">{txn.description || txn.reason}</p>
                        <p className="text-[11px] text-muted">{formatDate(txn.createdAt)}</p>
                      </div>
                    </div>

                    <div className="text-right">
                      <p
                        className={`font-serif text-lg font-semibold tabular-nums ${
                          positive ? 'text-success' : 'text-ink'
                        }`}
                      >
                        {positive ? `+${txn.points.toLocaleString()}` : txn.points.toLocaleString()}{' '}
                        pts
                      </p>
                      <p className="text-[11px] tabular-nums text-muted">
                        Balance: {Number(txn.balanceAfter || 0).toLocaleString()}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
