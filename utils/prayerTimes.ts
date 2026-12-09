import type { PrayerTimesProps } from "./types";

export const PRAYERS = [
  { field: "Imsak", title: "İmsak", keys: ["imsak", "fajr"] },
  { field: "Gunes", title: "Güneş", keys: ["gunes", "sunrise"] },
  { field: "Ogle", title: "Öğle", keys: ["ogle", "dhuhr", "zuhr"] },
  { field: "Ikindi", title: "İkindi", keys: ["ikindi", "asr"] },
  { field: "Aksam", title: "Akşam", keys: ["aksam", "maghrib"] },
  { field: "Yatsi", title: "Yatsı", keys: ["yatsi", "isha"] },
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function prayerRows(raw: unknown, undatedDay?: string): Record<string, unknown>[] {
  const rows = isRecord(raw) ? raw.prayerTimes ?? raw.data : raw;
  if (!Array.isArray(rows)) return [];
  if (undatedDay && rows.length >= PRAYERS.length &&
      rows.slice(0, PRAYERS.length).every((row) => typeof row === "string")) {
    return [{
      MiladiTarihUzunIso8601: undatedDay,
      ...Object.fromEntries(PRAYERS.map(({ keys }, index) => [keys[0], rows[index]])),
    }];
  }
  return rows.filter(isRecord);
}

export function prayerDay(row: Record<string, unknown>) {
  const iso = [row.MiladiTarihUzunIso8601, row.MiladiTarihKisaIso8601]
    .map((value) => String(value ?? "").match(/^\d{4}-\d{2}-\d{2}(?=T|$)/)?.[0])
    .find(Boolean);
  const local = String(row.MiladiTarihKisa ?? "").match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  const day = iso ?? (local && `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}`);
  if (!day) return null;
  const parsed = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(day) ? day : null;
}

export function prayerOffset(row: Record<string, unknown>) {
  const hours = Number(row.GreenwichOrtalamaZamani);
  if (row.GreenwichOrtalamaZamani != null && row.GreenwichOrtalamaZamani !== "" &&
      Number.isFinite(hours) && Math.abs(hours) <= 14) {
    const minutes = Math.round(Math.abs(hours) * 60);
    return `${hours < 0 ? "-" : "+"}${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  }
  return [row.MiladiTarihUzunIso8601, row.MiladiTarihKisaIso8601]
    .map((value) => String(value ?? "").match(/(Z|[+-]\d{2}:\d{2})$/)?.[0])
    .find(Boolean) ?? "";
}

export function prayerClock(value: unknown) {
  const parts = String(value ?? "").trim().match(/^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/);
  return parts && Number(parts[1]) < 24 ? `${parts[1].padStart(2, "0")}:${parts[2]}` : null;
}

export function localDay(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function readPrayerTimetable(data: unknown) {
  const days = new Map<string, Partial<PrayerTimesProps>>();
  const times: { name: string; time: string; at: number }[] = [];
  for (const row of prayerRows(data)) {
    const day = prayerDay(row);
    if (!day) continue;
    days.set(day, row as Partial<PrayerTimesProps>);
    const offset = prayerOffset(row);
    for (const { field, title } of PRAYERS) {
      const time = prayerClock(row[field]);
      if (!time) continue;
      const at = new Date(`${day}T${time}:00${offset}`).getTime();
      if (!Number.isNaN(at)) times.push({ name: title, time, at });
    }
  }
  times.sort((a, b) => a.at - b.at);
  return { days, times };
}
