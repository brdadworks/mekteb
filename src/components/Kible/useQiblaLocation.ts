import { useCallback, useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import {
  Geolocation,
  PermissionStatus,
  Position,
} from "@capacitor/geolocation";

export type LocationState = "loading" | "ready" | "denied" | "error";

export interface QiblaLocation {
  longitude: number;
  latitude: number;
  accuracy: number;
}

type LocationResult =
  | { status: "ready"; location: QiblaLocation }
  | { status: "denied" | "error" };

function hasLocationPermission(permissions: PermissionStatus) {
  return (
    permissions.location === "granted" ||
    (Capacitor.getPlatform() === "android" &&
      permissions.coarseLocation === "granted")
  );
}

function isPermissionDenied(error: unknown) {
  if (typeof error !== "object" || error === null) return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return (
    code === 1 ||
    code === "OS-PLUG-GLOC-0003" ||
    (typeof message === "string" &&
      /(?:permission.*denied|denied.*permission|user denied)/i.test(message))
  );
}

async function readPosition() {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    // Capacitor 5 on Android ignores its own timeout option.
    return await Promise.race([
      Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 60000,
      }),
      new Promise<Position>((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error("Location request timed out")),
          15000
        );
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

async function acquireLocation(): Promise<LocationResult> {
  try {
    if (Capacitor.isNativePlatform()) {
      let permissions = await Geolocation.checkPermissions();
      if (!hasLocationPermission(permissions)) {
        if (permissions.location === "denied") return { status: "denied" };
        permissions = await Geolocation.requestPermissions({
          permissions: ["location"],
        });
        if (!hasLocationPermission(permissions)) return { status: "denied" };
      }
    }

    // On the web, getCurrentPosition displays the browser permission prompt.
    // Capacitor's requestPermissions is only implemented on native platforms.
    const { coords } = await readPosition();
    if (
      !Number.isFinite(coords.longitude) ||
      !Number.isFinite(coords.latitude) ||
      Math.abs(coords.longitude) > 180 ||
      Math.abs(coords.latitude) > 90
    ) {
      return { status: "error" };
    }
    return {
      status: "ready",
      location: {
        longitude: coords.longitude,
        latitude: coords.latitude,
        accuracy: coords.accuracy,
      },
    };
  } catch (error) {
    return { status: isPermissionDenied(error) ? "denied" : "error" };
  }
}

export function useQiblaLocation() {
  const [location, setLocation] = useState<QiblaLocation | null>(null);
  const [status, setStatus] = useState<LocationState>("loading");
  const mounted = useRef(false);
  const pending = useRef<Promise<LocationResult> | null>(null);

  const refresh = useCallback(async () => {
    if (!mounted.current) return;
    setStatus("loading");
    // Reuse a pending permission prompt, including React StrictMode's effect replay.
    const request = pending.current ?? acquireLocation();
    pending.current = request;
    const result = await request;
    if (pending.current === request) pending.current = null;
    if (!mounted.current) return;
    if (result.status === "ready") setLocation(result.location);
    setStatus(result.status);
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => {
      mounted.current = false;
    };
  }, [refresh]);

  return { location, status, refresh };
}
