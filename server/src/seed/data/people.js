/** Staff roster and guest pool for the demo chain. */

export const ROLE_DESCRIPTIONS = {
  'Super Admin':
    'Full multi-branch control: system settings, roles, audit logs, GDPR privacy, backups and all operations.',
  'Branch Manager':
    'Oversees branch KPIs, pricing approvals, high-value refunds, complaint follow-ups and team schedules.',
  Receptionist:
    'Manages reservations, room assignments, front desk check-in/check-out, folios and wake-up calls.',
  'Housekeeping Supervisor':
    'Assigns housekeeping shifts, inspects finished rooms, and manages linen supplies and deep-clean plans.',
  'Housekeeping Staff':
    'Completes assigned cleaning checklists, updates room status, logs DND skips and flags repairs.',
  'Maintenance Technician':
    'Handles assigned repair tickets, logs parts and labour, and updates room maintenance status.',
  Accountant:
    'Manages folios, cash-ups, bank transfers, corporate city ledger, invoices, credit notes, refunds and night audit.',
  'Service Staff':
    'Fulfils room service, dining, spa, laundry and chauffeur orders and monitors scheduled wake-up calls.',
  Guest:
    'Views personal stays, completes pre-check-in, requests room services, settles folios and redeems loyalty points.',
};

export const ROLE_LANDING_PAGES = {
  'Super Admin': '/console/dashboard',
  'Branch Manager': '/console/dashboard',
  Receptionist: '/console/front-desk',
  'Housekeeping Supervisor': '/console/housekeeping',
  'Housekeeping Staff': '/console/housekeeping',
  'Maintenance Technician': '/console/maintenance',
  Accountant: '/console/finance',
  'Service Staff': '/console/services',
  Guest: '/portal',
};

export const SUPER_ADMIN = {
  roleName: 'Super Admin',
  firstName: 'Ibrahim',
  lastName: 'Sheikh',
  email: 'admin@luxurystay.example',
  phone: '+92 300 8201001',
  jobTitle: 'Group Operations Director',
};

const mk = (roleName, firstName, lastName, email, jobTitle, extra = {}) => ({
  roleName,
  firstName,
  lastName,
  email: `${email}@luxurystay.example`,
  jobTitle,
  ...extra,
});

export const STAFF_BY_BRANCH = {
  KHI: [
    mk('Branch Manager', 'Farhan', 'Siddiqui', 'manager.khi', 'General Manager, Karachi'),
    mk('Receptionist', 'Sana', 'Malik', 'reception1.khi', 'Front Desk Agent'),
    mk('Receptionist', 'Danish', 'Qureshi', 'reception2.khi', 'Front Desk Agent'),
    mk('Housekeeping Supervisor', 'Rubina', 'Fatima', 'hk.supervisor.khi', 'Executive Housekeeper'),
    mk('Housekeeping Staff', 'Shabana', 'Bibi', 'housekeeper1.khi', 'Room Attendant'),
    mk('Housekeeping Staff', 'Imtiaz', 'Hussain', 'housekeeper2.khi', 'Room Attendant'),
    mk('Housekeeping Staff', 'Nasreen', 'Akhtar', 'housekeeper3.khi', 'Room Attendant'),
    mk('Housekeeping Staff', 'Kamran', 'Ali', 'housekeeper4.khi', 'Room Attendant'),
    mk(
      'Maintenance Technician',
      'Arif',
      'Mehmood',
      'technician1.khi',
      'Electrical and HVAC Technician',
      { specialties: ['Electrical', 'HVAC'] }
    ),
    mk(
      'Maintenance Technician',
      'Zubair',
      'Shaikh',
      'technician2.khi',
      'Plumbing and Carpentry Technician',
      { specialties: ['Plumbing', 'Carpentry', 'General'] }
    ),
    mk('Accountant', 'Mehwish', 'Rizvi', 'accountant.khi', 'Finance Controller'),
    mk('Service Staff', 'Bilal', 'Ahmed', 'roomservice.khi', 'In-Room Dining Captain', {
      specialties: ['Kitchen'],
    }),
    mk(
      'Service Staff',
      'Hina',
      'Soomro',
      'concierge.khi',
      'Spa, Laundry and Transport Coordinator',
      { specialties: ['Spa', 'Laundry', 'Transport'] }
    ),
  ],
  LHE: [
    mk('Branch Manager', 'Omar', 'Butt', 'manager.lhe', 'General Manager, Lahore'),
    mk('Receptionist', 'Ayesha', 'Chaudhry', 'reception1.lhe', 'Front Desk Agent'),
    mk('Receptionist', 'Hassan', 'Raza', 'reception2.lhe', 'Front Desk Agent'),
    mk('Housekeeping Supervisor', 'Nadia', 'Perveen', 'hk.supervisor.lhe', 'Executive Housekeeper'),
    mk('Housekeeping Staff', 'Saima', 'Kausar', 'housekeeper1.lhe', 'Room Attendant'),
    mk('Housekeeping Staff', 'Tariq', 'Mehmood', 'housekeeper2.lhe', 'Room Attendant'),
    mk('Housekeeping Staff', 'Rabia', 'Khatoon', 'housekeeper3.lhe', 'Room Attendant'),
    mk('Housekeeping Staff', 'Waqas', 'Ahmed', 'housekeeper4.lhe', 'Room Attendant'),
    mk(
      'Maintenance Technician',
      'Adeel',
      'Anwar',
      'technician1.lhe',
      'Electrical and HVAC Technician',
      { specialties: ['Electrical', 'HVAC'] }
    ),
    mk(
      'Maintenance Technician',
      'Shahid',
      'Iqbal',
      'technician2.lhe',
      'Plumbing and Carpentry Technician',
      { specialties: ['Plumbing', 'Carpentry', 'General'] }
    ),
    mk('Accountant', 'Fiza', 'Naveed', 'accountant.lhe', 'Finance Controller'),
    mk('Service Staff', 'Junaid', 'Sheikh', 'roomservice.lhe', 'In-Room Dining Captain', {
      specialties: ['Kitchen'],
    }),
    mk(
      'Service Staff',
      'Maria',
      'Tariq',
      'concierge.lhe',
      'Spa, Laundry and Transport Coordinator',
      { specialties: ['Spa', 'Laundry', 'Transport'] }
    ),
  ],
  DXB: [
    mk('Branch Manager', 'Khalid', 'Al Suwaidi', 'manager.dxb', 'General Manager, Dubai'),
    mk('Receptionist', 'Layla', 'Haddad', 'reception1.dxb', 'Front Desk Agent'),
    mk('Receptionist', 'Rohan', 'Mehta', 'reception2.dxb', 'Front Desk Agent'),
    mk('Housekeeping Supervisor', 'Maria', 'Santos', 'hk.supervisor.dxb', 'Executive Housekeeper'),
    mk('Housekeeping Staff', 'Joseph', 'Reyes', 'housekeeper1.dxb', 'Room Attendant'),
    mk('Housekeeping Staff', 'Anjali', 'Perera', 'housekeeper2.dxb', 'Room Attendant'),
    mk('Housekeeping Staff', 'Sunil', 'Fernando', 'housekeeper3.dxb', 'Room Attendant'),
    mk('Housekeeping Staff', 'Grace', 'Mwangi', 'housekeeper4.dxb', 'Room Attendant'),
    mk(
      'Maintenance Technician',
      'Vikram',
      'Nair',
      'technician1.dxb',
      'Electrical and HVAC Technician',
      { specialties: ['Electrical', 'HVAC'] }
    ),
    mk(
      'Maintenance Technician',
      'Ahmed',
      'Nasser',
      'technician2.dxb',
      'Plumbing and Carpentry Technician',
      { specialties: ['Plumbing', 'Carpentry', 'General'] }
    ),
    mk('Accountant', 'Priya', 'Menon', 'accountant.dxb', 'Finance Controller'),
    mk('Service Staff', 'Mohammed', 'Salem', 'roomservice.dxb', 'In-Room Dining Captain', {
      specialties: ['Kitchen'],
    }),
    mk(
      'Service Staff',
      'Fatima',
      'Al Zaabi',
      'concierge.dxb',
      'Spa, Laundry and Transport Coordinator',
      { specialties: ['Spa', 'Laundry', 'Transport'] }
    ),
  ],
};

const MAIL = '@guestmail.example';

// Sample guest accounts with portal logins covering common booking/folio states
export const GUEST_PERSONAS = [
  {
    key: 'regular',
    firstName: 'Hamza',
    lastName: 'Qureshi',
    email: `hamza.qureshi${MAIL}`,
    phone: '+92 321 4451890',
    nationality: 'Pakistani',
    label: 'Regular guest with past stays',
    story:
      'Four completed stays at Karachi and Lahore, one feedback review and an invoice archive.',
  },
  {
    key: 'gold',
    firstName: 'Eleanor',
    lastName: 'Whitfield',
    email: `eleanor.whitfield${MAIL}`,
    phone: '+44 7700 900418',
    nationality: 'British',
    vipTier: 'Gold',
    label: 'Gold loyalty guest',
    story:
      'Frequent traveller across all three cities with a Gold loyalty tier and points to redeem.',
  },
  {
    key: 'upcoming',
    firstName: 'Zainab',
    lastName: 'Farooqui',
    email: `zainab.farooqui${MAIL}`,
    phone: '+92 333 7712046',
    nationality: 'Pakistani',
    label: 'Guest with an upcoming booking',
    story: 'Confirmed Lahore stay in the next fortnight, ready for portal pre-check-in.',
  },
  {
    key: 'inhouse',
    firstName: 'Rashid',
    lastName: 'Al Mansoori',
    email: `rashid.almansoori${MAIL}`,
    phone: '+971 50 661 4420',
    nationality: 'Emirati',
    label: 'Guest currently in-house',
    story: 'Checked in at Dubai with an open folio, a room-service order and a wake-up call.',
  },
  {
    key: 'unpaid',
    firstName: 'Imran',
    lastName: 'Baig',
    email: `imran.baig${MAIL}`,
    phone: '+92 345 9023371',
    nationality: 'Pakistani',
    label: 'Guest with an unpaid invoice',
    story: 'Checked out of Karachi with an approved balance override; the invoice is still due.',
  },
];

const POOL = {
  Pakistani: {
    country: 'Pakistan',
    phone: '+92 3',
    male: [
      'Ahmed',
      'Ali',
      'Usman',
      'Bilal',
      'Hassan',
      'Faisal',
      'Kamran',
      'Saad',
      'Taimur',
      'Waleed',
      'Zeeshan',
      'Omer',
      'Adnan',
      'Salman',
      'Rizwan',
      'Junaid',
    ],
    female: [
      'Ayesha',
      'Fatima',
      'Maryam',
      'Sadia',
      'Hira',
      'Noor',
      'Mahnoor',
      'Saba',
      'Amna',
      'Rabia',
      'Sana',
      'Iqra',
    ],
    last: [
      'Khan',
      'Sheikh',
      'Malik',
      'Chaudhry',
      'Siddiqui',
      'Butt',
      'Mirza',
      'Hashmi',
      'Raza',
      'Abbasi',
      'Memon',
      'Jamali',
      'Lodhi',
      'Bhatti',
      'Zaidi',
    ],
    count: 31,
    idType: 'NationalID',
  },
  British: {
    country: 'United Kingdom',
    phone: '+44 7700 9',
    male: ['James', 'Oliver', 'Harry', 'George', 'Thomas', 'William', 'Callum'],
    female: ['Charlotte', 'Amelia', 'Isla', 'Poppy', 'Harriet', 'Imogen', 'Florence'],
    last: [
      'Hargreaves',
      'Pemberton',
      'Ashworth',
      'Thornton',
      'Fairbanks',
      'Sutherland',
      'Blackwood',
      'Cartwright',
    ],
    count: 8,
    idType: 'Passport',
  },
  Emirati: {
    country: 'United Arab Emirates',
    phone: '+971 50 ',
    male: ['Khalid', 'Saeed', 'Hamdan', 'Majid', 'Sultan', 'Obaid'],
    female: ['Mariam', 'Shamsa', 'Latifa', 'Aisha', 'Noura'],
    last: ['Al Nuaimi', 'Al Shamsi', 'Al Falasi', 'Al Ketbi', 'Al Dhaheri', 'Al Mazrouei'],
    count: 7,
    idType: 'NationalID',
  },
  Saudi: {
    country: 'Saudi Arabia',
    phone: '+966 55 ',
    male: ['Abdullah', 'Fahad', 'Turki', 'Nasser', 'Faisal'],
    female: ['Reem', 'Lama', 'Dalal'],
    last: ['Al Otaibi', 'Al Qahtani', 'Al Harbi', 'Al Ghamdi', 'Al Zahrani'],
    count: 5,
    idType: 'Passport',
  },
  American: {
    country: 'United States',
    phone: '+1 415 55',
    male: ['Michael', 'Daniel', 'Ryan', 'Nathan'],
    female: ['Emily', 'Jessica', 'Rachel', 'Megan'],
    last: ['Bennett', 'Caldwell', 'Hoffman', 'Lawson', 'Prescott', 'Whitaker'],
    count: 5,
    idType: 'Passport',
  },
  Indian: {
    country: 'India',
    phone: '+91 98',
    male: ['Rahul', 'Arjun', 'Vikram', 'Sanjay'],
    female: ['Priya', 'Neha', 'Kavya', 'Divya'],
    last: ['Mehta', 'Kapoor', 'Iyer', 'Reddy', 'Banerjee', 'Gupta'],
    count: 5,
    idType: 'Passport',
  },
  German: {
    country: 'Germany',
    phone: '+49 151 ',
    male: ['Lukas', 'Jonas', 'Felix'],
    female: ['Anna', 'Lena', 'Marie'],
    last: ['Becker', 'Schneider', 'Hofmann', 'Wagner'],
    count: 3,
    idType: 'Passport',
  },
  Chinese: {
    country: 'China',
    phone: '+86 138 ',
    male: ['Wei', 'Jun', 'Hao'],
    female: ['Mei', 'Lin', 'Xiu'],
    last: ['Zhang', 'Wang', 'Liu', 'Chen'],
    count: 3,
    idType: 'Passport',
  },
  Turkish: {
    country: 'Turkey',
    phone: '+90 532 ',
    male: ['Emre', 'Murat'],
    female: ['Elif', 'Zeynep'],
    last: ['Yilmaz', 'Demir', 'Kaya'],
    count: 2,
    idType: 'Passport',
  },
  Canadian: {
    country: 'Canada',
    phone: '+1 604 55',
    male: ['Liam', 'Noah'],
    female: ['Chloe', 'Olivia'],
    last: ['Tremblay', 'MacDonald', 'Gagnon'],
    count: 2,
    idType: 'Passport',
  },
};

const DIETARY = ['Halal', 'Vegetarian', 'Gluten-free', 'No shellfish', 'Lactose-free'];
const PILLOWS = ['Firm', 'Soft', 'Hypoallergenic', 'Memory foam'];
const OCCASIONS = ['Anniversary', 'Birthday', 'Honeymoon', 'Business trip'];
const NOTES = [
  'Prefers a quiet room away from the lift.',
  'Likes the room pre-cooled to 21°C before arrival.',
  'Travels with a small child; please add a cot.',
  'Enjoys early breakfast at 6:30 AM.',
  'Allergic to feather pillows.',
  'Regularly asks for a late check-out.',
  '',
  '',
  '',
];

/** Build the 80-guest pool deterministically from the shared RNG. */
export function buildGuestPool(rng) {
  const guests = [];
  const usedEmails = new Set(GUEST_PERSONAS.map((p) => p.email));

  const base = (profile) => ({
    ...profile,
    preferences: {
      bedType: rng.pick(['King', 'Twin', 'King']),
      floorPreference: rng.pick(['High floor', 'Low floor', 'No preference']),
      pillowType: rng.pick(PILLOWS),
      quietRoom: rng.chance(0.3),
      dietary: rng.chance(0.55) ? [rng.pick(DIETARY)] : [],
      occasions: rng.chance(0.2) ? [rng.pick(OCCASIONS)] : [],
      language:
        profile.nationality === 'German'
          ? 'German'
          : profile.nationality === 'Chinese'
            ? 'Mandarin'
            : 'English',
      notes: rng.pick(NOTES),
    },
  });

  for (const persona of GUEST_PERSONAS) {
    guests.push(
      base({
        ...persona,
        idType: persona.nationality === 'Pakistani' ? 'NationalID' : 'Passport',
        persona: persona.key,
      })
    );
  }

  for (const [nationality, spec] of Object.entries(POOL)) {
    let made = guests.filter((g) => g.nationality === nationality).length;
    while (made < spec.count) {
      const female = rng.chance(0.42);
      const firstName = rng.pick(female ? spec.female : spec.male);
      const lastName = rng.pick(spec.last);
      const email = `${firstName}.${lastName}`.toLowerCase().replace(/\s+/g, '') + MAIL;
      if (usedEmails.has(email)) continue;
      usedEmails.add(email);
      made += 1;
      guests.push(
        base({
          firstName,
          lastName,
          email,
          phone: `${spec.phone}${String(rng.int(1000000, 9999999))}`.slice(0, 18),
          nationality,
          idType: spec.idType,
        })
      );
    }
  }

  const vipTiers = ['Silver', 'Silver', 'Gold', 'Gold', 'Patron', 'Silver'];
  const candidates = guests.filter((g) => !g.persona && !g.vipTier);
  vipTiers.forEach((tier, index) => {
    const g = candidates[index * 5];
    if (g) g.vipTier = tier;
  });

  return guests;
}

/** Duplicate profiles used to demonstrate the merge tool. `of` names the primary guest. */
export const DUPLICATE_PROFILES = [
  {
    firstName: 'Muhammad Usman',
    lastName: 'Tariq',
    email: `usman.tariq.work${MAIL}`,
    phone: '+92 300 2345678',
    nationality: 'Pakistani',
    idType: 'NationalID',
    primary: {
      firstName: 'Usman',
      lastName: 'Tariq',
      email: `usman.tariq${MAIL}`,
      phone: '+92 300 2345678',
    },
  },
  {
    firstName: 'Sara',
    lastName: 'Mitchel',
    email: `sara.mitchel${MAIL}`,
    phone: '+44 7700 900552',
    nationality: 'British',
    idType: 'Passport',
    primary: {
      firstName: 'Sarah',
      lastName: 'Mitchell',
      email: `sarah.mitchell${MAIL}`,
      phone: '+44 7700 900552',
    },
  },
  {
    firstName: 'Ahmad',
    lastName: 'Alhashimi',
    email: `ahmad.alhashimi${MAIL}`,
    phone: '+971 55 301 7788',
    nationality: 'Emirati',
    idType: 'NationalID',
    primary: {
      firstName: 'Ahmed',
      lastName: 'Al Hashimi',
      email: `ahmed.alhashimi${MAIL}`,
      phone: '+971 55 301 7788',
    },
  },
  {
    firstName: 'Anjali',
    lastName: 'Sharma',
    email: `anjali.sharma.office${MAIL}`,
    phone: '+91 98 7654 3210',
    nationality: 'Indian',
    idType: 'Passport',
    primary: {
      firstName: 'Anjali',
      lastName: 'Sharma',
      email: `anjali.sharma${MAIL}`,
      phone: '+91 98 7654 3210',
    },
  },
];

export const FLAGGED_GUEST = {
  firstName: 'Gareth',
  lastName: 'Holloway',
  email: `gareth.holloway${MAIL}`,
  phone: '+44 7700 900763',
  nationality: 'British',
  idType: 'Passport',
  reason:
    'Property damage in room and unpaid minibar charges during a Karachi stay in September. Manager decision: do not rent until the account is settled.',
};
