import { addDays, format, parseISO } from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

export const CLINIC_TZ = process.env.NEXT_PUBLIC_CLINIC_TIMEZONE || "Asia/Kolkata";

/** Display helpers: always render in the clinic timezone (never the viewer's). */
export const fmtDate = (iso: string) => formatInTimeZone(iso, CLINIC_TZ, "EEE d MMM yyyy");
export const fmtTime = (iso: string) => formatInTimeZone(iso, CLINIC_TZ, "HH:mm");
export const fmtDateTime = (iso: string) => formatInTimeZone(iso, CLINIC_TZ, "EEE d MMM, HH:mm");
export const fmtDayKey = (iso: string) => formatInTimeZone(iso, CLINIC_TZ, "yyyy-MM-dd");
export const fmtRange = (start: string, end: string) => `${fmtTime(start)}–${fmtTime(end)}`;

/** "2026-12-09" for the current moment in the clinic timezone. */
export const todayInClinic = () => formatInTimeZone(new Date(), CLINIC_TZ, "yyyy-MM-dd");

/** UTC instant for a clinic-local date + time ("2026-12-09", "09:30"). */
export function clinicToUtc(date: string, time = "00:00"): string {
  return fromZonedTime(`${date}T${time}:00`, CLINIC_TZ).toISOString();
}

export const addDaysStr = (date: string, n: number) => format(addDays(parseISO(date), n), "yyyy-MM-dd");

/** Monday of the ISO week that contains `date`. */
export function weekStartOf(date: string): string {
  const d = parseISO(date);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  return addDaysStr(date, -dow);
}

/** [start, end) UTC instants of a clinic-local date range (inclusive of toDate). */
export function clinicRange(fromDate: string, toDate: string) {
  return { from: clinicToUtc(fromDate), to: clinicToUtc(addDaysStr(toDate, 1)) };
}

export const WEEKDAYS = [
  { value: 1, label: "Mon" }, { value: 2, label: "Tue" }, { value: 3, label: "Wed" },
  { value: 4, label: "Thu" }, { value: 5, label: "Fri" }, { value: 6, label: "Sat" }, { value: 7, label: "Sun" },
];
