// @vitest-environment jsdom
import type { ComponentProps, PropsWithChildren } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  getNotificationPermissionStatus,
  requestNotificationPermission,
} from "../../../utils/functions";
import {
  canScheduleExactAlarms,
  openAppNotificationSettings,
  openExactAlarmSettings,
  openNotificationPresentationSettings,
} from "../../../utils/localNotifications";
import { sendPrayerTestNotification } from "../../../utils/prayerNotifications";
import BildirimAyarlari from "./BildirimAyarlari";

vi.mock("@ionic/react", () => {
  const Container = ({ children }: PropsWithChildren) => <div>{children}</div>;
  return {
    IonContent: Container,
    IonItem: Container,
    IonLabel: Container,
    IonList: Container,
    IonToast: ({ isOpen, message }: { isOpen: boolean; message: string }) =>
      isOpen ? <div role="status">{message}</div> : null,
    IonButton: ({ children, onClick, disabled, "aria-label": label }: ComponentProps<"button">) =>
      <button onClick={onClick} disabled={disabled} aria-label={label}>{children}</button>,
  };
});
vi.mock("../../components/Header", () => ({
  default: ({ pageTitle }: { pageTitle: string }) => <h1>{pageTitle}</h1>,
}));
vi.mock("@capacitor/app", () => ({
  App: { addListener: vi.fn(async () => ({ remove: vi.fn() })) },
}));
vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: vi.fn() },
}));
vi.mock("../../../utils/functions", () => ({
  getNotificationPermissionStatus: vi.fn(),
  requestNotificationPermission: vi.fn(),
}));
vi.mock("../../../utils/localNotifications", () => ({
  canScheduleExactAlarms: vi.fn(),
  openAppNotificationSettings: vi.fn(),
  openExactAlarmSettings: vi.fn(),
  openNotificationPresentationSettings: vi.fn(),
}));
vi.mock("../../../utils/prayerNotifications", () => ({
  sendPrayerTestNotification: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(Capacitor.getPlatform).mockReturnValue("android");
  vi.mocked(getNotificationPermissionStatus).mockResolvedValue("granted");
  vi.mocked(canScheduleExactAlarms).mockResolvedValue(false);
});

afterEach(cleanup);

it("opens both Android notification channels and manages exact alarms from this screen", async () => {
  render(<BildirimAyarlari />);
  const alarm = await screen.findByRole("button", { name: "Alarm ayarları" });
  await act(async () => { fireEvent.click(alarm); });
  expect(openExactAlarmSettings).toHaveBeenCalledOnce();

  const prayer = screen.getByRole("button", { name: "Namaz vakti bildirim ayarları" });
  await act(async () => { fireEvent.click(prayer); });
  expect(openNotificationPresentationSettings).toHaveBeenCalledWith("prayer");

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Dini gün bildirim ayarları" }));
  });
  expect(openNotificationPresentationSettings).toHaveBeenCalledWith("religiousDay");
});

it("requests notification permission before offering the test notification", async () => {
  vi.mocked(getNotificationPermissionStatus).mockResolvedValue("prompt");
  vi.mocked(requestNotificationPermission).mockResolvedValue("granted");
  render(<BildirimAyarlari />);

  fireEvent.click(await screen.findByRole("button", { name: "İzin ver" }));
  expect(requestNotificationPermission).toHaveBeenCalledOnce();
  fireEvent.click(await screen.findByRole("button", { name: "Test Bildirimi" }));
  expect(sendPrayerTestNotification).toHaveBeenCalledOnce();
  expect((await screen.findByRole("status")).textContent).toBe("Test bildirimi gönderildi.");
});

it("opens the iOS app's settings when permission is denied", async () => {
  vi.mocked(Capacitor.getPlatform).mockReturnValue("ios");
  vi.mocked(getNotificationPermissionStatus).mockResolvedValue("denied");
  render(<BildirimAyarlari />);
  await screen.findByText("İzin kapalı");

  fireEvent.click(screen.getByRole("button", { name: "Telefon ayarları" }));
  await waitFor(() => expect(openAppNotificationSettings).toHaveBeenCalledOnce());
  expect(screen.queryByRole("button", { name: "Namaz vakti bildirim ayarları" })).toBeNull();
});

it("shows the mobile availability message without calling the native bridge on web", () => {
  vi.mocked(Capacitor.getPlatform).mockReturnValue("web");
  render(<BildirimAyarlari />);

  expect(screen.getByText("Bildirim ayarları mobil uygulamada kullanılabilir.")).toBeTruthy();
  expect(getNotificationPermissionStatus).not.toHaveBeenCalled();
  expect(App.addListener).not.toHaveBeenCalled();
});
