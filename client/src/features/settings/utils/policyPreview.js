import { formatMoney } from '../../../shared/utils/format.js';

function describePenalty(penaltyType, penaltyValue) {
  if (penaltyType === 'None') return 'no fee';
  if (penaltyType === 'FirstNight') return 'a first-night room fee';
  if (penaltyType === 'Percent') return `${penaltyValue || 100}% of the total stay`;
  if (penaltyType === 'FlatMinor') return `a flat ${formatMoney(penaltyValue || 0)} fee`;
  return 'the applicable fee';
}

export function buildPolicyPreviewSentence(policy = {}) {
  const {
    type = 'Cancellation',
    freeCancelHours = 48,
    penaltyType = 'FirstNight',
    penaltyValue = 100,
    tiers = [],
    depositPercent = 0,
    feeMinor = 0,
    graceHours = 1,
    childFreeAge = 12,
    petsAllowed = false,
    petFeeMinor = 0,
  } = policy;

  if (type === 'Cancellation') {
    if (tiers?.length) {
      const sorted = [...tiers].sort((a, b) => b.hoursBeforeCheckIn - a.hoursBeforeCheckIn);
      const clauses = sorted.map((t) =>
        t.penaltyType === 'None'
          ? `free cancellation until ${t.hoursBeforeCheckIn} hours before check-in`
          : `${describePenalty(t.penaltyType, t.penaltyValue)} within ${t.hoursBeforeCheckIn} hours of arrival`
      );
      return `Guests receive ${clauses.join(', then ')}.`;
    }
    return `Free cancellation until ${freeCancelHours} hours before check-in, then ${describePenalty(penaltyType, penaltyValue)} applies.`;
  }

  if (type === 'Deposit') {
    return depositPercent > 0
      ? `A ${depositPercent}% advance deposit is required at booking to confirm the reservation.`
      : 'No advance deposit is required at booking; payment is collected upon arrival.';
  }

  if (type === 'NoShow') {
    return `No-show reservations incur ${describePenalty(penaltyType, penaltyValue)} and remaining nights are released.`;
  }

  if (type === 'LateCheckout') {
    return `Complimentary late check-out up to ${graceHours} hour(s) when available; later departures incur ${formatMoney(feeMinor)}.`;
  }

  if (type === 'EarlyCheckin') {
    return `Early check-in up to ${graceHours} hour(s) before standard check-in incurs ${feeMinor > 0 ? formatMoney(feeMinor) : 'no extra charge'} subject to room readiness.`;
  }

  if (type === 'ChildAndPet') {
    const petClause = petsAllowed
      ? `pets are welcome with a ${formatMoney(petFeeMinor)} stay fee`
      : 'pets are not permitted on property';
    return `Children aged ${childFreeAge} and under stay complimentary in existing bedding; ${petClause}.`;
  }

  return 'Standard hotel policy applies.';
}
