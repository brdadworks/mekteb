import { model } from "geomagnetism";

const normalizeHeading = (angle: number) => ((angle % 360) + 360) % 360;

/**
 * East-positive magnetic declination at sea level, computed locally using WMM.
 * No fallback is used outside a model's valid dates or near a magnetic pole,
 * where a compass cannot provide a dependable direction.
 */
export function getMagneticDeclination(
  [longitude, latitude]: [longitude: number, latitude: number],
  date: Date = new Date()
): number | null {
  if (
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude) ||
    Math.abs(longitude) > 180 ||
    Math.abs(latitude) > 90 ||
    !Number.isFinite(date.getTime())
  ) {
    return null;
  }

  try {
    // The application's coordinates are [lng, lat]; WMM expects [lat, lng].
    const field = model(date, { allowOutOfBoundsModel: false }).point([
      latitude,
      longitude,
    ]);
    if (
      !Number.isFinite(field.decl) ||
      !Number.isFinite(field.h) ||
      field.h < 2000
    ) {
      return null;
    }
    return field.decl;
  } catch {
    return null;
  }
}

/** Convert a clockwise magnetic bearing into a clockwise true-north bearing. */
export function toTrueHeading(
  magneticHeading: number,
  declination: number
): number {
  return normalizeHeading(magneticHeading + declination);
}

/** Shortest turn to the target: clockwise positive, in [-180, 180). */
export function signedAngleDifference(target: number, current: number): number {
  return normalizeHeading(target - current + 180) - 180;
}
