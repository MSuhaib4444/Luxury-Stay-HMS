export const ROOM_STATUSES = [
  'Available',
  'Reserved',
  'Occupied',
  'Dirty',
  'Cleaning',
  'Ready',
  'Maintenance',
  'Out of Order',
];

const SYSTEM_ROLES = [
  'Super Admin',
  'Branch Manager',
  'Receptionist',
  'Housekeeping Supervisor',
  'Housekeeping Staff',
  'Maintenance Technician',
  'Accountant',
  'Service Staff',
  'Guest',
];

export const ROOM_STATUS_TRANSITIONS = {
  Available: {
    Reserved: ['Super Admin', 'Branch Manager', 'Receptionist'],
    Occupied: ['Super Admin', 'Branch Manager', 'Receptionist'],
    Dirty: [
      'Super Admin',
      'Branch Manager',
      'Receptionist',
      'Housekeeping Supervisor',
      'Housekeeping Staff',
    ],
    Maintenance: [
      'Super Admin',
      'Branch Manager',
      'Housekeeping Supervisor',
      'Maintenance Technician',
    ],
    'Out of Order': ['Super Admin', 'Branch Manager', 'Maintenance Technician'],
  },
  Reserved: {
    Available: ['Super Admin', 'Branch Manager', 'Receptionist'],
    Occupied: ['Super Admin', 'Branch Manager', 'Receptionist'],
    Maintenance: ['Super Admin', 'Branch Manager', 'Maintenance Technician'],
    'Out of Order': ['Super Admin', 'Branch Manager'],
  },
  Occupied: {
    Dirty: ['Super Admin', 'Branch Manager', 'Receptionist'],
  },
  Dirty: {
    Cleaning: ['Super Admin', 'Branch Manager', 'Housekeeping Supervisor', 'Housekeeping Staff'],
    Maintenance: [
      'Super Admin',
      'Branch Manager',
      'Housekeeping Supervisor',
      'Maintenance Technician',
    ],
    'Out of Order': ['Super Admin', 'Branch Manager', 'Maintenance Technician'],
  },
  Cleaning: {
    Ready: ['Super Admin', 'Branch Manager', 'Housekeeping Supervisor'],
    Dirty: ['Super Admin', 'Branch Manager', 'Housekeeping Supervisor', 'Housekeeping Staff'],
    Maintenance: [
      'Super Admin',
      'Branch Manager',
      'Housekeeping Supervisor',
      'Maintenance Technician',
    ],
    'Out of Order': ['Super Admin', 'Branch Manager', 'Maintenance Technician'],
  },
  Ready: {
    Available: ['Super Admin', 'Branch Manager', 'Receptionist', 'Housekeeping Supervisor'],
    Reserved: ['Super Admin', 'Branch Manager', 'Receptionist'],
    Occupied: ['Super Admin', 'Branch Manager', 'Receptionist'],
    Dirty: ['Super Admin', 'Branch Manager', 'Receptionist', 'Housekeeping Supervisor'],
    Maintenance: [
      'Super Admin',
      'Branch Manager',
      'Housekeeping Supervisor',
      'Maintenance Technician',
    ],
    'Out of Order': ['Super Admin', 'Branch Manager', 'Maintenance Technician'],
  },
  Maintenance: {
    Dirty: ['Super Admin', 'Branch Manager', 'Maintenance Technician', 'Housekeeping Supervisor'],
    Ready: ['Super Admin', 'Branch Manager', 'Maintenance Technician', 'Housekeeping Supervisor'],
    'Out of Order': ['Super Admin', 'Branch Manager', 'Maintenance Technician'],
  },
  'Out of Order': {
    Dirty: ['Super Admin', 'Branch Manager', 'Maintenance Technician'],
    Maintenance: ['Super Admin', 'Branch Manager', 'Maintenance Technician'],
    Available: ['Super Admin', 'Branch Manager'],
  },
};

export function getAllowedClientTransitions(fromStatus, roleName = '', permissions = []) {
  const edges = ROOM_STATUS_TRANSITIONS[fromStatus] || {};
  return Object.keys(edges).filter((toStatus) => {
    if (!roleName) return false;
    if (SYSTEM_ROLES.includes(roleName)) {
      return edges[toStatus].includes(roleName);
    }
    return permissions.includes('rooms.status');
  });
}

export const ROOM_TRANSITION_LABELS = {
  Available: 'Release as Available',
  Reserved: 'Mark Reserved',
  Occupied: 'Check In (Occupied)',
  Dirty: 'Mark Dirty',
  Cleaning: 'Start Cleaning',
  Ready: 'Pass Inspection (Ready)',
  Maintenance: 'Send to Maintenance',
  'Out of Order': 'Place Out of Order',
};

export const ROOM_RACK_TILE_STYLES = {
  Available: {
    tile: 'border-success/45 bg-success/10 text-ink hover:border-success',
    subtext: 'text-slate',
    dot: 'bg-success border-success',
  },
  Reserved: {
    tile: 'border-info/45 bg-info/10 text-ink hover:border-info',
    subtext: 'text-slate',
    dot: 'bg-info border-info',
  },
  Occupied: {
    tile: 'border-gold bg-navy text-ivory hover:border-gold-light',
    subtext: 'text-sand/85',
    dot: 'bg-navy border-gold',
  },
  Dirty: {
    tile: 'border-warning/50 bg-warning/12 text-ink hover:border-warning',
    subtext: 'text-slate',
    dot: 'bg-warning border-warning',
  },
  Cleaning: {
    tile: 'border-gold-light bg-gold-light/25 text-ink hover:border-gold',
    subtext: 'text-slate',
    dot: 'bg-gold-light border-gold',
  },
  Ready: {
    tile: 'border-success border-2 bg-white text-ink hover:bg-success/5',
    subtext: 'text-slate',
    dot: 'bg-white border-2 border-success',
  },
  Maintenance: {
    tile: 'border-muted/50 bg-muted/14 text-ink hover:border-muted',
    subtext: 'text-slate',
    dot: 'bg-muted border-muted',
  },
  'Out of Order': {
    tile: 'border-danger/55 bg-danger/12 text-ink hover:border-danger',
    subtext: 'text-slate',
    dot: 'bg-danger border-danger',
  },
};
