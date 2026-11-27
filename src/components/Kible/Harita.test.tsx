// @vitest-environment jsdom
import React from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Harita from "./Harita";
import { KAABA_COORDINATES } from "./qibla";
import { useQiblaLocation } from "./useQiblaLocation";

const mocks = vi.hoisted(() => ({
  maps: [] as MockMap[],
  markers: [] as MockMarker[],
}));

interface MockMap {
  options: { container: HTMLElement; center: number[]; style: string };
  source: { setData: ReturnType<typeof vi.fn> };
  emit: (event: string) => void;
  flyTo: ReturnType<typeof vi.fn>;
  fitBounds: ReturnType<typeof vi.fn>;
  addSource: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
}

interface MockMarker {
  options: { element: HTMLElement };
  setLngLat: ReturnType<typeof vi.fn>;
  addTo: ReturnType<typeof vi.fn>;
}

vi.mock("maplibre-gl", () => {
  class Map {
    events: Record<string, () => void> = {};
    source = { setData: vi.fn() };
    touchZoomRotate = { disableRotation: vi.fn() };
    keyboard = { disableRotation: vi.fn() };
    addControl = vi.fn();
    addSource = vi.fn();
    addLayer = vi.fn();
    getSource = vi.fn(() => this.source);
    flyTo = vi.fn();
    fitBounds = vi.fn();
    resize = vi.fn();
    remove = vi.fn(() => this.options.container.replaceChildren());
    constructor(public options: MockMap["options"]) {
      mocks.maps.push(this);
    }
    on(event: string, callback: () => void) {
      this.events[event] = callback;
    }
    emit(event: string) {
      this.events[event]?.();
    }
  }
  class Marker {
    setLngLat = vi.fn(() => this);
    addTo = vi.fn((map: Map) => {
      map.options.container.append(this.options.element);
      return this;
    });
    constructor(public options: MockMarker["options"]) {
      mocks.markers.push(this);
    }
  }
  return {
    Map,
    Marker,
    NavigationControl: class {},
    AttributionControl: class {},
  };
});

vi.mock("./useQiblaLocation", () => ({ useQiblaLocation: vi.fn() }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => false, getPlatform: () => "web" },
}));
vi.mock("capacitor-native-settings", () => ({
  AndroidSettings: { ApplicationDetails: "application_details" },
  IOSSettings: { App: "app" },
  NativeSettings: { openAndroid: vi.fn(), openIOS: vi.fn() },
}));

const location = { longitude: 29.028, latitude: 41.008, accuracy: 12 };
const refresh = vi.fn(async () => {});

beforeEach(() => {
  mocks.maps.length = 0;
  mocks.markers.length = 0;
  refresh.mockClear();
  vi.mocked(useQiblaLocation).mockReturnValue({
    location,
    status: "ready",
    refresh,
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    }
  );
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false }))
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function loadMap() {
  await waitFor(() => expect(mocks.maps.length).toBeGreaterThan(0));
  const map = mocks.maps[mocks.maps.length - 1];
  await act(async () => {
    map.emit("load");
  });
  return map;
}

describe("Harita", () => {
  it("does not give a bearing when the Kaaba lies inside the location uncertainty", async () => {
    vi.mocked(useQiblaLocation).mockReturnValue({
      location: {
        longitude: KAABA_COORDINATES[0],
        latitude: KAABA_COORDINATES[1] + 0.005,
        accuracy: 3000,
      },
      status: "ready",
      refresh,
    });
    render(<Harita />);
    await loadMap();
    expect(
      screen.getByText("Kıble açısı").parentElement?.querySelector("strong")
        ?.textContent
    ).toBe("—");
    expect(screen.queryByText("Kıble konumu bu yönde")).toBeNull();
  });

  it("shows and focuses the Kaaba without location access", async () => {
    vi.mocked(useQiblaLocation).mockReturnValue({
      location: null,
      status: "denied",
      refresh,
    });
    render(<Harita />);
    const map = await loadMap();

    expect(screen.getByRole("img", { name: "Kâbe, Mekke" })).toBeDefined();
    expect(mocks.markers).toHaveLength(1);
    expect(mocks.markers[0].setLngLat).toHaveBeenCalledWith(KAABA_COORDINATES);
    expect(
      (screen.getByRole("button", { name: "Konumum" }) as HTMLButtonElement)
        .disabled
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Tümünü gör" }) as HTMLButtonElement)
        .disabled
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Kâbe" }) as HTMLButtonElement)
        .disabled
    ).toBe(false);
    expect(map.flyTo).toHaveBeenLastCalledWith(
      expect.objectContaining({ center: KAABA_COORDINATES, zoom: 17 })
    );
    expect(map.source.setData).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Tekrar dene" }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("draws both locations and initially fits the full qibla path", async () => {
    render(<Harita />);
    const map = await loadMap();
    await waitFor(() => expect(mocks.markers).toHaveLength(2));

    expect(screen.getByRole("img", { name: "Konumunuz" })).toBeDefined();
    expect(mocks.markers[1].setLngLat).toHaveBeenCalledWith([
      location.longitude,
      location.latitude,
    ]);
    const route = map.source.setData.mock.calls[0][0];
    expect(route.geometry.type).toBe("LineString");
    expect(route.geometry.coordinates[0]).toEqual([
      location.longitude,
      location.latitude,
    ]);
    expect(
      route.geometry.coordinates[route.geometry.coordinates.length - 1]
    ).toEqual(KAABA_COORDINATES);
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
    const [bounds] = map.fitBounds.mock.calls[0];
    expect(bounds[0][0]).toBeLessThanOrEqual(location.longitude);
    expect(bounds[0][1]).toBeLessThanOrEqual(KAABA_COORDINATES[1]);
    expect(bounds[1][0]).toBeGreaterThanOrEqual(KAABA_COORDINATES[0]);
    expect(bounds[1][1]).toBeGreaterThanOrEqual(location.latitude);
    expect(
      screen
        .getByRole("button", { name: "Tümünü gör" })
        .getAttribute("aria-pressed")
    ).toBe("true");
  });

  it("refocuses the map when an already-selected view is pressed", async () => {
    render(<Harita />);
    const map = await loadMap();
    const overview = screen.getByRole("button", { name: "Tümünü gör" });
    const initialFits = map.fitBounds.mock.calls.length;
    fireEvent.click(overview);
    expect(map.fitBounds).toHaveBeenCalledTimes(initialFits + 1);

    const local = screen.getByRole("button", { name: "Konumum" });
    fireEvent.click(local);
    expect(map.flyTo).toHaveBeenLastCalledWith(
      expect.objectContaining({
        center: [location.longitude, location.latitude],
        zoom: 16,
      })
    );
    const initialFlights = map.flyTo.mock.calls.length;
    fireEvent.click(local);
    expect(map.flyTo).toHaveBeenCalledTimes(initialFlights + 1);

    fireEvent.click(screen.getByRole("button", { name: "Kâbe" }));
    expect(map.flyTo).toHaveBeenLastCalledWith(
      expect.objectContaining({ center: KAABA_COORDINATES, zoom: 17 })
    );
  });

  it("adds the user's route when location arrives after the map has loaded", async () => {
    vi.mocked(useQiblaLocation).mockReturnValue({
      location: null,
      status: "loading",
      refresh,
    });
    const { rerender } = render(<Harita />);
    const map = await loadMap();
    expect(map.source.setData).not.toHaveBeenCalled();

    vi.mocked(useQiblaLocation).mockReturnValue({
      location,
      status: "ready",
      refresh,
    });
    rerender(<Harita />);
    await waitFor(() => expect(mocks.markers).toHaveLength(2));
    expect(map.source.setData).toHaveBeenCalledTimes(1);
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
    expect(mocks.maps).toHaveLength(1);
  });

  it("recreates the map after a load error and restores its route", async () => {
    render(<Harita />);
    const firstMap = await loadMap();
    await waitFor(() => expect(mocks.markers).toHaveLength(2));
    act(() => firstMap.emit("error"));
    expect(screen.getByRole("alert").textContent).toContain(
      "harita verileri yüklenemedi"
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Haritayı yeniden yükle" })
    );
    await waitFor(() => expect(mocks.maps).toHaveLength(2));
    expect(firstMap.remove).toHaveBeenCalledTimes(1);

    const secondMap = await loadMap();
    await waitFor(() => expect(mocks.markers).toHaveLength(4));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(secondMap.source.setData).toHaveBeenCalledTimes(1);
    expect(secondMap.fitBounds).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("img", { name: "Kâbe, Mekke" })).toHaveLength(1);
    expect(screen.getAllByRole("img", { name: "Konumunuz" })).toHaveLength(1);
  });

  it("removes the map on unmount and ignores later load events", async () => {
    const { unmount } = render(<Harita />);
    await waitFor(() => expect(mocks.maps).toHaveLength(1));
    const map = mocks.maps[0];
    unmount();
    act(() => map.emit("load"));
    expect(map.remove).toHaveBeenCalledTimes(1);
    expect(map.addSource).not.toHaveBeenCalled();
  });
});
