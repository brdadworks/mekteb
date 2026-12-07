import { Capacitor, registerPlugin } from "@capacitor/core";

export const IOS_PENDING_LIMIT = 64;

let updates: Promise<unknown> = Promise.resolve();

export function updateLocalNotifications<T>(update: () => Promise<T>): Promise<T> {
  const result = updates.then(update);
  updates = result.catch(() => {});
  return result;
}

const ExactAlarm = registerPlugin<{
  checkPermission(): Promise<{ granted: boolean }>;
  openSettings(): Promise<void>;
}>("ExactAlarm");

export async function canScheduleExactAlarms() {
  return Capacitor.getPlatform() !== "android" ||
    (await ExactAlarm.checkPermission()).granted;
}

export function openExactAlarmSettings() {
  return ExactAlarm.openSettings();
}
