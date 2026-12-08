import type { AvailabilityWindow } from "@/db/schema";

export const BOOKING_DAYS_AHEAD = 14;

export function isValidTimeZone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

interface LocalParts {
  year: number;
  month: number;
  day: number;
  weekday: number;
  hour: number;
  minute: number;
  second: number;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function localParts(instant: number, timezone: string): LocalParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "0";
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    weekday: WEEKDAYS.indexOf(get("weekday")),
    hour: Number(get("hour")) % 24,
    minute: Number(get("minute")),
    second: Number(get("second")),
  };
}

function offsetAt(instant: number, timezone: string): number {
  const p = localParts(instant, timezone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** The instant a wall-clock time in a time zone names. */
export function zonedTime(
  year: number,
  month: number,
  day: number,
  minutes: number,
  timezone: string,
): number {
  const guess = Date.UTC(year, month - 1, day, 0, minutes);
  const first = guess - offsetAt(guess, timezone);
  return guess - offsetAt(first, timezone);
}

function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export interface SlotRules {
  availability: AvailabilityWindow[];
  timezone: string;
  duration: number;
  noticeHours: number;
}

/** Open slot starts (ISO, UTC) over the next two weeks, minus the busy ranges. */
export function openSlots(
  rules: SlotRules,
  now: number,
  busy: { start: number; end: number }[],
  days = BOOKING_DAYS_AHEAD,
): string[] {
  const earliest = now + rules.noticeHours * 3600000;
  const seen = new Set<string>();
  const slots: string[] = [];
  for (let offset = 0; offset <= days; offset++) {
    const date = localParts(now + offset * 86400000, rules.timezone);
    const key = `${date.year}-${date.month}-${date.day}`;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const window of rules.availability) {
      if (window.day !== date.weekday) continue;
      const end = toMinutes(window.end);
      for (let t = toMinutes(window.start); t + rules.duration <= end; t += rules.duration) {
        const start = zonedTime(date.year, date.month, date.day, t, rules.timezone);
        const finish = start + rules.duration * 60000;
        if (start < earliest) continue;
        if (busy.some((b) => b.start < finish && start < b.end)) continue;
        slots.push(new Date(start).toISOString());
      }
    }
  }
  return [...new Set(slots)].sort();
}
