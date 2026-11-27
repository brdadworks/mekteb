import { beforeEach, describe, expect, it, vi } from "vitest";
import { registerPlugin } from "@capacitor/core";

vi.mock("@capacitor/core", () => ({ registerPlugin: vi.fn() }));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

describe("getNativeCompass", () => {
  it("loads a Capacitor proxy without adopting its synthetic then method", async () => {
    const remove = vi.fn(async () => {});
    const native = {
      start: vi.fn(async () => {}),
      stop: vi.fn(async () => {}),
      addListener: vi.fn(async () => ({ remove })),
    };
    const proxy = new Proxy(native, {
      get(target, property, receiver) {
        if (property === "then") {
          throw new Error("A Capacitor proxy must not be resolved as a Promise");
        }
        return Reflect.get(target, property, receiver);
      },
    });
    vi.mocked(registerPlugin).mockReturnValue(proxy);
    const { getNativeCompass } = await import("./nativeCompass");

    const compass = await getNativeCompass();
    const session = { sessionId: "android-session" };
    const onHeading = vi.fn();
    const subscription = await compass.addListener("heading", onHeading);
    await compass.start(session);
    await compass.stop(session);
    await subscription.remove();

    expect(native.addListener).toHaveBeenCalledWith("heading", onHeading);
    expect(native.start).toHaveBeenCalledWith(session);
    expect(native.stop).toHaveBeenCalledWith(session);
    expect(remove).toHaveBeenCalledOnce();
    expect(await getNativeCompass()).toBe(compass);
    expect(registerPlugin).toHaveBeenCalledOnce();
    expect(registerPlugin).toHaveBeenCalledWith("QiblaCompass");
  });
});
