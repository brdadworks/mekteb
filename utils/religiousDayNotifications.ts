import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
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
  notificationPresentation,
  updateLocalNotifications,
} from "./localNotifications";

export const religiousDaysByYear: Record<string, typeof ozelGunler_2025> = {
  "2025": ozelGunler_2025,
  "2026": ozelGunler_2026,
  "2027": ozelGunler_2027,
  "2028": ozelGunler_2028,
  "2029": ozelGunler_2029,
  "2030": ozelGunler_2030,
};

const RELIGIOUS_DAY_TYPE = "religious-day";
type ReligiousDay = (typeof ozelGunler_2025)[number];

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

export function migrateReligiousDayNotifications() {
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
    if (!reminders.length) return;
    await ensureNotificationChannel("religiousDay");
    await LocalNotifications.schedule({ notifications: reminders });
  });
}
