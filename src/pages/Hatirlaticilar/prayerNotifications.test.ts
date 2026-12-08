import { Capacitor, registerPlugin } from "@capacitor/core";
import { LocalNotifications, type LocalNotificationSchema } from "@capacitor/local-notifications";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addStorageData, getPrayerTimes, getStorageData } from "../../../utils/functions";
import {
  loadPrayerNotificationPreferences,
  sendPrayerTestNotification,
  syncPrayerNotifications,
} from "../../../utils/prayerNotifications";
import { openNotificationPresentationSettings } from "../../../utils/localNotifications";

vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: vi.fn() },
  registerPlugin: vi.fn(() => ({
    checkPermission: vi.fn(),
    openSettings: vi.fn(),
    openChannelSettings: vi.fn(),
  })),
}));
vi.mock("@capacitor/local-notifications", () => ({
  LocalNotifications: {
    checkPermissions: vi.fn(),
    getPending: vi.fn(),
    schedule: vi.fn(),
    cancel: vi.fn(),
    createChannel: vi.fn(),
  },
}));
vi.mock("../../../utils/functions", () => ({
  getPrayerTimes: vi.fn(),
  getStorageData: vi.fn(),
  addStorageData: vi.fn(),
}));

const registration = vi.mocked(registerPlugin).mock;
const exact = registration.results[registration.calls.findIndex(([name]) => name === "NotificationSettings")].value;
const rows = [
  { MiladiTarihUzunIso8601: "2026-12-07T00:00:00+03:00", Gunes: "08:08", Ogle: "13:01" },
  { MiladiTarihUzunIso8601: "2026-12-08T00:00:00+03:00", Gunes: "08:09", Ogle: "13:03" },
  { MiladiTarihUzunIso8601: "2026-12-09T00:00:00+03:00", Gunes: "08:10", Ogle: "13:05" },
];
const religiousDay = { id: 2027001, title: "Dini Gün", body: "Hatırlatma" };
const oldPrayer = { id: 4321, title: "Namaz Vakti Hatırlatma", body: "Öğle namazı vakti" };

let storage: Map<string, unknown>;
let pending: Map<number, LocalNotificationSchema>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-07T14:00:00+03:00"));
  vi.mocked(Capacitor.getPlatform).mockReturnValue("android");
  exact.checkPermission.mockResolvedValue({ granted: true });
  storage = new Map<string, unknown>([
    ["settings", { district: { IlceID: "9541" } }],
    ["notifications", [{ title: "Guneş", checked: true }, { title: "Öğle", checked: true }]],
  ]);
  pending = new Map([
    [religiousDay.id, religiousDay],
    [oldPrayer.id, oldPrayer],
  ]);
  vi.mocked(getStorageData).mockImplementation(async (key) => storage.get(key));
  vi.mocked(addStorageData).mockImplementation(async (key, value) => { storage.set(key, value); });
  vi.mocked(getPrayerTimes).mockResolvedValue({ status: 200, data: rows });
  vi.mocked(LocalNotifications.checkPermissions).mockResolvedValue({ display: "granted" });
  vi.mocked(LocalNotifications.getPending).mockImplementation(async () => ({
    notifications: [...pending.values()],
  }));
  vi.mocked(LocalNotifications.schedule).mockImplementation(async ({ notifications }) => {
    notifications.forEach((item) => pending.set(item.id, item));
    return { notifications: notifications.map(({ id }) => ({ id })) };
  });
  vi.mocked(LocalNotifications.cancel).mockImplementation(async ({ notifications }) => {
    notifications.forEach(({ id }) => pending.delete(id));
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("namaz vakti bildirimleri", () => {
  it("migrates old sunrise preferences and uses each day's own times", async () => {
    await syncPrayerNotifications();

    const alarms = vi.mocked(LocalNotifications.schedule).mock.calls[0][0].notifications;
    expect(alarms.map((alarm) => alarm.schedule?.at?.toISOString())).toEqual([
      "2026-12-08T05:09:00.000Z", "2026-12-08T10:03:00.000Z",
      "2026-12-09T05:10:00.000Z", "2026-12-09T10:05:00.000Z",
    ]);
    expect(alarms[0]).toMatchObject({ title: "⏰ Güneş", channelId: "prayer-times-azan-v2" });
    expect(pending.has(oldPrayer.id)).toBe(false);
    expect(pending.has(religiousDay.id)).toBe(true);
    expect(LocalNotifications.createChannel).toHaveBeenCalledWith(expect.objectContaining({ sound: "azan.wav" }));
  });

  it("reuses the same alarms when saving after startup and reschedules when exact permission changes", async () => {
    exact.checkPermission.mockResolvedValue({ granted: false });
    const choices = await loadPrayerNotificationPreferences();
    await Promise.all([syncPrayerNotifications(), syncPrayerNotifications(choices)]);
    expect(LocalNotifications.schedule).toHaveBeenCalledTimes(1);
    const firstIds = [...pending.keys()];

    exact.checkPermission.mockResolvedValue({ granted: true });
    await syncPrayerNotifications();
    expect(LocalNotifications.schedule).toHaveBeenCalledTimes(2);
    expect([...pending.keys()]).toEqual(firstIds);
  });

  it("updates existing schedules once and opens settings for the channel used by the test notification", async () => {
    await syncPrayerNotifications();
    const original = [...pending.values()].find((notification) => notification.extra?.type === "prayer-time")!;
    const { presentationVersion, ...previousExtra } = original.extra;
    pending.set(original.id, { ...original, extra: previousExtra });
    vi.mocked(LocalNotifications.schedule).mockClear();

    await syncPrayerNotifications();
    await syncPrayerNotifications();

    expect(LocalNotifications.schedule).toHaveBeenCalledTimes(1);
    expect(pending.get(original.id)?.extra.presentationVersion).toBe(presentationVersion);
    await openNotificationPresentationSettings("prayer");
    await sendPrayerTestNotification();
    expect(exact.openChannelSettings).toHaveBeenCalledWith({ channelId: "prayer-times-azan-v2" });
    expect(LocalNotifications.createChannel).toHaveBeenLastCalledWith(expect.objectContaining({
      id: "prayer-times-azan-v2",
      importance: 4,
      vibration: true,
      sound: "azan.wav",
    }));
    expect(LocalNotifications.schedule).toHaveBeenLastCalledWith({
      notifications: [expect.objectContaining({ channelId: "prayer-times-azan-v2", sound: "azan.wav" })],
    });
  });

  it("clears only prayer alarms when every selection is off, even without permission or location", async () => {
    await syncPrayerNotifications();
    vi.mocked(LocalNotifications.checkPermissions).mockResolvedValue({ display: "denied" });
    storage.delete("settings");
    const choices = await loadPrayerNotificationPreferences();
    await syncPrayerNotifications(choices.map((choice) => ({ ...choice, checked: false })));

    expect([...pending.values()]).toEqual([religiousDay]);
    expect(await loadPrayerNotificationPreferences()).toEqual(
      choices.map((choice) => ({ ...choice, checked: false })),
    );
  });

  it("keeps existing alarms when fresh data for a selected district cannot be loaded", async () => {
    vi.mocked(getPrayerTimes).mockResolvedValue({ status: 503, data: null });
    const choices = await loadPrayerNotificationPreferences();

    await expect(syncPrayerNotifications(choices)).rejects.toThrow("Güncel namaz vakitleri");
    expect([...pending.values()]).toEqual([religiousDay, oldPrayer]);
    expect(LocalNotifications.cancel).not.toHaveBeenCalled();
  });

  it("does not reuse yesterday's undated timetable when the API is unavailable", async () => {
    storage.set("prayerNotificationTimes", {
      districtId: "9541",
      fetchedOn: "2026-12-06",
      data: ["06:40", "08:00", "14:20", "16:00", "17:40", "19:30"],
    });
    vi.mocked(getPrayerTimes).mockResolvedValue({ status: 503, data: null });

    await expect(syncPrayerNotifications()).rejects.toThrow("Güncel namaz vakitleri");
    expect(LocalNotifications.schedule).not.toHaveBeenCalled();
  });

  it("keeps other iOS notifications when refilling the available slots", async () => {
    vi.mocked(Capacitor.getPlatform).mockReturnValue("ios");
    pending = new Map(Array.from({ length: 63 }, (_, index) => [
      2027000 + index,
      { ...religiousDay, id: 2027000 + index },
    ]));
    pending.set(oldPrayer.id, oldPrayer);

    await syncPrayerNotifications();

    expect(pending.size).toBe(64);
    expect(pending.has(religiousDay.id)).toBe(true);
    expect(pending.has(oldPrayer.id)).toBe(false);
    expect([...pending.values()].at(-1)?.sound).toBe("azan.wav");
    expect(LocalNotifications.createChannel).not.toHaveBeenCalled();
  });

  it("rejects manual scheduling on web without touching pending notifications", async () => {
    vi.mocked(Capacitor.getPlatform).mockReturnValue("web");
    const choices = await loadPrayerNotificationPreferences();
    await expect(syncPrayerNotifications(choices)).rejects.toThrow("mobil uygulamada");
    expect(LocalNotifications.getPending).not.toHaveBeenCalled();
  });
});
