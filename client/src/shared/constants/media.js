export function unsplashSrcSet(url, widths = [480, 800, 1200]) {
  if (!url || !url.includes('images.unsplash.com')) return undefined;
  return widths.map((w) => `${url.replace(/([?&]w=)\d+/i, `$1${w}`)} ${w}w`).join(', ');
}

export const CURATED_MEDIA = {
  heroLobby: {
    url: '/media/hero-lobby-1200.webp',
    srcSet: '/media/hero-lobby-640.webp 640w, /media/hero-lobby-1200.webp 1200w',
    alt: 'Sunlit courtyard pool and limestone colonnade at LuxuryStay Hospitality',
  },
  brandStatement: {
    url: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1080&q=75',
    alt: 'Warm travertine atrium and architectural timber gallery at LuxuryStay',
  },
  royalSuite: {
    url: 'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=1080&q=75',
    alt: 'King suite with warm linen drapery and bespoke timber furnishings',
  },
  gardenVilla: {
    url: 'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=1080&q=75',
    alt: 'Serene garden suite overlooking manicured cypress terraces',
  },
  penthouseView: {
    url: 'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=1080&q=75',
    alt: 'Expansive penthouse salon bathed in late-afternoon coastal light',
  },
  privateDining: {
    url: 'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1000&q=75',
    alt: 'Candlelit fine dining table prepared for evening tasting service',
  },
  spaSanctuary: {
    url: 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=1000&q=75',
    alt: 'Tranquil stone spa sanctuary with warm ambient thermal pools',
  },
  chauffeurArrival: {
    url: 'https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?auto=format&fit=crop&w=1000&q=75',
    alt: 'Private chauffeur sedan awaiting arrival at the hotel porte-cochere',
  },
  conciergeLounge: {
    url: 'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?auto=format&fit=crop&w=1000&q=75',
    alt: 'Quiet reading salon and private library for resident guests',
  },
};

export const BRAND_COPY = {
  name: 'LuxuryStay Hospitality',
  shortName: 'Luxury Stay',
  tagline: 'Warm hospitality across every property.',
  checkInNote: 'Standard check-in from 2:00 PM',
  checkOutNote: 'Check-out until 12:00 PM',
  conciergeEmail: 'concierge@luxurystay.example',
  conciergePhone: '+971 4 518 0900',
  seoDescription:
    'Book suites, business stays, and full-service hospitality across Dubai, Karachi, and Lahore with LuxuryStay Hospitality.',
};

export const EXPERIENCE_PILLARS = [
  {
    key: 'InRoomDining',
    eyebrow: 'Culinary',
    title: 'Seasonal Table & Cellar',
    description:
      'Ingredient-led regional kitchens, private cellar tastings, and unhurried in-suite breakfast prepared to order.',
    image: CURATED_MEDIA.privateDining,
    href: '/services?category=InRoomDining',
  },
  {
    key: 'Spa',
    eyebrow: 'Thermal Wellness',
    title: 'The Stone Sanctuary',
    description:
      'Mineral plunge pools, cedar saunas, and restorative botanical rituals tailored to your arrival schedule.',
    image: CURATED_MEDIA.spaSanctuary,
    href: '/services?category=Spa',
  },
  {
    key: 'Transport',
    eyebrow: 'Private Arrivals',
    title: 'Chauffeur & Transfers',
    description:
      'Discreet terminal meet-and-greet sedans, lakeside launches, and bespoke regional excursions arranged by our desk.',
    image: CURATED_MEDIA.chauffeurArrival,
    href: '/services?category=Transport',
  },
];

export const ABOUT_PILLARS = [
  {
    title: 'Thoughtful Spaces',
    description:
      'Well-proportioned rooms with natural stone finishes, solid wood detailing, and quiet acoustics for rest or focused work.',
  },
  {
    title: 'Attentive Service',
    description:
      'Front desk and concierge teams who track preferences, airport transfers, and dining timings without getting in the way.',
  },
  {
    title: 'Clear Pricing',
    description:
      'Straightforward seasonal rates, clear cancellation terms, and freshly prepared regional dining with no hidden fees.',
  },
];

export const FAQ_ITEMS = [
  {
    category: 'Reservations & Holds',
    question: 'How long is my selected suite held during online checkout?',
    answer:
      'Once you select a room and rate plan, your inventory is held exclusively for 15 minutes (or the property’s configured hold window) while you add extras, enter guest details, and confirm payment or your Pay at Hotel guarantee.',
  },
  {
    category: 'Reservations & Holds',
    question: 'Can I complete a booking without creating an account first?',
    answer:
      'Yes. Guest checkout only requires your contact details and email address. After confirmation, we send a complimentary guest portal invitation so you may manage requests or download calendar invites at your convenience.',
  },
  {
    category: 'Check-In & Arrival',
    question: 'What are standard check-in and check-out hours?',
    answer:
      'Standard check-in opens at 2:00 PM and check-out is at 12:00 PM local property time. Late departure until 4:00 PM may be added during booking subject to property availability.',
  },
  {
    category: 'Payments & Guarantees',
    question: 'Are card numbers or security codes stored on LuxuryStay servers?',
    answer:
      'No. Card numbers and CVC codes are evaluated once in memory for demonstration and immediately discarded. Only the card brand, last four digits, expiry, and authorisation code are retained for your receipt.',
  },
  {
    category: 'Cancellations & Modifications',
    question: 'How do Flexible and Non-Refundable Saver rates differ?',
    answer:
      'Flexible rates permit complimentary cancellation until the window specified in your rate plan summary (typically 24 to 48 hours prior to arrival). Non-Refundable Saver rates offer preferential nightly savings with full prepayment upon confirmation.',
  },
  {
    category: 'Dining & Wellness',
    question: 'How do I arrange airport chauffeur service or dietary preferences?',
    answer:
      'You can add breakfast, airport transfers, or special dietary requests directly in Step 2 of online booking, or contact the property concierge desk anytime prior to arrival.',
  },
];

export const PRIVACY_SECTIONS = [
  {
    title: 'Information We Collect',
    body: 'When you place a reservation, submit an enquiry, or join our journal, we collect your name, contact details, stay preferences, and explicit consent choices solely to fulfil your stay and hospitality requests.',
  },
  {
    title: 'Identity & Payment Data Protection',
    body: 'Identity document numbers collected at check-in are masked across staff consoles and revealed only under audited permissions. Demo card numbers and CVC codes entered on this website are validated in memory and never stored or logged.',
  },
  {
    title: 'Your Rights & Data Requests',
    body: 'You may request an export of your guest profile and stay history, withdraw marketing consent, or request erasure where legally permitted by contacting our privacy desk or via your Guest Portal.',
  },
  {
    title: 'Essential & Preference Cookies',
    body: 'We use strictly necessary storage for session security, branch preferences, and preserving your in-progress booking wizard across page refreshes. Optional analytics or marketing preferences require your consent.',
  },
];

export const TERMS_SECTIONS = [
  {
    title: 'Reservations & Rate Snapshots',
    body: 'Every confirmed reservation locks a server-calculated price snapshot encompassing nightly rates, applicable seasonal rules, meal supplements, local tourism levies, and taxes as displayed during checkout.',
  },
  {
    title: 'Check-In, Occupancy & Identification',
    body: 'Suites are reserved strictly for the confirmed adult and child occupancy. Guests are requested to present valid photo identification upon arrival at 2:00 PM or later.',
  },
  {
    title: 'Cancellations & No-Show Policy',
    body: 'Cancellation eligibility follows the rate plan policy frozen on your confirmation email. Unarrived reservations past the property arrival cut-off may be marked as no-show with the applicable policy fee.',
  },
  {
    title: 'Demo Payment Notice',
    body: 'Online card payments on this LuxuryStay HMS showcase operate in simulated mode for demonstration only. No real funds are charged or transferred.',
  },
];

export function resolveRoomImage(roomType, fallback = CURATED_MEDIA.royalSuite) {
  const images = roomType?.images || roomType?.gallery || [];
  const primary = images.find((img) => img.isPrimary) || images[0];
  if (primary?.url) {
    return { url: primary.url, alt: primary.alt || `${roomType?.name || 'Suite'} interior` };
  }
  return fallback;
}

export function resolveBranchImage(branch, fallback = CURATED_MEDIA.brandStatement) {
  const gallery = branch?.gallery || [];
  const primary = gallery.find((img) => img.isPrimary) || gallery[0];
  if (primary?.url) {
    return { url: primary.url, alt: primary.alt || `${branch?.name || 'LuxuryStay'} exterior` };
  }
  return fallback;
}
