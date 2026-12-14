import { ValidationError } from '../utils/errors.js';

export const BOOKING_EXTRAS_CATALOG = [
  {
    code: 'Breakfast',
    name: 'Artisanal Morning Breakfast',
    description:
      'Daily a la carte breakfast table service and patisserie in the conservatory or in-suite.',
    unitLabel: 'per night',
    unitPriceMinor: 3500,
    perNightDefault: true,
    maxQuantity: 30,
  },
  {
    code: 'AirportPickup',
    name: 'Private Chauffeur Transfer',
    description:
      'Meet-and-greet private sedan transfer from the terminal directly to the porte-cochere.',
    unitLabel: 'per transfer',
    unitPriceMinor: 9500,
    perNightDefault: false,
    maxQuantity: 4,
  },
  {
    code: 'LateCheckout',
    name: 'Late Departure (4:00 PM)',
    description: 'Unhurried departure extended until 4:00 PM on your check-out afternoon.',
    unitLabel: 'per stay',
    unitPriceMinor: 7500,
    perNightDefault: false,
    maxQuantity: 4,
  },
];

const EXTRAS_MAP = new Map(BOOKING_EXTRAS_CATALOG.map((item) => [item.code, item]));

export function computeExtrasQuote(extrasInput = [], nights = 1) {
  if (!Array.isArray(extrasInput) || extrasInput.length === 0) {
    return { items: [], extrasTotalMinor: 0 };
  }

  const deduped = new Map();
  for (const entry of extrasInput) {
    if (!entry || !entry.code) continue;
    const def = EXTRAS_MAP.get(entry.code);
    if (!def) {
      throw new ValidationError(`Unsupported booking extra: ${entry.code}`, [
        { field: 'extras', message: `Unsupported extra code "${entry.code}"` },
      ]);
    }
    const rawQty =
      entry.quantity !== undefined && entry.quantity !== null
        ? Number(entry.quantity)
        : def.perNightDefault
          ? Math.max(1, Number(nights) || 1)
          : 1;
    const qty = Math.trunc(rawQty);
    if (!Number.isFinite(qty) || qty < 1 || qty > def.maxQuantity) {
      throw new ValidationError(`Invalid quantity for ${def.name}`, [
        {
          field: 'extras',
          message: `${def.name} quantity must be between 1 and ${def.maxQuantity}`,
        },
      ]);
    }
    deduped.set(def.code, (deduped.get(def.code) || 0) + qty);
  }

  const items = [];
  let extrasTotalMinor = 0;

  for (const [code, quantity] of deduped.entries()) {
    const def = EXTRAS_MAP.get(code);
    const boundedQty = Math.min(quantity, def.maxQuantity);
    const totalMinor = def.unitPriceMinor * boundedQty;
    extrasTotalMinor += totalMinor;
    items.push({
      code: def.code,
      name: def.name,
      quantity: boundedQty,
      unitPriceMinor: def.unitPriceMinor,
      totalMinor,
    });
  }

  return { items, extrasTotalMinor };
}
