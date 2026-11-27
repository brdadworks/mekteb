// @vitest-environment jsdom
import React from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import QiblaCompass from "./QiblaCompass";
import { getMagneticDeclination } from "./compassMath";
import { useCompassHeading } from "./useCompassHeading";

vi.mock("./useCompassHeading", () => ({ useCompassHeading: vi.fn() }));
vi.mock("./compassMath", async () => {
  const actual = await vi.importActual<typeof import("./compassMath")>(
    "./compassMath"
  );
  return { ...actual, getMagneticDeclination: vi.fn(() => 6) };
});

const start = vi.fn(async () => {});
const readyReading: ReturnType<typeof useCompassHeading> = {
  heading: 146,
  accuracy: 2,
  northReference: "magnetic",
  status: "ready",
  start,
};
const props: React.ComponentProps<typeof QiblaCompass> = {
  bearing: 152,
  coordinates: [28.9784, 41.0082],
  locationReady: true,
};
const confirmation = () =>
  screen.queryByText("Kıble konumu bu yönde", { exact: true });
const advance = (milliseconds: number) =>
  act(() => {
    vi.advanceTimersByTime(milliseconds);
  });

beforeEach(() => {
  vi.useFakeTimers();
  start.mockClear();
  vi.mocked(getMagneticDeclination).mockReturnValue(6);
  vi.mocked(useCompassHeading).mockReturnValue({ ...readyReading });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("QiblaCompass", () => {
  it("shows both pointers and rotates the Kaaba relative to the corrected facing direction", () => {
    vi.mocked(useCompassHeading).mockReturnValue({
      ...readyReading,
      heading: 100,
    });
    const { container } = render(<QiblaCompass {...props} />);

    expect(
      screen.getByRole("img", {
        name: "Baktığınız yön 106 derece; Kâbe yönü 152 derece",
      })
    ).toBeDefined();
    expect(screen.getByText("Baktığınız yön", { exact: true })).toBeDefined();
    expect(screen.getByText("Kâbe yönü", { exact: true })).toBeDefined();
    expect(container.querySelectorAll(".qibla-facing-pointer")).toHaveLength(1);
    expect(
      container
        .querySelector(".qibla-target-pointer")
        ?.getAttribute("transform")
    ).toBe("rotate(46 120 120)");
    expect(screen.getByText("46° sağa dönün")).toBeDefined();
  });

  it("gives the shortest turn when either direction crosses north", () => {
    vi.mocked(useCompassHeading).mockReturnValue({
      ...readyReading,
      heading: 350,
    });
    const { container, rerender } = render(
      <QiblaCompass {...props} bearing={4} />
    );
    expect(screen.getByText("8° sağa dönün")).toBeDefined();
    expect(
      container
        .querySelector(".qibla-target-pointer")
        ?.getAttribute("transform")
    ).toBe("rotate(8 120 120)");

    vi.mocked(useCompassHeading).mockReturnValue({
      ...readyReading,
      heading: 358,
    });
    rerender(<QiblaCompass {...props} bearing={356} />);
    expect(screen.getByText("8° sola dönün")).toBeDefined();
    expect(
      container
        .querySelector(".qibla-target-pointer")
        ?.getAttribute("transform")
    ).toBe("rotate(-8 120 120)");
    expect(confirmation()).toBeNull();
  });

  it("confirms only after a 600 ms steady hold, without restarting for small sensor changes", () => {
    const { rerender } = render(<QiblaCompass {...props} />);
    expect(
      screen.getByText("Bu yönde kısa bir süre sabit tutun")
    ).toBeDefined();
    advance(200);
    vi.mocked(useCompassHeading).mockReturnValue({
      ...readyReading,
      heading: 145,
    });
    rerender(<QiblaCompass {...props} />);
    advance(200);
    vi.mocked(useCompassHeading).mockReturnValue({
      ...readyReading,
      heading: 147,
    });
    rerender(<QiblaCompass {...props} />);
    advance(199);
    expect(confirmation()).toBeNull();
    advance(1);
    expect(confirmation()).not.toBeNull();
  });

  it("keeps confirmation in the 5–8 degree band and removes it immediately beyond 8 degrees", () => {
    const { rerender } = render(<QiblaCompass {...props} />);
    advance(600);
    expect(confirmation()).not.toBeNull();

    // True heading is now 159°, seven degrees from the target.
    vi.mocked(useCompassHeading).mockReturnValue({
      ...readyReading,
      heading: 153,
    });
    rerender(<QiblaCompass {...props} />);
    expect(confirmation()).not.toBeNull();
    advance(2000);
    expect(confirmation()).not.toBeNull();

    vi.mocked(useCompassHeading).mockReturnValue({
      ...readyReading,
      heading: 155,
    });
    rerender(<QiblaCompass {...props} />);
    expect(confirmation()).toBeNull();
    expect(screen.getByText("9° sola dönün")).toBeDefined();
  });

  it("cancels a partial hold when the phone leaves the entry range", () => {
    const { rerender } = render(<QiblaCompass {...props} />);
    advance(400);
    vi.mocked(useCompassHeading).mockReturnValue({
      ...readyReading,
      heading: 153,
    });
    rerender(<QiblaCompass {...props} />);
    advance(1000);
    expect(confirmation()).toBeNull();

    vi.mocked(useCompassHeading).mockReturnValue({ ...readyReading });
    rerender(<QiblaCompass {...props} />);
    advance(599);
    expect(confirmation()).toBeNull();
    advance(1);
    expect(confirmation()).not.toBeNull();
  });

  it.each([
    { status: "error" as const, message: "Yön bilgisi alınamadı" },
    {
      status: "calibrating" as const,
      message: "Pusulanın kalibre edilmesi gerekiyor",
    },
    { status: "tilted" as const, message: "Telefonu düz tutun" },
  ])(
    "withdraws a prior confirmation when the sensor is $status",
    ({ status, message }) => {
      const { container, rerender } = render(<QiblaCompass {...props} />);
      advance(600);
      expect(confirmation()).not.toBeNull();
      // Even a retained numeric heading must not be treated as a fresh valid reading.
      vi.mocked(useCompassHeading).mockReturnValue({ ...readyReading, status });
      rerender(<QiblaCompass {...props} />);
      expect(confirmation()).toBeNull();
      expect(screen.getByText(message)).toBeDefined();
      expect(container.querySelector(".qibla-target-pointer")).toBeNull();
      advance(2000);
      expect(confirmation()).toBeNull();
    }
  );

  it.each([
    { label: "location is not ready", changes: { locationReady: false } },
    { label: "the bearing is absent", changes: { bearing: null } },
    { label: "coordinates are absent", changes: { coordinates: null } },
  ])("never confirms when $label", ({ changes }) => {
    const { container } = render(<QiblaCompass {...props} {...changes} />);
    advance(5000);
    expect(confirmation()).toBeNull();
    expect(container.querySelector(".qibla-target-pointer")).toBeNull();
  });

  it("withdraws confirmation if a fresh heading or a usable north correction is missing", () => {
    const { container, rerender } = render(<QiblaCompass {...props} />);
    advance(600);
    expect(confirmation()).not.toBeNull();
    vi.mocked(useCompassHeading).mockReturnValue({
      ...readyReading,
      heading: null,
    });
    rerender(<QiblaCompass {...props} />);
    expect(confirmation()).toBeNull();
    expect(container.querySelector(".qibla-facing-pointer")).toBeNull();

    vi.mocked(useCompassHeading).mockReturnValue({ ...readyReading });
    vi.mocked(getMagneticDeclination).mockReturnValue(null);
    // A changed position re-evaluates the correction rather than reusing the memo.
    rerender(<QiblaCompass {...props} coordinates={[29, 41]} />);
    advance(5000);
    expect(confirmation()).toBeNull();
    expect(screen.getByText("Pusula yönü doğrulanamadı")).toBeDefined();
  });

  it("requests sensor access from the explicit permission button", () => {
    vi.mocked(useCompassHeading).mockReturnValue({
      ...readyReading,
      status: "permission",
      heading: null,
    });
    render(<QiblaCompass {...props} />);
    expect(start).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "Pusulayı etkinleştir" })
    );
    expect(start).toHaveBeenCalledTimes(1);
    expect(confirmation()).toBeNull();
  });
});
