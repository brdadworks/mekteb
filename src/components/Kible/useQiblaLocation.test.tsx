// @vitest-environment jsdom
import React, { StrictMode } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Capacitor } from "@capacitor/core";
import { Geolocation, Position } from "@capacitor/geolocation";
import { useQiblaLocation } from "./useQiblaLocation";

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: vi.fn(), getPlatform: vi.fn() },
}));
vi.mock("@capacitor/geolocation", () => ({
  Geolocation: {
    checkPermissions: vi.fn(),
    requestPermissions: vi.fn(),
    getCurrentPosition: vi.fn(),
  },
}));

const position: Position = {
  timestamp: 1,
  coords: {
    longitude: 29.028,
    latitude: 41.008,
    accuracy: 12,
    altitude: null,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
  },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(false);
  vi.mocked(Capacitor.getPlatform).mockReturnValue("web");
  vi.mocked(Geolocation.getCurrentPosition).mockResolvedValue(position);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useQiblaLocation", () => {
  it("gets web location without calling unsupported permission methods", async () => {
    const { result } = renderHook(() => useQiblaLocation());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.location).toEqual({
      longitude: 29.028,
      latitude: 41.008,
      accuracy: 12,
    });
    expect(Geolocation.checkPermissions).not.toHaveBeenCalled();
    expect(Geolocation.requestPermissions).not.toHaveBeenCalled();
    expect(Geolocation.getCurrentPosition).toHaveBeenCalledWith({
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 60000,
    });
  });

  it("requests native permission before reading the position", async () => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
    vi.mocked(Capacitor.getPlatform).mockReturnValue("ios");
    vi.mocked(Geolocation.checkPermissions).mockResolvedValue({
      location: "prompt",
      coarseLocation: "prompt",
    });
    vi.mocked(Geolocation.requestPermissions).mockResolvedValue({
      location: "granted",
      coarseLocation: "granted",
    });
    const { result } = renderHook(() => useQiblaLocation());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(Geolocation.requestPermissions).toHaveBeenCalledTimes(1);
    expect(Geolocation.requestPermissions).toHaveBeenCalledWith({
      permissions: ["location"],
    });
  });

  it("accepts Android approximate location without another prompt", async () => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
    vi.mocked(Capacitor.getPlatform).mockReturnValue("android");
    vi.mocked(Geolocation.checkPermissions).mockResolvedValue({
      location: "denied",
      coarseLocation: "granted",
    });
    const { result } = renderHook(() => useQiblaLocation());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(Geolocation.requestPermissions).not.toHaveBeenCalled();
  });

  it("does not repeatedly prompt after native permission was denied", async () => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
    vi.mocked(Geolocation.checkPermissions).mockResolvedValue({
      location: "denied",
      coarseLocation: "denied",
    });
    const { result } = renderHook(() => useQiblaLocation());
    await waitFor(() => expect(result.current.status).toBe("denied"));
    expect(result.current.location).toBeNull();
    expect(Geolocation.requestPermissions).not.toHaveBeenCalled();
    expect(Geolocation.getCurrentPosition).not.toHaveBeenCalled();
  });

  it.each([
    { code: 1 },
    { code: "OS-PLUG-GLOC-0003" },
    { message: "Location permission was denied" },
  ])("recognizes permission denial %j and permits retry", async (error) => {
    vi.mocked(Geolocation.getCurrentPosition).mockRejectedValueOnce(error);
    const { result } = renderHook(() => useQiblaLocation());
    await waitFor(() => expect(result.current.status).toBe("denied"));
    await act(async () => result.current.refresh());
    expect(result.current.status).toBe("ready");
    expect(result.current.location?.latitude).toBe(position.coords.latitude);
  });

  it("distinguishes unavailable location services from denied permission", async () => {
    vi.mocked(Geolocation.getCurrentPosition).mockRejectedValue({
      code: 3,
      message: "Location request timed out",
    });
    const { result } = renderHook(() => useQiblaLocation());
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.location).toBeNull();
  });

  it("times out even when the platform leaves its location promise pending", async () => {
    vi.useFakeTimers();
    vi.mocked(Geolocation.getCurrentPosition).mockReturnValue(
      new Promise(() => {})
    );
    const { result } = renderHook(() => useQiblaLocation());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15000);
    });
    expect(result.current.status).toBe("error");
    expect(result.current.location).toBeNull();
    vi.mocked(Geolocation.getCurrentPosition).mockResolvedValue(position);
    await act(async () => result.current.refresh());
    expect(result.current.status).toBe("ready");
  });

  it("retains the last known position when a refresh fails", async () => {
    const { result } = renderHook(() => useQiblaLocation());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    vi.mocked(Geolocation.getCurrentPosition).mockRejectedValue({ code: 2 });
    await act(async () => result.current.refresh());
    expect(result.current.status).toBe("error");
    expect(result.current.location?.longitude).toBe(position.coords.longitude);
  });

  it("rejects invalid coordinates before they reach the map", async () => {
    vi.mocked(Geolocation.getCurrentPosition).mockResolvedValue({
      ...position,
      coords: { ...position.coords, latitude: Number.NaN },
    });
    const { result } = renderHook(() => useQiblaLocation());
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.location).toBeNull();
  });

  it("deduplicates in-flight reads across StrictMode effects and refreshes", async () => {
    let resolvePosition!: (value: Position) => void;
    vi.mocked(Geolocation.getCurrentPosition).mockReturnValue(
      new Promise((resolve) => {
        resolvePosition = resolve;
      })
    );
    const { result } = renderHook(() => useQiblaLocation(), {
      wrapper: ({ children }) => <StrictMode>{children}</StrictMode>,
    });
    let refreshPromise: Promise<void>;
    act(() => {
      refreshPromise = result.current.refresh();
    });
    expect(Geolocation.getCurrentPosition).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolvePosition(position);
      await refreshPromise;
    });
    expect(result.current.status).toBe("ready");
  });

  it("ignores a late response after unmount", async () => {
    let resolvePosition!: (value: Position) => void;
    vi.mocked(Geolocation.getCurrentPosition).mockReturnValue(
      new Promise((resolve) => {
        resolvePosition = resolve;
      })
    );
    const { result, unmount } = renderHook(() => useQiblaLocation());
    unmount();
    await act(async () => {
      resolvePosition(position);
    });
    expect(result.current.status).toBe("loading");
    expect(result.current.location).toBeNull();
  });
});
