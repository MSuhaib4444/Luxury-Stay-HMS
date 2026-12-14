import { AsyncLocalStorage } from 'node:async_hooks';

const RealDate = Date;
const realNow = RealDate.now.bind(RealDate);
const storage = new AsyncLocalStorage();

function currentMs() {
  const store = storage.getStore();
  if (!store) return realNow();
  return store.baseSimMs + (realNow() - store.enteredRealMs);
}

function SimulatedDate(...args) {
  if (!new.target) return new RealDate(currentMs()).toString();
  if (args.length === 0) return new RealDate(currentMs());
  return new RealDate(...args);
}

Object.defineProperty(SimulatedDate, 'name', { value: 'Date' });
SimulatedDate.prototype = RealDate.prototype;
Object.setPrototypeOf(SimulatedDate, RealDate);
SimulatedDate.now = currentMs;

let installed = false;

/**
 * Install the simulated clock. Outside runAt() it behaves identically to the real clock.
 * Inside runAt(), `new Date()` / `Date.now()` advance smoothly from the task's simulated
 * timestamp without overtaking real wall-clock time.
 */
export function installSimulatedClock() {
  if (installed) return;
  installed = true;
  RealDate.now = currentMs;
  globalThis.Date = SimulatedDate;
}

export function uninstallSimulatedClock() {
  if (!installed) return;
  installed = false;
  RealDate.now = realNow;
  globalThis.Date = RealDate;
}

/** Real wall-clock time in ms (never simulated). */
export function realNowMs() {
  return realNow();
}

/** Run an async task whose clock starts at `startMs`. */
export function runAt(startMs, task) {
  const nowReal = realNow();
  return storage.run({ baseSimMs: Math.min(startMs, nowReal), enteredRealMs: nowReal }, task);
}

/** Move the simulated clock of the current task (clamped <= real wall clock). */
export function setSimulatedNow(ms) {
  const store = storage.getStore();
  if (store) {
    const nowReal = realNow();
    store.baseSimMs = Math.min(ms, nowReal);
    store.enteredRealMs = nowReal;
  }
}

/** Run `fn` with the task clock set to `ms` (clamped <= real wall clock). */
export async function atTime(ms, fn) {
  setSimulatedNow(ms);
  return fn();
}
