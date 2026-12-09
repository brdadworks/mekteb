// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getPrayerTimes, getStorageData } from "../../utils/functions";
import HomeContainer from "./HomeContainer";

vi.mock("@ionic/react", async () => {
  const { forwardRef } = await vi.importActual<typeof import("react")>("react");
  const container = ({ children }: PropsWithChildren) => <div>{children}</div>;
  return {
    IonCol: container,
    IonGrid: container,
    IonRow: container,
    IonIcon: () => null,
    IonNavLink: forwardRef<HTMLDivElement, PropsWithChildren>(({ children }, ref) =>
      <div ref={ref}>{children}</div>),
  };
});
vi.mock("../pages/Hatirlaticilar/Hatirlaticilar", () => ({ default: () => null }));
vi.mock("../pages/DiniGunler/DiniGunler", () => ({ default: () => null }));
vi.mock("../pages/Ayarlar/Ayarlar", () => ({ default: () => null }));
vi.mock("../pages/Imsakiye/Imsakiye", () => ({ default: () => null }));
vi.mock("../pages/Kible/Kible", () => ({ default: () => null }));
vi.mock("../pages/Kitaplarr/Kitaplar/Kitaplar", () => ({ default: () => null }));
vi.mock("../../utils/functions", () => ({
  getStorageData: vi.fn(),
  getPrayerTimes: vi.fn(),
}));

const today = {
  MiladiTarihUzunIso8601: "2026-12-09T00:00:00",
  HicriTarihUzun: "Bugünün hicri tarihi",
  Imsak: "06:19",
  Gunes: "07:49",
  Ogle: "12:36",
  Ikindi: "15:12",
  Aksam: "17:29",
  Yatsi: "19:04",
};
const tomorrow = {
  ...today,
  MiladiTarihUzunIso8601: "2026-12-10T00:00:00",
  HicriTarihUzun: "Yarının hicri tarihi",
  Imsak: "06:21",
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.mocked(getStorageData).mockResolvedValue({ district: { IlceID: "9541", IlceAdi: "İstanbul" } });
  vi.mocked(getPrayerTimes).mockResolvedValue({ status: 200, data: [today, tomorrow] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function nextPrayerName() {
  return screen.getByText("Sonraki Vakit:").nextElementSibling?.textContent;
}

it("switches from Öğle to İkindi at the exact minute without reloading", async () => {
  vi.setSystemTime(new Date(2026, 11, 9, 12, 35, 59));
  await act(async () => { render(<HomeContainer />); });
  expect(nextPrayerName()).toBe("Öğle");
  expect(screen.getByText("0s 0d 1s")).toBeTruthy();

  act(() => { vi.advanceTimersByTime(1000); });

  expect(nextPrayerName()).toBe("İkindi");
  expect(screen.getByText("2s 36d 0s")).toBeTruthy();
  expect(getPrayerTimes).toHaveBeenCalledOnce();
});

it("counts down to tomorrow's İmsak after Yatsı and updates the table at midnight", async () => {
  vi.setSystemTime(new Date(2026, 11, 9, 19, 3, 59));
  await act(async () => { render(<HomeContainer />); });
  expect(nextPrayerName()).toBe("Yatsı");

  act(() => { vi.advanceTimersByTime(1000); });
  expect(nextPrayerName()).toBe("İmsak");
  expect(screen.getByText("11s 17d 0s")).toBeTruthy();
  expect(screen.getByText("Bugünün hicri tarihi")).toBeTruthy();

  act(() => {
    vi.setSystemTime(new Date(2026, 11, 10));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(nextPrayerName()).toBe("İmsak");
  expect(screen.getByText("6s 21d 0s")).toBeTruthy();
  expect(screen.getByText("Yarının hicri tarihi")).toBeTruthy();
  expect(getPrayerTimes).toHaveBeenCalledOnce();
});

it("fetches new timings when the last loaded prayer passes", async () => {
  vi.setSystemTime(new Date(2026, 11, 9, 19, 3, 59));
  vi.mocked(getPrayerTimes)
    .mockResolvedValueOnce({ status: 200, data: [today] })
    .mockResolvedValueOnce({ status: 200, data: { prayerTimes: [today, tomorrow] } });
  await act(async () => { render(<HomeContainer />); });

  await act(async () => { vi.advanceTimersByTime(1000); });

  expect(nextPrayerName()).toBe("İmsak");
  expect(getPrayerTimes).toHaveBeenCalledTimes(2);
});
