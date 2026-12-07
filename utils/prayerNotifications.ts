import { Capacitor } from "@capacitor/core";
import {
  LocalNotifications,
  type LocalNotificationSchema,
} from "@capacitor/local-notifications";
import { addStorageData, getPrayerTimes, getStorageData } from "./functions";
import {
  canScheduleExactAlarms,
  IOS_PENDING_LIMIT,
  updateLocalNotifications,
} from "./localNotifications";
import type { SettingsProps } from "./types";

const PRAYERS = [
  { title: "İmsak", keys: ["imsak", "fajr"] },
  { title: "Güneş", keys: ["gunes", "sunrise"] },
  { title: "Öğle", keys: ["ogle", "dhuhr", "zuhr"] },
  { title: "İkindi", keys: ["ikindi", "asr"] },
  { title: "Akşam", keys: ["aksam", "maghrib"] },
  { title: "Yatsı", keys: ["yatsi", "isha"] },
] as const;

type Preference = {
  title: (typeof PRAYERS)[number]["title"];
  checked: boolean;
};

const PREFERENCES_KEY = "notifications";
const CACHE_KEY = "prayerNotificationTimes";
const PRAYER_TYPE = "prayer-time";
const ANDROID_CHANNEL = "prayer-times-azan-v2";
const SOUND = "azan.wav";

type CachedTimes = { districtId: string; fetchedOn: string; data: unknown };

export async function loadPrayerNotificationPreferences() {
  return normalizePreferences(await getStorageData(PREFERENCES_KEY));
}

export function syncPrayerNotifications(preferences?: Preference[]) {
  return updateLocalNotifications(async () => {
    const platform = Capacitor.getPlatform();
    if (platform === "web") {
      if (preferences) throw new Error("Bildirimler mobil uygulamada kullanılabilir.");
      return;
    }

    const choices = preferences ?? await loadPrayerNotificationPreferences();
    const selected = choices.some(({ checked }) => checked);
    if (selected && (await LocalNotifications.checkPermissions()).display !== "granted") {
      if (preferences) throw new Error("Bildirim izni verilmedi.");
      return;
    }

    const { notifications: pending } = await LocalNotifications.getPending();
    const previous = pending.filter(isPrayerNotification);
    let desired: LocalNotificationSchema[] = [];

    if (selected) {
      const settings: SettingsProps | null = await getStorageData("settings");
      const districtId = settings?.district?.IlceID;
      if (!districtId) throw new Error("Lütfen önce ayarlardan ilçe seçiniz.");

      const exact = await canScheduleExactAlarms();
      const slots = platform === "ios"
        ? Math.min(42, IOS_PENDING_LIMIT - (pending.length - previous.length))
        : 180;
      if (slots <= 0) throw new Error("Cihazın bildirim sınırına ulaşıldı.");

      const plan = await loadPlan(String(districtId), choices);
      desired = plan.filter(({ schedule }) => schedule.at.getTime() > Date.now())
        .slice(0, slots)
        .map((notification) => ({
          ...notification,
          extra: {
            type: PRAYER_TYPE,
            districtId: String(districtId),
            exact,
            at: notification.schedule.at.getTime(),
          },
          ...(platform === "ios" ? { sound: SOUND } : { channelId: ANDROID_CHANNEL }),
        }));
      if (desired.length === 0) throw new Error("Planlanabilecek namaz vakti bulunamadı.");
    }

    const desiredIds = new Set(desired.map(({ id }) => id));
    const previousById = new Map(previous.map((notification) => [notification.id, notification]));
    const obsolete = previous.filter(({ id }) => !desiredIds.has(id));
    const changes = desired.filter((notification) => {
      const old = previousById.get(notification.id)?.extra;
      const next = notification.extra;
      return old?.type !== PRAYER_TYPE || old.districtId !== next.districtId ||
        old.exact !== next.exact || old.at !== next.at;
    });

    if (changes.length && platform === "android") {
      await ensurePrayerChannel();
    }

    const cancel = () => LocalNotifications.cancel({
      notifications: obsolete.map(({ id }) => ({ id })),
    });
    const added = changes.filter(({ id }) => !previousById.has(id)).length;
    const needsSpace = platform === "ios" && pending.length + added > IOS_PENDING_LIMIT;
    if (needsSpace && obsolete.length) await cancel();
    if (changes.length) await LocalNotifications.schedule({ notifications: changes });
    if (!needsSpace && obsolete.length) await cancel();

    if (preferences) await addStorageData(PREFERENCES_KEY, choices);
  });
}

export async function sendPrayerTestNotification() {
  const platform = Capacitor.getPlatform();
  if (platform === "web") throw new Error("Bildirimler mobil uygulamada kullanılabilir.");
  if (platform === "android") await ensurePrayerChannel();
  await LocalNotifications.schedule({
    notifications: [{
      id: 2_000_000_000,
      title: "Test bildirimi",
      body: "Bu bir test bildirimidir.",
      ...(platform === "ios" ? { sound: SOUND } : { channelId: ANDROID_CHANNEL }),
    }],
  });
}

function ensurePrayerChannel() {
  return LocalNotifications.createChannel({
    id: ANDROID_CHANNEL,
    name: "Namaz Vakitleri",
    description: "Namaz vakti hatırlatmaları",
    sound: SOUND,
    importance: 4,
    visibility: 1,
    lights: true,
    vibration: true,
  });
}

function normalizePreferences(value: unknown): Preference[] {
  return PRAYERS.map(({ title }) => ({
    title,
    checked: Array.isArray(value) && value.some((setting) =>
      setting?.checked === true && typeof setting.title === "string" &&
      normalizeKey(setting.title) === normalizeKey(title)),
  }));
}

function isPrayerNotification(notification: LocalNotificationSchema) {
  if (notification.extra?.type === PRAYER_TYPE) return true;
  // Older app versions made prayer alarms with untagged IDs below 10000.
  return notification.id >= 0 && notification.id < 10000 &&
    (notification.title === "Namaz Vakti Hatırlatma" ||
      notification.title === "İmsak vakti geldi");
}

type PlannedPrayer = LocalNotificationSchema & { schedule: { at: Date; allowWhileIdle: true } };

async function loadPlan(districtId: string, choices: Preference[]) {
  const stored: CachedTimes | null = await getStorageData(CACHE_KEY);
  const cached = stored?.districtId === districtId ? stored : null;
  const now = new Date();
  const fetchedOn = localDay(now);
  const cachedPlan = planPrayers(cached?.data, choices, now, cached?.fetchedOn);
  if (cached?.fetchedOn === fetchedOn && cachedPlan.length) return cachedPlan;

  try {
    const { status, data } = await getPrayerTimes(districtId);
    const plan = planPrayers(data, choices, new Date(), fetchedOn);
    if (status === 200 && plan.length) {
      await addStorageData(CACHE_KEY, { districtId, fetchedOn, data } satisfies CachedTimes);
      return plan;
    }
  } catch (error) {
    if (!cachedPlan.length) console.warn("Namaz vakitleri alınamadı:", error);
  }
  if (cachedPlan.length) return cachedPlan;
  throw new Error("Güncel namaz vakitleri alınamadı. Lütfen tekrar deneyin.");
}

function planPrayers(raw: unknown, choices: Preference[], now: Date, undatedDay?: string): PlannedPrayer[] {
  const dates = new Map<number, PlannedPrayer>();

  for (const row of prayerRows(raw, undatedDay)) {
    const day = prayerDay(row);
    if (!day) continue;
    const offset = prayerOffset(row);
    const values = new Map(Object.entries(row).map(([key, value]) => [normalizeKey(key), value]));

    PRAYERS.forEach(({ title, keys }, index) => {
      if (!choices[index]?.checked) return;
      const time = keys.map((key) => prayerClock(values.get(key))).find(Boolean);
      if (!time) return;
      const at = new Date(`${day}T${time}:00${offset}`);
      if (at.getTime() <= now.getTime() || Number.isNaN(at.getTime())) return;

      // Day and prayer index give each logical alarm a stable Android-safe ID.
      const id = 1_000_000_000 + Number(day.replace(/-/g, "")) * PRAYERS.length + index;
      dates.set(id, {
        id,
        title: `⏰ ${title}`,
        body: `${title} vakti geldi (${time})`,
        schedule: { at, allowWhileIdle: true },
      });
    });
  }
  return [...dates.values()].sort((a, b) => a.schedule.at.getTime() - b.schedule.at.getTime());
}

function alarmRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function prayerRows(raw: unknown, undatedDay?: string): Record<string, unknown>[] {
  const rows = alarmRecord(raw) ? raw.prayerTimes ?? raw.data : raw;
  if (!Array.isArray(rows)) return [];
  if (rows.length >= PRAYERS.length && rows.slice(0, PRAYERS.length).every((row) => typeof row === "string")) {
    return [{
      MiladiTarihUzunIso8601: undatedDay,
      ...Object.fromEntries(PRAYERS.map(({ keys }, index) => [keys[0], rows[index]])),
    }];
  }
  return rows.filter(alarmRecord);
}

function prayerDay(row: Record<string, unknown>) {
  const iso = [row.MiladiTarihUzunIso8601, row.MiladiTarihKisaIso8601]
    .map((value) => String(value ?? "").match(/^\d{4}-\d{2}-\d{2}(?=T|$)/)?.[0])
    .find(Boolean);
  const local = String(row.MiladiTarihKisa ?? "").match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  const day = iso ?? (local && `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}`);
  if (!day) return null;
  const parsed = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(day) ? day : null;
}

function prayerOffset(row: Record<string, unknown>) {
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

function prayerClock(value: unknown) {
  const parts = String(value ?? "").trim().match(/^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/);
  return parts && Number(parts[1]) < 24 ? `${parts[1].padStart(2, "0")}:${parts[2]}` : null;
}

function localDay(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function normalizeKey(key: string) {
  return key.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i");
}
