// @vitest-environment jsdom
import type { ComponentProps, PropsWithChildren } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Capacitor } from "@capacitor/core";
import { LocalNotifications, type LocalNotificationSchema } from "@capacitor/local-notifications";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import DiniGunler from "./DiniGunler";
import { addStorageData, getStorageData } from "../../../utils/functions";
import { refreshReligiousDayNotifications, religiousDaysByYear } from "../../../utils/religiousDayNotifications";

const { presentToast } = vi.hoisted(() => ({ presentToast: vi.fn() }));

vi.mock("@ionic/react", () => {
  const Container = ({ children }: PropsWithChildren) => <div>{children}</div>;
  return {
    IonContent: Container,
    IonGrid: Container,
    IonRow: Container,
    IonList: Container,
    IonLabel: Container,
    IonItem: Container,
    IonCol: ({ children, onClick }: ComponentProps<"button">) => <button onClick={onClick}>{children}</button>,
    IonButton: ({ children, onClick, disabled, "aria-label": label }: ComponentProps<"button">) =>
      <button onClick={onClick} disabled={disabled} aria-label={label}>{children}</button>,
    IonIcon: () => null,
    useIonToast: () => [presentToast],
  };
});
vi.mock("../../components/Header", () => ({ default: () => null }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: vi.fn() },
  registerPlugin: vi.fn(),
}));
vi.mock("@capacitor/local-notifications", () => ({
  LocalNotifications: {
    getPending: vi.fn(),
    checkPermissions: vi.fn(),
    requestPermissions: vi.fn(),
    createChannel: vi.fn(),
    schedule: vi.fn(),
    cancel: vi.fn(),
  },
}));
vi.mock("../../../utils/functions", () => ({
  addStorageData: vi.fn(),
  getStorageData: vi.fn(),
}));

let pending: Map<number, LocalNotificationSchema>;
let storage: Map<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 7, 14));
  vi.mocked(Capacitor.getPlatform).mockReturnValue("android");
  pending = new Map();
  storage = new Map();
  vi.mocked(getStorageData).mockImplementation(async (key) => storage.get(key));
  vi.mocked(addStorageData).mockImplementation(async (key, value) => { storage.set(key, value); });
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
  vi.mocked(LocalNotifications.checkPermissions).mockResolvedValue({ display: "granted" });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("opens the current year and rejects a past reminder", async () => {
  render(<DiniGunler />);
  expect(screen.getByText(/^15 Ocak 2026/)).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: "Hatırlatma kur" })[0]);

  await waitFor(() => expect(presentToast).toHaveBeenCalledWith(expect.objectContaining({
    message: "Bu gün için hatırlatma zamanı geçti.",
  })));
  expect(LocalNotifications.schedule).not.toHaveBeenCalled();
});

it("schedules a future event one local calendar day before it starts", async () => {
  render(<DiniGunler />);
  const buttons = screen.getAllByRole("button", { name: "Hatırlatma kur" });
  fireEvent.click(buttons[buttons.length - 1]);

  await waitFor(() => expect(LocalNotifications.schedule).toHaveBeenCalledWith({
    notifications: [expect.objectContaining({
      schedule: { at: new Date(2026, 11, 9), allowWhileIdle: true },
      channelId: "religious-day-alerts",
      sound: "default",
    })],
  }));
  expect(await screen.findByRole("button", { name: "Hatırlatmayı kapat" })).toBeTruthy();
});

it("directs permission changes to Settings", async () => {
  vi.mocked(LocalNotifications.checkPermissions).mockResolvedValue({ display: "prompt" });
  render(<DiniGunler />);
  const buttons = screen.getAllByRole("button", { name: "Hatırlatma kur" });
  fireEvent.click(buttons[buttons.length - 1]);

  await waitFor(() => expect(presentToast).toHaveBeenCalledWith(expect.objectContaining({
    message: "Bildirim iznini Ayarlar → Bildirim ayarları bölümünden açın.",
  })));
  fireEvent.click(screen.getByRole("button", { name: "Tümünü aktif et" }));
  await waitFor(() => expect(presentToast).toHaveBeenCalledTimes(2));
  expect(LocalNotifications.requestPermissions).not.toHaveBeenCalled();
  expect(LocalNotifications.schedule).not.toHaveBeenCalled();
});

it("activates future reminders across every year without duplicating existing reminders", async () => {
  const previousId = 2026011;
  const prayerId = 1123419624;
  pending.set(previousId, { id: previousId, title: religiousDaysByYear["2026"][11].title, body: "Hatırlatma" });
  pending.set(prayerId, { id: prayerId, title: "Yatsı", body: "Namaz" });
  render(<DiniGunler />);
  fireEvent.click(screen.getByRole("button", { name: "Tümünü aktif et" }));

  await waitFor(() => expect(presentToast).toHaveBeenCalledWith(expect.objectContaining({
    message: "Tüm yılların yaklaşan dini gün hatırlatmaları aktif.",
  })));
  const added = vi.mocked(LocalNotifications.schedule).mock.lastCall![0].notifications;
  const expectedIds = Object.entries(religiousDaysByYear).flatMap(([year, days]) =>
    days.flatMap(({ time }, index) => {
      const reminder = new Date(time);
      reminder.setDate(reminder.getDate() - 1);
      const id = Number(year) * 1000 + index;
      return reminder.getTime() > Date.now() && id !== previousId ? [id] : [];
    }));
  expect(added.map(({ id }) => id).sort()).toEqual(expectedIds.sort());
  expect(new Set(added.map(({ id }) => Math.floor(id / 1000)))).toEqual(new Set([2026, 2027, 2028, 2029, 2030]));
  expect(added.every(({ schedule }) => schedule!.at!.getTime() > Date.now())).toBe(true);
  expect(added.some(({ id }) => id === previousId)).toBe(false);
  expect(pending.has(prayerId)).toBe(true);
  expect(LocalNotifications.cancel).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "2030" }));
  expect(screen.getAllByRole("button", { name: "Hatırlatmayı kapat" })).toHaveLength(religiousDaysByYear["2030"].length);

  fireEvent.click(screen.getByRole("button", { name: "Tümünü aktif et" }));
  await waitFor(() => expect(presentToast).toHaveBeenCalledTimes(2));
  expect(LocalNotifications.schedule).toHaveBeenCalledOnce();
});

it("queues over-capacity iOS reminders and refills slots without restoring a canceled selection", async () => {
  vi.mocked(Capacitor.getPlatform).mockReturnValue("ios");
  for (let id = 1; id <= 63; id++) pending.set(id, { id, title: "Existing", body: "Reminder" });
  render(<DiniGunler />);
  fireEvent.click(screen.getByRole("button", { name: "Tümünü aktif et" }));

  expect(await screen.findByText(/iOS bildirim sınırı nedeniyle sırada/)).toBeTruthy();
  expect(pending.size).toBe(64);
  expect(pending.has(2026010)).toBe(true);
  expect(pending.has(2026011)).toBe(false);
  fireEvent.click(screen.getAllByRole("button", { name: "Hatırlatmayı kapat" })[1]);
  await waitFor(() => expect(screen.queryByText(/^Sırada$/)).toBeNull());

  pending.delete(1);
  await refreshReligiousDayNotifications();
  expect(pending.size).toBe(64);
  expect(pending.has(2026011)).toBe(false);
  expect(pending.has(2027000)).toBe(true);
});

it("updates an already scheduled religious day on both platforms without touching prayer alarms", async () => {
  const id = 2026011;
  const day = religiousDaysByYear["2026"][11];
  vi.mocked(LocalNotifications.getPending).mockResolvedValue({
    notifications: [
      { id, title: day.title, body: "Hatırlatma" },
      { id: 1123419624, title: "Yatsı", body: "Namaz", extra: { type: "prayer-time" } },
    ],
  });

  await refreshReligiousDayNotifications();
  expect(LocalNotifications.createChannel).toHaveBeenCalledWith(expect.objectContaining({
    id: "religious-day-alerts", importance: 4, vibration: true,
  }));
  expect(LocalNotifications.schedule).toHaveBeenLastCalledWith({
    notifications: [expect.objectContaining({ id, channelId: "religious-day-alerts", sound: "default" })],
  });

  vi.mocked(Capacitor.getPlatform).mockReturnValue("ios");
  await refreshReligiousDayNotifications();
  const iosNotifications = vi.mocked(LocalNotifications.schedule).mock.lastCall![0].notifications;
  expect(iosNotifications).toHaveLength(1);
  expect(iosNotifications[0]).toMatchObject({ id, sound: "default" });
  expect(iosNotifications[0].channelId).toBeUndefined();
});

it("keeps the calendar available on web without offering a reminder action", () => {
  vi.mocked(Capacitor.getPlatform).mockReturnValue("web");
  render(<DiniGunler />);

  expect(screen.getByText(/^15 Ocak 2026/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Hatırlatma kur" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Tümünü aktif et" })).toBeNull();
  expect(LocalNotifications.getPending).not.toHaveBeenCalled();
});
