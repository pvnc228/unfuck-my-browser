import { charge } from "./generated/umb_wasm.js";
import { MAX_OUTPUT_TOKENS, type Usage } from "./providers.js";

export type Limits = {
  minute?: number; daily?: number; budget?: number;
  inputRate?: number; cacheRate?: number; outputRate?: number; ceiling?: number;
};
export type Ledger = {
  last: number; recent: number[]; day: number; week: number; month: number;
  spent: number; held: number; unknown: number;
};

export function validateLimits(l: Limits) {
  for (const [value, max, min = 1] of [[l.minute, 10000], [l.daily, 10000000], [l.budget, 1e12],
    [l.inputRate, 0xffffffff, 0], [l.cacheRate, 0xffffffff, 0], [l.outputRate, 0xffffffff, 0], [l.ceiling, 0xffffffff]] as const) {
    if (value !== undefined && (!Number.isSafeInteger(value) || value < min || value > max)) throw Error();
  }
  if ((l.inputRate === undefined) !== (l.outputRate === undefined)) throw Error();
}

const day = (t: number) => Math.floor(t / 86400000);
const week = (t: number) => Math.floor((day(t) + 3) / 7);
const month = (t: number) => new Date(t).toISOString().slice(0, 7);

export function currentLedger(old: Ledger | undefined, now: number): Ledger {
  if (old && now < old.last) throw Error();
  const next = { last: now, recent: [] as number[], day: 0, week: 0, month: 0, spent: 0, held: 0, unknown: 0 };
  if (!old) return next;
  next.recent = old.recent.filter(t => t > now - 60000);
  if (day(old.last) === day(now)) next.day = old.day;
  if (week(old.last) === week(now)) next.week = old.week;
  if (month(old.last) === month(now)) {
    next.month = old.month;
    next.spent = old.spent;
    next.held = old.held;
    next.unknown = old.unknown;
  }
  return next;
}

function amount(l: Limits, input: number, output: number, cached = 0) {
  return Number(charge(input - cached, output, l.inputRate!, l.outputRate!, cached, l.cacheRate ?? l.inputRate!));
}

// Called inside the vault queue. Only the aggregate survives a worker restart.
export function admit(book: Ledger, l: Limits, cloud: boolean) {
  if (l.minute && book.recent.length >= l.minute) return "minute";
  if (l.daily && book.day >= l.daily) return "daily";
  const priced = cloud && l.inputRate !== undefined && l.outputRate !== undefined;
  const ceiling = l.ceiling;
  const bounded = priced && ceiling !== undefined;
  const hold = bounded ? amount(l, ceiling, MAX_OUTPUT_TOKENS, (l.cacheRate ?? 0) > l.inputRate! ? ceiling : 0) : 0;
  if (cloud && l.budget) {
    if (!bounded || book.unknown) return "unknown";
    if (book.spent + book.held + hold > l.budget) return "budget";
  }
  if (!Number.isSafeInteger(book.held + hold)) throw Error();
  book.held += hold;
  if (cloud && !bounded) book.unknown++;
  book.recent.push(book.last);
  if (book.recent.length > 10000) book.recent.shift();
  book.day++;
  book.week++;
  book.month++;
  const period = month(book.last);
  return (latest: Ledger, usage: Usage) => {
    if (!priced || month(latest.last) !== period) return;
    const cost = amount(l, usage.input, usage.output, usage.cached);
    if (!Number.isSafeInteger(latest.spent + cost)) throw Error();
    latest.spent += cost;
    if (bounded) latest.held -= hold;
    else latest.unknown--;
    // The configured contract no longer bounds subsequent requests.
    if ((l.ceiling && usage.input > l.ceiling) || usage.output > MAX_OUTPUT_TOKENS) latest.unknown++;
  };
}
