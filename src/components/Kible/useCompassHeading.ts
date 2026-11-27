import { useCallback, useEffect, useRef, useState } from "react";
import { Capacitor, type PluginListenerHandle } from "@capacitor/core";
import { getNativeCompass } from "./nativeCompass";

export type CompassStatus =
  | "idle"
  | "permission"
  | "loading"
  | "ready"
  | "denied"
  | "unsupported"
  | "error"
  | "calibrating"
  | "tilted";

interface CompassReading {
  heading: number | null;
  accuracy: number | null;
  northReference: "magnetic" | null;
  status: CompassStatus;
}

interface CompassEvent extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
}

type CompassConstructor = typeof DeviceOrientationEvent & {
  requestPermission?: (absolute?: boolean) => Promise<PermissionState>;
};

const STALE_AFTER_MS = 8000;
let nativeSessionSequence = 0;
const isNativeAndroid = () =>
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
const emptyReading = (status: CompassStatus): CompassReading => ({
  heading: null,
  accuracy: null,
  northReference: null,
  status,
});
const normalize = (angle: number) => ((angle % 360) + 360) % 360;
const finiteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

function sensorConstructor(): CompassConstructor | undefined {
  return typeof window.DeviceOrientationEvent === "function"
    ? (window.DeviceOrientationEvent as CompassConstructor)
    : undefined;
}

function screenAngle() {
  const angle = window.screen.orientation?.angle;
  if (finiteNumber(angle)) return angle;
  const legacyAngle = (window as Window & { orientation?: number }).orientation;
  return finiteNumber(legacyAngle) ? legacyAngle : 0;
}

function projectScreenHeading(alpha: number, beta: number, gamma: number) {
  const radians = Math.PI / 180;
  const a = alpha * radians;
  const b = beta * radians;
  const g = gamma * radians;
  const s = screenAngle() * radians;
  // Project the screen's upper edge through W3C's Rz(alpha) Rx(beta) Ry(gamma)
  // device-to-world rotation. A simple screen-angle addition only works level.
  const east =
    (Math.cos(a) * Math.cos(g) - Math.sin(a) * Math.sin(b) * Math.sin(g)) *
      Math.sin(s) -
    Math.sin(a) * Math.cos(b) * Math.cos(s);
  const north =
    (Math.sin(a) * Math.cos(g) + Math.cos(a) * Math.sin(b) * Math.sin(g)) *
      Math.sin(s) +
    Math.cos(a) * Math.cos(b) * Math.cos(s);
  return Math.atan2(east, north) / radians;
}

function readEvent(event: CompassEvent): CompassReading | null {
  const webkitHeading = event.webkitCompassHeading;
  const usesWebkit = typeof webkitHeading !== "undefined";
  // Relative alpha has an arbitrary starting direction; it is not a compass.
  if (!usesWebkit && event.absolute !== true) return null;
  const accuracy = event.webkitCompassAccuracy;
  if (
    usesWebkit &&
    (!finiteNumber(webkitHeading) ||
      webkitHeading < 0 ||
      (typeof accuracy !== "undefined" &&
        (!finiteNumber(accuracy) || accuracy < 0 || accuracy > 15)))
  ) {
    return emptyReading("calibrating");
  }
  if (
    !finiteNumber(event.beta) ||
    !finiteNumber(event.gamma) ||
    Math.abs(event.beta) > 45 ||
    Math.abs(event.gamma) > 45
  ) {
    return emptyReading("tilted");
  }
  if (!usesWebkit && !finiteNumber(event.alpha)) {
    return emptyReading("loading");
  }
  const heading = usesWebkit
    ? webkitHeading! + projectScreenHeading(0, event.beta, event.gamma)
    : projectScreenHeading(event.alpha!, event.beta, event.gamma);
  return {
    heading: normalize(heading),
    accuracy: usesWebkit && finiteNumber(accuracy) ? accuracy : null,
    // Both WebKit's heading and absolute orientation are magnetometer based.
    // The caller must apply local declination before comparing with true north.
    northReference: "magnetic",
    status: "ready",
  };
}

export function useCompassHeading(enabled = true) {
  const [reading, setReading] = useState<CompassReading>(() =>
    emptyReading("idle")
  );
  const mounted = useRef(false);
  const active = useRef(enabled);
  active.current = enabled;
  const generation = useRef(0);
  const granted = useRef(false);
  const pendingPermission = useRef<Promise<PermissionState> | null>(null);
  const stopListening = useRef<(() => void) | null>(null);

  const listen = useCallback(() => {
    stopListening.current?.();
    stopListening.current = null;
    if (!mounted.current || !active.current) return;
    if (document.visibilityState === "hidden") {
      setReading(emptyReading("idle"));
      return;
    }
    setReading(emptyReading("loading"));
    let timer: ReturnType<typeof setTimeout> | undefined;
    let latestEvent: CompassEvent | null = null;
    let hasAbsoluteSource = false;

    const armTimeout = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        latestEvent = null;
        if (mounted.current && active.current)
          setReading(emptyReading("error"));
      }, STALE_AFTER_MS);
    };
    if (isNativeAndroid()) {
      const sessionId = `${Date.now()}-${++nativeSessionSequence}`;
      let disposed = false;
      let nativePlugin:
        | Awaited<ReturnType<typeof getNativeCompass>>
        | undefined;
      let subscription: PluginListenerHandle | undefined;
      armTimeout();
      stopListening.current = () => {
        disposed = true;
        clearTimeout(timer);
        void subscription?.remove().catch(() => {});
        void nativePlugin?.stop({ sessionId }).catch(() => {});
      };
      void (async () => {
        try {
          nativePlugin = await getNativeCompass();
          if (disposed) return;
          subscription = await nativePlugin.addListener("heading", (event) => {
            if (
              disposed ||
              !active.current ||
              document.visibilityState === "hidden" ||
              event.sessionId !== sessionId
            )
              return;
            if (event.status === "ready" && finiteNumber(event.heading)) {
              setReading({
                heading: normalize(event.heading),
                accuracy: null,
                northReference: "magnetic",
                status: "ready",
              });
            } else {
              setReading(
                emptyReading(
                  event.status === "tilted" ? "tilted" : "calibrating"
                )
              );
            }
            armTimeout();
          });
          if (disposed) {
            await subscription.remove();
            return;
          }
          await nativePlugin.start({ sessionId });
          if (disposed) await nativePlugin.stop({ sessionId });
        } catch (error) {
          if (disposed || !mounted.current || !active.current) return;
          clearTimeout(timer);
          void subscription?.remove().catch(() => {});
          const code = (error as { code?: string } | null)?.code;
          setReading(
            emptyReading(
              code === "UNAVAILABLE" || code === "UNIMPLEMENTED"
                ? "unsupported"
                : "error"
            )
          );
        }
      })();
      return;
    }
    const onOrientation = (raw: Event) => {
      const event = raw as CompassEvent;
      if (!active.current || document.visibilityState === "hidden") return;
      if (hasAbsoluteSource && event.type !== "deviceorientationabsolute")
        return;
      const nextReading = readEvent(event);
      if (!nextReading) return;
      if (
        event.type === "deviceorientationabsolute" &&
        nextReading.status === "ready"
      ) {
        hasAbsoluteSource = true;
      }
      latestEvent = event;
      setReading(nextReading);
      armTimeout();
    };
    const onScreenChange = () => {
      if (active.current && latestEvent) {
        const nextReading = readEvent(latestEvent);
        if (nextReading) setReading(nextReading);
      }
    };

    window.addEventListener("deviceorientation", onOrientation);
    window.addEventListener("deviceorientationabsolute", onOrientation);
    window.addEventListener("orientationchange", onScreenChange);
    window.screen.orientation?.addEventListener("change", onScreenChange);
    armTimeout();
    stopListening.current = () => {
      clearTimeout(timer);
      latestEvent = null;
      window.removeEventListener("deviceorientation", onOrientation);
      window.removeEventListener("deviceorientationabsolute", onOrientation);
      window.removeEventListener("orientationchange", onScreenChange);
      window.screen.orientation?.removeEventListener("change", onScreenChange);
    };
  }, []);

  const start = useCallback(async () => {
    if (!mounted.current || !active.current) return;
    if (isNativeAndroid()) {
      listen();
      return;
    }
    const constructor = sensorConstructor();
    if (!constructor) {
      setReading(emptyReading("unsupported"));
      return;
    }
    const currentGeneration = generation.current;
    try {
      if (
        typeof constructor.requestPermission === "function" &&
        !granted.current
      ) {
        setReading(emptyReading("loading"));
        // Invoke immediately, before any await, to preserve the button's user activation.
        const request =
          pendingPermission.current ?? constructor.requestPermission(true);
        pendingPermission.current = request;
        const permission = await request;
        if (pendingPermission.current === request)
          pendingPermission.current = null;
        if (!mounted.current || generation.current !== currentGeneration)
          return;
        if (permission !== "granted") {
          setReading(emptyReading("denied"));
          return;
        }
        granted.current = true;
      }
      listen();
    } catch {
      pendingPermission.current = null;
      if (mounted.current && generation.current === currentGeneration) {
        setReading(emptyReading("denied"));
      }
    }
  }, [listen]);

  useEffect(() => {
    mounted.current = true;
    if (!enabled) {
      setReading(emptyReading("idle"));
      return () => {
        mounted.current = false;
        generation.current += 1;
      };
    }
    const constructor = sensorConstructor();
    const nativeAndroid = isNativeAndroid();
    if (nativeAndroid) {
      listen();
    } else if (!constructor) {
      setReading(emptyReading("unsupported"));
    } else if (
      typeof constructor.requestPermission === "function" &&
      !granted.current
    ) {
      setReading(emptyReading("permission"));
    } else {
      listen();
    }
    const onVisibility = () => {
      if (!active.current) return;
      if (document.visibilityState === "hidden") {
        stopListening.current?.();
        stopListening.current = null;
        setReading(emptyReading("idle"));
      } else if (
        nativeAndroid ||
        (constructor &&
          (granted.current ||
            typeof constructor.requestPermission !== "function"))
      ) {
        listen();
      } else if (constructor) {
        setReading(emptyReading("permission"));
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      mounted.current = false;
      generation.current += 1;
      stopListening.current?.();
      stopListening.current = null;
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, listen]);

  return { ...(enabled ? reading : emptyReading("idle")), start };
}
