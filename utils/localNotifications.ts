import { Capacitor, registerPlugin } from "@capacitor/core";
import { LocalNotifications, type Channel } from "@capacitor/local-notifications";
import { AndroidSettings, IOSSettings, NativeSettings } from "capacitor-native-settings";

export const IOS_PENDING_LIMIT = 64;
export const ALERT_PRESENTATION_VERSION = 1;

const channels = {
  prayer: {
    id: "prayer-times-azan-v2",
    name: "Namaz Vakitleri",
    description: "Namaz vakitleri için üst bant, ezan sesi ve titreşim",
    sound: "azan.wav",
    importance: 4,
    visibility: 1,
    lights: true,
    vibration: true,
  },
  religiousDay: {
    id: "religious-day-alerts",
    name: "Dini Günler",
    description: "Dini gün hatırlatmaları için üst bant, ses ve titreşim",
    importance: 4,
    visibility: 1,
    vibration: true,
  },
} satisfies Record<string, Channel>;
type NotificationKind = keyof typeof channels;

export function notificationPresentation(kind: NotificationKind, platform: string) {
  const channel = channels[kind];
  const sound = "sound" in channel ? channel.sound : "default";
  return platform === "android" ? { channelId: channel.id, sound } : { sound };
}

export async function ensureNotificationChannel(kind: NotificationKind) {
  if (Capacitor.getPlatform() === "android") {
    await LocalNotifications.createChannel(channels[kind]);
  }
}

let updates: Promise<unknown> = Promise.resolve();

export function updateLocalNotifications<T>(update: () => Promise<T>): Promise<T> {
  const result = updates.then(update);
  updates = result.catch(() => {});
  return result;
}

const NotificationSettings = registerPlugin<{
  checkPermission(): Promise<{ granted: boolean }>;
  openSettings(): Promise<void>;
  openChannelSettings(options: { channelId: string }): Promise<void>;
}>("NotificationSettings");

export async function canScheduleExactAlarms() {
  return Capacitor.getPlatform() !== "android" ||
    (await NotificationSettings.checkPermission()).granted;
}

export function openExactAlarmSettings() {
  return NotificationSettings.openSettings();
}

export async function openAppNotificationSettings() {
  const platform = Capacitor.getPlatform();
  const { status } = platform === "android"
    ? await NativeSettings.openAndroid({ option: AndroidSettings.AppNotification })
    : await NativeSettings.openIOS({ option: IOSSettings.App });
  if (!status) throw new Error("Bildirim ayarları açılamadı.");
}

export async function openNotificationPresentationSettings(kind: NotificationKind) {
  const platform = Capacitor.getPlatform();
  if (platform === "android") {
    await ensureNotificationChannel(kind);
    try {
      await NotificationSettings.openChannelSettings({ channelId: channels[kind].id });
    } catch {
      await openAppNotificationSettings();
    }
  } else if (platform === "ios") {
    await openAppNotificationSettings();
  }
}
