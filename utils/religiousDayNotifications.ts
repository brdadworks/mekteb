import { Capacitor } from "@capacitor/core";
import { LocalNotifications, type LocalNotificationSchema } from "@capacitor/local-notifications";
import {
  ozelGunler_2025,
  ozelGunler_2026,
  ozelGunler_2027,
  ozelGunler_2028,
  ozelGunler_2029,
  ozelGunler_2030,
} from "../data/dini-gunler";
import {
  ALERT_PRESENTATION_VERSION,
  ensureNotificationChannel,
  IOS_PENDING_LIMIT,
  notificationPresentation,
  updateLocalNotifications,
} from "./localNotifications";
import { addStorageData, getStorageData } from "./functions";

export const religiousDaysByYear: Record<string, typeof ozelGunler_2025> = {
  "2025": ozelGunler_2025,
  "2026": ozelGunler_2026,
  "2027": ozelGunler_2027,
  "2028": ozelGunler_2028,
  "2029": ozelGunler_2029,
  "2030": ozelGunler_2030,
};

const RELIGIOUS_DAY_TYPE = "religious-day";
const BULK_SELECTION_KEY = "religiousDayBulkSelection";
export type ReligiousDay = (typeof ozelGunler_2025)[number];

export const religiousDayNotificationId = (year: string, index: number) => Number(year) * 1000 + index;

export function buildReligiousDayNotification(gun: ReligiousDay, id: number, platform: string) {
  const at = new Date(gun.time);
  at.setDate(at.getDate() - 1);
  return {
    id,
    title: gun.title,
    body: `${gun.date} (${gun.hicri}) için hatırlatma`,
    schedule: { at, allowWhileIdle: true },
    ...notificationPresentation("religiousDay", platform),
    extra: { type: RELIGIOUS_DAY_TYPE, presentationVersion: ALERT_PRESENTATION_VERSION },
  };
}

function upcomingReligiousDayNotifications(platform: string) {
  const now = Date.now();
  return Object.entries(religiousDaysByYear)
    .flatMap(([year, days]) => days.map((day, index) =>
      buildReligiousDayNotification(day, religiousDayNotificationId(year, index), platform)))
    .filter(({ schedule }) => schedule.at.getTime() > now)
    .sort((a, b) => a.schedule.at.getTime() - b.schedule.at.getTime());
}

async function loadBulkSelection(platform: string): Promise<number[]> {
  if (platform !== "ios") return [];
  const stored = await getStorageData(BULK_SELECTION_KEY);
  return Array.isArray(stored) ? stored : [];
}

function reminderStatus(scheduledIds: Set<number>, requestedIds: number[]) {
  return {
    scheduledIds,
    queuedIds: new Set(requestedIds.filter((id) => !scheduledIds.has(id))),
  };
}

export async function getReligiousDayReminderStatus(platform: string) {
  const [pending, requestedIds] = await Promise.all([
    LocalNotifications.getPending(),
    loadBulkSelection(platform),
  ]);
  const upcomingIds = new Set(upcomingReligiousDayNotifications(platform).map(({ id }) => id));
  return reminderStatus(
    new Set(pending.notifications.map(({ id }) => id)),
    requestedIds.filter((id) => upcomingIds.has(id)),
  );
}

async function checkReminderPermission() {
  if ((await LocalNotifications.checkPermissions()).display !== "granted") {
    throw new Error("Bildirim iznini Ayarlar → Bildirim ayarları bölümünden açın.");
  }
}

type ReligiousDayNotification = ReturnType<typeof buildReligiousDayNotification>;

async function scheduleAvailableReminders(
  notifications: ReligiousDayNotification[],
  pending: LocalNotificationSchema[],
  platform: string,
) {
  const scheduledIds = new Set(pending.map(({ id }) => id));
  const slots = platform === "ios" ? Math.max(0, IOS_PENDING_LIMIT - pending.length) : notifications.length;
  const now = Date.now();
  const available = notifications
    .filter(({ id, schedule }) => !scheduledIds.has(id) && schedule.at.getTime() > now)
    .slice(0, slots);
  if (available.length) {
    await ensureNotificationChannel("religiousDay");
    const future = available.filter(({ schedule }) => schedule.at.getTime() > Date.now());
    if (future.length) {
      const result = await LocalNotifications.schedule({ notifications: future });
      result.notifications.forEach(({ id }) => scheduledIds.add(id));
    }
  }
  return scheduledIds;
}

export function enableAllReligiousDayReminders(platform: string) {
  return updateLocalNotifications(async () => {
    const upcoming = upcomingReligiousDayNotifications(platform);
    if (!upcoming.length) throw new Error("Planlanabilecek dini gün hatırlatması kalmadı.");
    await checkReminderPermission();

    const { notifications: pending } = await LocalNotifications.getPending();
    const requestedIds = upcoming.map(({ id }) => id);
    if (platform === "ios") {
      // iOS can only hold a subset while other reminders are pending.
      await addStorageData(BULK_SELECTION_KEY, requestedIds);
    }
    const scheduledIds = await scheduleAvailableReminders(upcoming, pending, platform);
    const status = reminderStatus(scheduledIds, requestedIds);
    if (platform !== "ios" && status.queuedIds.size) {
      throw new Error("Bazı hatırlatmalar kurulamadı. Lütfen tekrar deneyin.");
    }
    return status;
  });
}

export function toggleReligiousDayReminder(gun: ReligiousDay, id: number, platform: string) {
  return updateLocalNotifications(async () => {
    const { notifications: pending } = await LocalNotifications.getPending();
    const requestedIds = await loadBulkSelection(platform);
    const notification = buildReligiousDayNotification(gun, id, platform);
    const { at } = notification.schedule;
    const alreadyScheduled = pending.some((notification) => notification.id === id);
    const isBulkSelection = requestedIds.includes(id);
    if (alreadyScheduled || (isBulkSelection && at.getTime() > Date.now())) {
      if (isBulkSelection) await addStorageData(BULK_SELECTION_KEY, requestedIds.filter((item) => item !== id));
      if (alreadyScheduled) await LocalNotifications.cancel({ notifications: [{ id }] });
      return false;
    }

    if (Number.isNaN(at.getTime())) throw new Error("Tarih okunamadı.");
    if (at.getTime() <= Date.now()) throw new Error("Bu gün için hatırlatma zamanı geçti.");

    await checkReminderPermission();
    if (platform === "ios" && pending.length >= IOS_PENDING_LIMIT) {
      throw new Error("Cihazın bildirim sınırına ulaşıldı.");
    }
    const scheduledIds = await scheduleAvailableReminders([notification], pending, platform);
    if (!scheduledIds.has(id)) throw new Error("Hatırlatma kurulamadı.");
    return true;
  });
}

export function refreshReligiousDayNotifications() {
  return updateLocalNotifications(async () => {
    const platform = Capacitor.getPlatform();
    if (platform === "web" || (await LocalNotifications.checkPermissions()).display !== "granted") return;

    const { notifications: pending } = await LocalNotifications.getPending();
    const reminders = pending.flatMap(({ id, title, extra }) => {
      if (extra?.presentationVersion === ALERT_PRESENTATION_VERSION) return [];
      const gun = religiousDaysByYear[Math.floor(id / 1000)]?.[id % 1000];
      if (!gun || title !== gun.title || (extra?.type && extra.type !== RELIGIOUS_DAY_TYPE)) return [];
      const notification = buildReligiousDayNotification(gun, id, platform);
      return notification.schedule.at.getTime() > Date.now() ? [notification] : [];
    });
    if (reminders.length) {
      await ensureNotificationChannel("religiousDay");
      await LocalNotifications.schedule({ notifications: reminders });
    }

    const requestedIds = new Set(await loadBulkSelection(platform));
    if (requestedIds.size) {
      const upcoming = upcomingReligiousDayNotifications(platform).filter(({ id }) => requestedIds.has(id));
      await scheduleAvailableReminders(upcoming, pending, platform);
    }
  });
}
