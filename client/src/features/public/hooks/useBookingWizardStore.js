import { create } from 'zustand';

const WIZARD_STORAGE_KEY = 'ls_booking_wizard_v1';

const DEFAULT_STATE = {
  branchId: '',
  roomTypeId: '',
  ratePlanId: null,
  checkIn: '',
  checkOut: '',
  adults: 2,
  children: 0,
  quantity: 1,
  promoCode: '',
  extras: [], // [{ code, quantity }]
  specialRequests: '',
  contact: {
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
  },
  consents: {
    termsAccepted: false,
    marketingEmail: false,
  },
  holdToken: null,
  holdExpiresAt: null,
  bookingId: null,
  publicAccessToken: null,
  confirmedBooking: null,
  accountInvitation: null,
};

function readPersistedState() {
  if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(WIZARD_STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_STATE,
      ...parsed,
      contact: { ...DEFAULT_STATE.contact, ...(parsed.contact || {}) },
      consents: { ...DEFAULT_STATE.consents, ...(parsed.consents || {}) },
      extras: Array.isArray(parsed.extras) ? parsed.extras : [],
    };
  } catch {
    return DEFAULT_STATE;
  }
}

function persistState(state) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const snapshot = {
      branchId: state.branchId,
      roomTypeId: state.roomTypeId,
      ratePlanId: state.ratePlanId,
      checkIn: state.checkIn,
      checkOut: state.checkOut,
      adults: state.adults,
      children: state.children,
      quantity: state.quantity,
      promoCode: state.promoCode,
      extras: state.extras,
      specialRequests: state.specialRequests,
      contact: state.contact,
      consents: state.consents,
      holdToken: state.holdToken,
      holdExpiresAt: state.holdExpiresAt,
      bookingId: state.bookingId,
      publicAccessToken: state.publicAccessToken,
      confirmedBooking: state.confirmedBooking,
      accountInvitation: state.accountInvitation,
    };
    window.localStorage.setItem(WIZARD_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // quota exceeded or storage blocked - wizard still works in memory
  }
}

export const useBookingWizardStore = create((set, get) => ({
  ...readPersistedState(),

  setSelection(patch) {
    const next = { ...get(), ...patch };
    set(next);
    persistState(next);
  },

  setExtras(extras) {
    const next = { ...get(), extras };
    set(next);
    persistState(next);
  },

  setSpecialRequests(specialRequests) {
    const next = { ...get(), specialRequests };
    set(next);
    persistState(next);
  },

  setContact(contact) {
    const next = { ...get(), contact: { ...get().contact, ...contact } };
    set(next);
    persistState(next);
  },

  setConsents(consents) {
    const next = { ...get(), consents: { ...get().consents, ...consents } };
    set(next);
    persistState(next);
  },

  setHold({ holdToken, holdExpiresAt }) {
    const next = { ...get(), holdToken, holdExpiresAt };
    set(next);
    persistState(next);
  },

  setPreparedBooking({ bookingId, publicAccessToken, holdExpiresAt, holdToken }) {
    const next = {
      ...get(),
      bookingId,
      ...(publicAccessToken ? { publicAccessToken } : {}),
      ...(holdExpiresAt !== undefined ? { holdExpiresAt } : {}),
      ...(holdToken !== undefined ? { holdToken } : {}),
    };
    set(next);
    persistState(next);
  },

  setConfirmedOutcome({ booking, accountInvitation = null }) {
    const next = {
      ...get(),
      confirmedBooking: booking,
      accountInvitation,
      holdToken: null,
      holdExpiresAt: null,
    };
    set(next);
    persistState(next);
  },

  clearHold() {
    const next = {
      ...get(),
      holdToken: null,
      holdExpiresAt: null,
      bookingId: null,
      publicAccessToken: null,
    };
    set(next);
    persistState(next);
  },

  resetWizard() {
    set(DEFAULT_STATE);
    persistState(DEFAULT_STATE);
  },
}));
