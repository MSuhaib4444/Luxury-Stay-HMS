import { Counter } from '../models/Counter.js';

export async function nextSequence(
  prefix,
  { padLength = 5, year = new Date().getUTCFullYear() } = {}
) {
  const key = `${prefix.toUpperCase()}-${year}`;
  const doc = await Counter.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  ).lean();

  const padded = String(doc.seq).padStart(padLength, '0');
  return `${key}-${padded}`;
}
