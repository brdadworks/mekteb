// @vitest-environment jsdom
import React, { StrictMode } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Capacitor } from "@capacitor/core";
import { getNativeCompass, type NativeCompassReading } from "./nativeCompass";
import { useCompassHeading } from "./useCompassHeading";

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: vi.fn(), getPlatform: vi.fn() },
}));
vi.mock("./nativeCompass", () => ({ getNativeCompass: vi.fn() }));

class OrientationEvent extends Event {
  alpha: number | null = null;
  beta: number | null = 0;
  gamma: number | null = 0;
  absolute = false;
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
  constructor(type: string, values: Partial<OrientationEvent> = {}) {
    super(type);
    Object.assign(this, values);
  }
}

function send(values: Partial<OrientationEvent>, type = "deviceorientation") {
  act(() => {
    window.dispatchEvent(new OrientationEvent(type, values));
  });
}

let orientation: EventTarget & { angle: number };
let visible: DocumentVisibilityState;

beforeEach(() => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(false);
  vi.mocked(Capacitor.getPlatform).mockReturnValue("web");
  vi.stubGlobal("DeviceOrientationEvent", OrientationEvent);
  orientation = Object.assign(new EventTarget(), { angle: 0 });
  vi.stubGlobal("screen", { orientation });
  visible = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visible
  );
});

function nativeSensor() {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  vi.mocked(Capacitor.getPlatform).mockReturnValue("android");
  vi.stubGlobal("DeviceOrientationEvent", undefined);
  const callbacks: Array<(event: NativeCompassReading) => void> = [];
  const removals: Array<ReturnType<typeof vi.fn>> = [];
  const plugin = {
    start: vi.fn(async (_options: { sessionId: string }) => {}),
    stop: vi.fn(async (_options: { sessionId: string }) => {}),
    addListener: vi.fn(
      async (
        _event: "heading",
        callback: (event: NativeCompassReading) => void
      ) => {
        callbacks.push(callback);
        const remove = vi.fn(async () => {});
        removals.push(remove);
        return { remove };
      }
    ),
  };
  vi.mocked(getNativeCompass).mockResolvedValue(plugin);
  return { plugin, callbacks, removals };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("useCompassHeading", () => {
  it("reports unsupported rather than inventing a heading without sensors", () => {
    vi.stubGlobal("DeviceOrientationEvent", undefined);
    const { result } = renderHook(() => useCompassHeading());
    expect(result.current.status).toBe("unsupported");
    expect(result.current.heading).toBeNull();
  });

  it("ignores relative alpha and accepts an absolute zero heading", () => {
    const { result } = renderHook(() => useCompassHeading());
    expect(result.current.status).toBe("loading");
    send({ alpha: 0, absolute: false });
    expect(result.current.heading).toBeNull();
    send({ alpha: 0, absolute: true });
    expect(result.current.heading).toBe(0);
    expect(result.current.status).toBe("ready");
    expect(result.current.northReference).toBe("magnetic");
    send({ alpha: 270, absolute: true });
    expect(result.current.heading).toBe(90);
  });

  it("prefers the dedicated absolute source over duplicate orientation events", () => {
    const { result } = renderHook(() => useCompassHeading());
    send({ alpha: 250, absolute: true });
    expect(result.current.heading).toBe(110);
    send({ alpha: 200, absolute: true }, "deviceorientationabsolute");
    send({ alpha: 150, absolute: true });
    expect(result.current.heading).toBe(160);
  });

  it("uses WebKit magnetic heading and rejects invalid or poor calibration", () => {
    const { result } = renderHook(() => useCompassHeading());
    send({ webkitCompassHeading: 151, webkitCompassAccuracy: 5 });
    expect(result.current.heading).toBe(151);
    expect(result.current.accuracy).toBe(5);
    expect(result.current.northReference).toBe("magnetic");
    for (const accuracy of [-1, 16, NaN]) {
      send({ webkitCompassHeading: 151, webkitCompassAccuracy: accuracy });
      expect(result.current.status).toBe("calibrating");
      expect(result.current.heading).toBeNull();
    }
    send({ webkitCompassHeading: -1, webkitCompassAccuracy: 1 });
    expect(result.current.heading).toBeNull();
    send({ webkitCompassHeading: 0, webkitCompassAccuracy: 0 });
    expect(result.current.heading).toBe(0);
    expect(result.current.status).toBe("ready");
  });

  it("never treats missing, null, or NaN absolute alpha as north", () => {
    const { result } = renderHook(() => useCompassHeading());
    for (const alpha of [null, NaN]) {
      send({ alpha, absolute: true });
      expect(result.current.heading).toBeNull();
      expect(result.current.status).toBe("loading");
    }
  });

  it("clears the heading when held too steeply and recovers when level", () => {
    const { result } = renderHook(() => useCompassHeading());
    send({ alpha: 200, absolute: true, beta: 10, gamma: 5 });
    expect(result.current.status).toBe("ready");
    send({ alpha: 200, absolute: true, beta: 50 });
    expect(result.current.status).toBe("tilted");
    expect(result.current.heading).toBeNull();
    send({ alpha: 200, absolute: true, gamma: -50 });
    expect(result.current.heading).toBeNull();
    send({ alpha: 200, absolute: true, beta: 0, gamma: 0 });
    expect(result.current.heading).toBe(160);
  });

  it("adjusts the device-frame heading for counter-clockwise screen rotation", () => {
    const { result } = renderHook(() => useCompassHeading());
    send({ alpha: 0, absolute: true });
    expect(result.current.heading).toBe(0);
    act(() => {
      orientation.angle = 90;
      orientation.dispatchEvent(new Event("change"));
    });
    expect(result.current.heading).toBe(90);
    act(() => {
      orientation.angle = 270;
      window.dispatchEvent(new Event("orientationchange"));
    });
    expect(result.current.heading).toBe(270);
    send({ webkitCompassHeading: 60, webkitCompassAccuracy: 5 });
    expect(result.current.heading).toBe(330);
  });

  it("uses the legacy screen orientation fallback", () => {
    vi.stubGlobal("screen", {});
    vi.stubGlobal("orientation", -90);
    const { result } = renderHook(() => useCompassHeading());
    send({ alpha: 0, absolute: true });
    expect(result.current.heading).toBe(270);
  });

  it("projects the upper screen edge when landscape is not perfectly level", () => {
    orientation.angle = 90;
    const { result } = renderHook(() => useCompassHeading());
    send({ alpha: 270, absolute: true, beta: 30, gamma: 30 });
    // The screen-top vector has east/north = 1/4, -sqrt(3)/2 here.
    // Adding 90 degrees to the natural-device yaw would incorrectly give 180.
    expect(result.current.heading).toBeCloseTo(163.897886, 5);
    send({
      webkitCompassHeading: 30,
      webkitCompassAccuracy: 5,
      beta: 30,
      gamma: 30,
    });
    expect(result.current.heading).toBeCloseTo(103.897886, 5);
  });

  it("does not assume level when tilt measurements are missing", () => {
    const { result } = renderHook(() => useCompassHeading());
    send({ alpha: 200, absolute: true, beta: null });
    expect(result.current.status).toBe("tilted");
    expect(result.current.heading).toBeNull();
    send({ webkitCompassHeading: 151, gamma: NaN });
    expect(result.current.status).toBe("tilted");
    expect(result.current.heading).toBeNull();
  });

  it("stops and invalidates readings while disabled, then resumes without an old heading", async () => {
    const requestPermission = vi.fn(async () => "granted" as PermissionState);
    vi.stubGlobal(
      "DeviceOrientationEvent",
      Object.assign(class extends OrientationEvent {}, { requestPermission })
    );
    const { result, rerender } = renderHook(
      ({ enabled }) => useCompassHeading(enabled),
      { initialProps: { enabled: false } }
    );
    expect(result.current.status).toBe("idle");
    await act(async () => {
      await result.current.start();
    });
    expect(requestPermission).not.toHaveBeenCalled();
    send({ webkitCompassHeading: 151 });
    expect(result.current.heading).toBeNull();

    rerender({ enabled: true });
    expect(result.current.status).toBe("permission");
    await act(async () => {
      await result.current.start();
    });
    send({ webkitCompassHeading: 151 });
    expect(result.current.heading).toBe(151);
    rerender({ enabled: false });
    expect(result.current.status).toBe("idle");
    expect(result.current.heading).toBeNull();
    send({ webkitCompassHeading: 250 });
    expect(result.current.heading).toBeNull();

    rerender({ enabled: true });
    expect(result.current.status).toBe("loading");
    expect(result.current.heading).toBeNull();
    expect(requestPermission).toHaveBeenCalledTimes(1);
    send({ webkitCompassHeading: 250 });
    expect(result.current.heading).toBe(250);
  });

  it("ignores a late permission grant after disabling", async () => {
    let resolvePermission!: (permission: PermissionState) => void;
    const requestPermission = vi.fn(
      () =>
        new Promise<PermissionState>((resolve) => {
          resolvePermission = resolve;
        })
    );
    vi.stubGlobal(
      "DeviceOrientationEvent",
      Object.assign(class extends OrientationEvent {}, { requestPermission })
    );
    const { result, rerender } = renderHook(
      ({ enabled }) => useCompassHeading(enabled),
      { initialProps: { enabled: true } }
    );
    let startPromise!: Promise<void>;
    act(() => {
      startPromise = result.current.start();
    });
    rerender({ enabled: false });
    await act(async () => {
      resolvePermission("granted");
      await startPromise;
    });
    send({ webkitCompassHeading: 151 });
    expect(result.current.heading).toBeNull();
    expect(result.current.status).toBe("idle");
  });

  it("only requests permission after start and subscribes after a grant", async () => {
    const requestPermission = vi.fn(async () => "granted" as PermissionState);
    vi.stubGlobal(
      "DeviceOrientationEvent",
      Object.assign(class extends OrientationEvent {}, { requestPermission })
    );
    const { result } = renderHook(() => useCompassHeading());
    expect(result.current.status).toBe("permission");
    expect(requestPermission).not.toHaveBeenCalled();
    send({ webkitCompassHeading: 151 });
    expect(result.current.heading).toBeNull();
    await act(async () => {
      await result.current.start();
    });
    expect(requestPermission).toHaveBeenCalledWith(true);
    send({ webkitCompassHeading: 151, webkitCompassAccuracy: 5 });
    expect(result.current.heading).toBe(151);
  });

  it("handles denial and allows a permission retry", async () => {
    const requestPermission = vi
      .fn()
      .mockResolvedValueOnce("denied")
      .mockResolvedValueOnce("granted");
    vi.stubGlobal(
      "DeviceOrientationEvent",
      Object.assign(class extends OrientationEvent {}, { requestPermission })
    );
    const { result } = renderHook(() => useCompassHeading());
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.status).toBe("denied");
    send({ webkitCompassHeading: 151 });
    expect(result.current.heading).toBeNull();
    await act(async () => {
      await result.current.start();
    });
    send({ webkitCompassHeading: 151 });
    expect(result.current.status).toBe("ready");
  });

  it("clears stale readings and recovers on a fresh sensor event", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useCompassHeading());
    send({ alpha: 200, absolute: true });
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(result.current.status).toBe("error");
    expect(result.current.heading).toBeNull();
    act(() => {
      orientation.angle = 90;
      orientation.dispatchEvent(new Event("change"));
    });
    expect(result.current.heading).toBeNull();
    send({ alpha: 200, absolute: true });
    expect(result.current.status).toBe("ready");
    expect(result.current.heading).toBe(250);
  });

  it("reports a timeout if the API never produces compass readings", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useCompassHeading());
    send({ alpha: 20, absolute: false });
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(result.current.status).toBe("error");
    expect(result.current.heading).toBeNull();
  });

  it("clears readings while hidden and waits for fresh data after returning", () => {
    const { result } = renderHook(() => useCompassHeading());
    send({ alpha: 200, absolute: true });
    act(() => {
      visible = "hidden";
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current.heading).toBeNull();
    expect(result.current.status).toBe("idle");
    send({ alpha: 100, absolute: true });
    expect(result.current.heading).toBeNull();
    act(() => {
      visible = "visible";
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current.status).toBe("loading");
    send({ alpha: 100, absolute: true });
    expect(result.current.heading).toBe(260);
  });

  it("does not attach listeners after a pending permission resolves on unmount", async () => {
    let resolvePermission!: (permission: PermissionState) => void;
    const requestPermission = vi.fn(
      () =>
        new Promise<PermissionState>((resolve) => {
          resolvePermission = resolve;
        })
    );
    vi.stubGlobal(
      "DeviceOrientationEvent",
      Object.assign(class extends OrientationEvent {}, { requestPermission })
    );
    const addListener = vi.spyOn(window, "addEventListener");
    const { result, unmount } = renderHook(() => useCompassHeading());
    let startPromise!: Promise<void>;
    act(() => {
      startPromise = result.current.start();
    });
    unmount();
    await act(async () => {
      resolvePermission("granted");
      await startPromise;
    });
    expect(
      addListener.mock.calls.filter(([type]) => type === "deviceorientation")
    ).toHaveLength(0);
  });

  it("deduplicates pending permission prompts and is StrictMode safe", async () => {
    let resolvePermission!: (permission: PermissionState) => void;
    const requestPermission = vi.fn(
      () =>
        new Promise<PermissionState>((resolve) => {
          resolvePermission = resolve;
        })
    );
    vi.stubGlobal(
      "DeviceOrientationEvent",
      Object.assign(class extends OrientationEvent {}, { requestPermission })
    );
    const { result } = renderHook(() => useCompassHeading(), {
      wrapper: StrictMode,
    });
    let requests!: Promise<void>[];
    act(() => {
      requests = [result.current.start(), result.current.start()];
    });
    expect(requestPermission).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolvePermission("granted");
      await Promise.all(requests);
    });
    send({ webkitCompassHeading: 151 });
    expect(result.current.heading).toBe(151);
  });

  it("uses the native Android bridge without secure-context browser sensors", async () => {
    const { plugin, callbacks } = nativeSensor();
    const { result } = renderHook(() => useCompassHeading());
    await waitFor(() => expect(plugin.start).toHaveBeenCalledTimes(1));
    const { sessionId } = plugin.start.mock.calls[0][0];
    act(() => callbacks[0]({ sessionId, status: "ready", heading: 151 }));
    expect(result.current.heading).toBe(151);
    expect(result.current.status).toBe("ready");
    expect(result.current.northReference).toBe("magnetic");
    send({ alpha: 100, absolute: true });
    expect(result.current.heading).toBe(151);
  });

  it("invalidates native calibration, tilt and invalid-heading events", async () => {
    const { plugin, callbacks } = nativeSensor();
    const { result } = renderHook(() => useCompassHeading());
    await waitFor(() => expect(plugin.start).toHaveBeenCalledTimes(1));
    const { sessionId } = plugin.start.mock.calls[0][0];
    act(() => callbacks[0]({ sessionId, status: "ready", heading: 151 }));
    act(() => callbacks[0]({ sessionId, status: "tilted", heading: null }));
    expect(result.current.heading).toBeNull();
    expect(result.current.status).toBe("tilted");
    act(() => callbacks[0]({ sessionId, status: "ready", heading: NaN }));
    expect(result.current.heading).toBeNull();
    expect(result.current.status).toBe("calibrating");
  });

  it("reports a missing native compass as unsupported and removes its listener", async () => {
    const { plugin, removals } = nativeSensor();
    plugin.start.mockRejectedValue({ code: "UNAVAILABLE" });
    const { result } = renderHook(() => useCompassHeading());
    await waitFor(() => expect(result.current.status).toBe("unsupported"));
    expect(result.current.heading).toBeNull();
    expect(removals[0]).toHaveBeenCalledTimes(1);
  });

  it("stops native sensors while hidden and requires a new reading after return", async () => {
    const { plugin, callbacks } = nativeSensor();
    const { result } = renderHook(() => useCompassHeading());
    await waitFor(() => expect(plugin.start).toHaveBeenCalledTimes(1));
    const first = plugin.start.mock.calls[0][0];
    act(() => callbacks[0]({ ...first, status: "ready", heading: 151 }));
    act(() => {
      visible = "hidden";
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current.heading).toBeNull();
    expect(plugin.stop).toHaveBeenCalledWith(first);
    act(() => {
      visible = "visible";
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(plugin.start).toHaveBeenCalledTimes(2));
    expect(result.current.heading).toBeNull();
    const second = plugin.start.mock.calls[1][0];
    act(() => callbacks[1]({ ...second, status: "ready", heading: 260 }));
    expect(result.current.heading).toBe(260);
  });

  it("keeps late native cleanup scoped to the old session after re-enabling", async () => {
    const { plugin, callbacks, removals } = nativeSensor();
    let resolveStart!: () => void;
    plugin.start.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveStart = resolve;
        })
    );
    const { result, rerender } = renderHook(
      ({ enabled }) => useCompassHeading(enabled),
      { initialProps: { enabled: true } }
    );
    await waitFor(() => expect(plugin.start).toHaveBeenCalledTimes(1));
    const first = plugin.start.mock.calls[0][0];
    rerender({ enabled: false });
    expect(removals[0]).toHaveBeenCalledTimes(1);
    expect(result.current.heading).toBeNull();
    rerender({ enabled: true });
    await waitFor(() => expect(plugin.start).toHaveBeenCalledTimes(2));
    const second = plugin.start.mock.calls[1][0];
    expect(second.sessionId).not.toBe(first.sessionId);
    act(() => callbacks[1]({ ...second, status: "ready", heading: 260 }));
    await act(async () => resolveStart());
    act(() => callbacks[0]({ ...first, status: "ready", heading: 20 }));
    expect(result.current.heading).toBe(260);
    expect(plugin.stop).toHaveBeenLastCalledWith(first);
    expect(plugin.stop).not.toHaveBeenCalledWith(second);
  });
});
