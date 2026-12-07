// @vitest-environment jsdom
import type { ComponentProps, PropsWithChildren } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import DiniGunler from "./DiniGunler";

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
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 7, 14));
  vi.mocked(Capacitor.getPlatform).mockReturnValue("android");
  vi.mocked(LocalNotifications.getPending).mockResolvedValue({ notifications: [] });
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
      channelId: "reminders",
    })],
  }));
  expect(await screen.findByRole("button", { name: "Hatırlatmayı kapat" })).toBeTruthy();
});

it("keeps the calendar available on web without offering a reminder action", () => {
  vi.mocked(Capacitor.getPlatform).mockReturnValue("web");
  render(<DiniGunler />);

  expect(screen.getByText(/^15 Ocak 2026/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Hatırlatma kur" })).toBeNull();
  expect(LocalNotifications.getPending).not.toHaveBeenCalled();
});
