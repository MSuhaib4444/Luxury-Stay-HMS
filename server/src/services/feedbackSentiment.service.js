const NEGATION_TOKENS = new Set([
  'not',
  'never',
  'no',
  'hardly',
  'barely',
  'neither',
  'without',
  'wasnt',
  'werent',
  'didnt',
  'isnt',
  'arent',
  'couldnt',
  'wouldnt',
]);

const INTENSIFIERS = new Set(['very', 'extremely', 'remarkably', 'truly', 'exceptionally', 'so']);

const POSITIVE_LEXICON = {
  exceptional: 3,
  extraordinary: 3,
  unforgettable: 3,
  phenomenal: 3,
  immaculate: 3,
  spotless: 3,
  exquisite: 3,
  wonderful: 2.5,
  attentive: 2,
  warm: 2,
  welcoming: 2,
  serene: 2,
  quiet: 2,
  peaceful: 2,
  comfortable: 2,
  plush: 2,
  delicious: 2.5,
  fresh: 1.5,
  seamless: 2,
  smooth: 2,
  helpful: 2,
  kind: 2,
  clean: 2,
  spacious: 2,
  stunning: 2.5,
  breathtaking: 3,
  great: 2,
  lovely: 2,
  excellent: 2.5,
  fantastic: 2.5,
  courteous: 2,
  prompt: 2,
  loved: 2.5,
  recommend: 2,
  unhurried: 2,
  graceful: 2,
};

const NEGATIVE_LEXICON = {
  terrible: -3,
  horrible: -3,
  unacceptable: -3,
  disgusting: -3,
  filthy: -3,
  awful: -2.5,
  rude: -3,
  unhelpful: -2.5,
  cold: -1.5,
  noisy: -2.5,
  loud: -2,
  dirty: -2.5,
  stained: -2.5,
  broken: -2.5,
  slow: -2,
  delayed: -2,
  overpriced: -2.5,
  expensive: -1.5,
  disappointing: -2.5,
  disappointed: -2.5,
  poor: -2,
  mediocre: -1.5,
  uncomfortable: -2.5,
  musty: -2,
  smelly: -2.5,
  waiting: -1.5,
  wait: -1,
  ignored: -2.5,
  leak: -2.5,
  leaking: -2.5,
  stale: -2,
  wrong: -1.5,
};

const THEME_RULES = [
  {
    theme: 'Cleanliness',
    keywords: [
      'clean',
      'spotless',
      'immaculate',
      'dirty',
      'stained',
      'dust',
      'housekeeping',
      'musty',
      'smelly',
    ],
  },
  {
    theme: 'Staff & Hospitality',
    keywords: [
      'staff',
      'concierge',
      'team',
      'reception',
      'receptionist',
      'attentive',
      'helpful',
      'warm',
      'welcoming',
      'rude',
      'unhelpful',
      'ignored',
      'courteous',
    ],
  },
  {
    theme: 'Dining & Breakfast',
    keywords: [
      'breakfast',
      'dinner',
      'food',
      'dining',
      'coffee',
      'espresso',
      'delicious',
      'fresh',
      'stale',
      'chef',
      'restaurant',
      'brioche',
      'room service',
    ],
  },
  {
    theme: 'Comfort & Sleep',
    keywords: [
      'bed',
      'pillow',
      'linen',
      'sleep',
      'quiet',
      'serene',
      'peaceful',
      'noisy',
      'loud',
      'comfortable',
      'uncomfortable',
      'spacious',
      'suite',
      'ac',
      'air',
    ],
  },
  {
    theme: 'Check-In & Speed',
    keywords: [
      'check-in',
      'checkin',
      'arrival',
      'checkout',
      'smooth',
      'seamless',
      'slow',
      'delayed',
      'waiting',
      'wait',
      'prompt',
    ],
  },
  {
    theme: 'Maintenance & Upkeep',
    keywords: [
      'broken',
      'leak',
      'leaking',
      'plumbing',
      'elevator',
      'shower',
      'maintenance',
      'repair',
    ],
  },
  {
    theme: 'Value',
    keywords: ['value', 'price', 'worth', 'overpriced', 'expensive', 'bill', 'folio'],
  },
  {
    theme: 'Location & Views',
    keywords: ['location', 'view', 'views', 'lake', 'terrace', 'central', 'walkable', 'scenic'],
  },
];

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/'/g, '')
    .split(/[^a-z0-9-]+/)
    .filter(Boolean);
}

export function analyzeFeedbackText({
  comment = '',
  overallRating = 5,
  categoryRatings = {},
} = {}) {
  const lower = String(comment || '').toLowerCase();
  const tokens = tokenize(lower);

  let rawScore = 0;
  const wordPolarityHistory = new Map();

  for (let i = 0; i < tokens.length; i += 1) {
    const word = tokens[i];
    const base = POSITIVE_LEXICON[word] ?? NEGATIVE_LEXICON[word] ?? 0;
    if (!base) continue;

    let multiplier = 1;
    const prev1 = tokens[i - 1];
    const prev2 = tokens[i - 2];

    if ((prev1 && INTENSIFIERS.has(prev1)) || (prev2 && INTENSIFIERS.has(prev2))) {
      multiplier *= 1.25;
    }
    if ((prev1 && NEGATION_TOKENS.has(prev1)) || (prev2 && NEGATION_TOKENS.has(prev2))) {
      multiplier *= -0.8;
    }

    const contribution = base * multiplier;
    rawScore += contribution;
    wordPolarityHistory.set(word, (wordPolarityHistory.get(word) || 0) + contribution);
  }

  const ratingSignal = ((Number(overallRating) || 3) - 3) / 2;
  const textSignal = tokens.length > 0 ? Math.tanh(rawScore / 4) : 0;
  const blended =
    Math.abs(textSignal) > 0.05 ? 0.75 * textSignal + 0.25 * ratingSignal : ratingSignal * 0.7;

  const sentimentScore = Number(Math.max(-1, Math.min(1, blended)).toFixed(3));
  const sentimentLabel =
    sentimentScore >= 0.2 ? 'Positive' : sentimentScore <= -0.2 ? 'Negative' : 'Neutral';

  const positiveThemes = new Set();
  const negativeThemes = new Set();
  const allThemes = new Set();

  for (const rule of THEME_RULES) {
    const matched = rule.keywords.filter((kw) =>
      kw.includes(' ') ? lower.includes(kw) : tokens.includes(kw)
    );
    if (!matched.length) continue;

    allThemes.add(rule.theme);
    let themePolarity = 0;
    for (const kw of matched) {
      themePolarity += wordPolarityHistory.get(kw) || 0;
    }
    if (themePolarity === 0) {
      if (rule.theme === 'Cleanliness' && categoryRatings?.cleanliness != null) {
        themePolarity =
          categoryRatings.cleanliness >= 4 ? 1 : categoryRatings.cleanliness <= 2 ? -1 : 0;
      } else if (rule.theme === 'Staff & Hospitality' && categoryRatings?.staff != null) {
        themePolarity = categoryRatings.staff >= 4 ? 1 : categoryRatings.staff <= 2 ? -1 : 0;
      } else if (rule.theme === 'Dining & Breakfast' && categoryRatings?.food != null) {
        themePolarity = categoryRatings.food >= 4 ? 1 : categoryRatings.food <= 2 ? -1 : 0;
      } else {
        themePolarity = sentimentScore >= 0 ? 0.5 : -0.5;
      }
    }

    if (themePolarity >= 0) positiveThemes.add(rule.theme);
    else negativeThemes.add(rule.theme);
  }

  return {
    sentimentScore,
    sentimentLabel,
    themes: Array.from(allThemes),
    positiveThemes: Array.from(positiveThemes),
    negativeThemes: Array.from(negativeThemes),
  };
}
