import { describe, expect, it } from "vitest";
import {
  Coordinates,
  KAABA_COORDINATES,
  createQiblaRoute,
  getQiblaBearing,
  getQiblaDistanceKm,
} from "./qibla";

describe("qibla geometry", () => {
  it("points south when the user is directly north of the Kaaba", () => {
    const from: Coordinates = [KAABA_COORDINATES[0], KAABA_COORDINATES[1] + 10];
    expect(getQiblaBearing(from)).toBeCloseTo(180, 8);
    expect(getQiblaDistanceKm(from)).toBeCloseTo(1111.9508, 3);
  });

  it("gives Istanbul a southeast bearing and a roughly 2,400 km distance", () => {
    const istanbul: Coordinates = [28.9784, 41.0082];
    expect(getQiblaBearing(istanbul)).toBeGreaterThan(151);
    expect(getQiblaBearing(istanbul)).toBeLessThan(153);
    expect(getQiblaDistanceKm(istanbul)).toBeGreaterThan(2390);
    expect(getQiblaDistanceKm(istanbul)).toBeLessThan(2410);

    const route = createQiblaRoute(istanbul);
    expect(route.geometry.type).toBe("LineString");
    if (route.geometry.type !== "LineString") return;
    expect(route.geometry.coordinates[0]).toEqual(istanbul);
    expect(route.geometry.coordinates.at(-1)).toEqual(KAABA_COORDINATES);
    // The sampled geodesic bends away from a straight latitude/longitude line.
    const midpoint =
      route.geometry.coordinates[
        Math.floor(route.geometry.coordinates.length / 2)
      ];
    expect(midpoint[1]).toBeGreaterThan(
      (istanbul[1] + KAABA_COORDINATES[1]) / 2
    );
  });

  it("splits a Pacific route at the date line without jumping across the map", () => {
    const route = createQiblaRoute([-179.5, 20]);
    expect(route.geometry.type).toBe("MultiLineString");
    if (route.geometry.type !== "MultiLineString") return;
    const lines = route.geometry.coordinates;
    expect(lines[0][0]).toEqual([-179.5, 20]);
    expect(lines.at(-1)?.at(-1)).toEqual(KAABA_COORDINATES);
    expect(lines[0].at(-1)?.[0]).toBe(-180);
    expect(lines[1][0][0]).toBe(180);
    expect(lines[0].at(-1)?.[1]).toBeCloseTo(lines[1][0][1], 10);

    for (const line of lines) {
      for (let index = 1; index < line.length; index++) {
        expect(
          Math.abs(line[index][0] - line[index - 1][0])
        ).toBeLessThanOrEqual(180);
      }
    }
  });

  it("handles an identical point and the antipode without NaN coordinates", () => {
    expect(getQiblaDistanceKm(KAABA_COORDINATES)).toBe(0);
    expect(getQiblaBearing(KAABA_COORDINATES)).toBe(0);

    const antipode: Coordinates = [
      KAABA_COORDINATES[0] - 180,
      -KAABA_COORDINATES[1],
    ];
    for (const from of [KAABA_COORDINATES, antipode]) {
      const route = createQiblaRoute(from);
      const lines =
        route.geometry.type === "LineString"
          ? [route.geometry.coordinates]
          : route.geometry.coordinates;
      expect(Number.isFinite(getQiblaBearing(from))).toBe(true);
      expect(Number.isFinite(getQiblaDistanceKm(from))).toBe(true);
      for (const point of lines.flat()) {
        expect(Number.isFinite(point[0])).toBe(true);
        expect(Number.isFinite(point[1])).toBe(true);
        expect(Math.abs(point[1])).toBeLessThanOrEqual(90);
      }
    }
    expect(getQiblaDistanceKm(antipode)).toBeCloseTo(Math.PI * 6371.0088, 8);
  });
});
