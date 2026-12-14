function todayLocalIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function validateAvailabilitySearch({ branchId, checkIn, checkOut, adults }) {
  const errors = {};
  if (!branchId) {
    errors.branchId = 'Please select a destination';
  }
  if (!checkIn) {
    errors.checkIn = 'Check-in date is required';
  }
  if (!checkOut) {
    errors.checkOut = 'Check-out date is required';
  }
  if (checkIn && checkOut) {
    const todayStr = todayLocalIso();
    if (checkIn < todayStr) {
      errors.checkIn = 'Check-in date cannot be in the past';
    }
    if (checkOut <= checkIn) {
      errors.checkOut = 'Check-out must be at least 1 night after check-in';
    }
  }
  if (!adults || Number(adults) < 1) {
    errors.adults = 'At least 1 adult is required';
  }
  return errors;
}
