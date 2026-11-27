import { describe, expect, it } from "vitest";
import {
  getMagneticDeclination,
  signedAngleDifference,
  toTrueHeading,
} from "./compassMath";

describe("magnetic declination", () => {
  // NOAA WMM reference values shipped in geomagnetism/test/values.csv, sea level.
  // Keeping both hemispheres and unequal coordinates catches reversed lat/lng.
  it.each([
    { coordinates: [0, 80], declination: -3.85 },
    { coordinates: [120, 0], declination: 0.57 },
    { coordinates: [-120, -80], declination: 69.81 },
  ])(
    "matches the WMM reference at $coordinates",
    ({ coordinates, declination }) => {
      const result = getMagneticDeclination(
        coordinates as [number, number],
        new Date("2015-01-01T00:00:00Z")
      );
      expect(result).not.toBeNull();
      expect(Math.abs(result! - declination)).toBeLessThan(0.01);
    }
  );

  it("uses the 2025 model for a current Istanbul location", () => {
    const declination = getMagneticDeclination(
      [28.9784, 41.0082],
      new Date("2026-11-26T00:00:00Z")
    );
    expect(declination).not.toBeNull();
    expect(declination!).toBeGreaterThan(6);
    expect(declination!).toBeLessThan(6.2);
  });

  it("does not return a guessed correction when the magnetic field is too weak", () => {
    expect(
      getMagneticDeclination([140, 86], new Date("2026-11-26T00:00:00Z"))
    ).toBeNull();
  });

  it("rejects invalid coordinates and unavailable model dates", () => {
    const date = new Date("2026-11-26T00:00:00Z");
    const invalidCoordinates: [number, number][] = [
      [NaN, 0],
      [0, NaN],
      [Infinity, 0],
      [181, 0],
      [-181, 0],
      [0, 91],
      [0, -91],
    ];
    for (const coordinates of invalidCoordinates) {
      expect(getMagneticDeclination(coordinates, date)).toBeNull();
    }
    for (const invalidDate of [
      new Date(NaN),
      new Date("1900-01-01T00:00:00Z"),
      new Date("2035-01-01T00:00:00Z"),
    ]) {
      expect(
        getMagneticDeclination([28.9784, 41.0082], invalidDate)
      ).toBeNull();
    }
  });
});

describe("compass angles", () => {
  it("adds east-positive declination and wraps across north", () => {
    expect(toTrueHeading(354, 8)).toBe(2);
    expect(toTrueHeading(4, -10)).toBe(354);
    expect(toTrueHeading(0, 0)).toBe(0);
    expect(toTrueHeading(720, 6)).toBe(6);
    expect(Number.isNaN(toTrueHeading(NaN, 6))).toBe(true);
  });

  it("chooses the shortest turn, including the north boundary", () => {
    expect(signedAngleDifference(2, 358)).toBe(4);
    expect(signedAngleDifference(358, 2)).toBe(-4);
    expect(signedAngleDifference(152, 140)).toBe(12);
    expect(signedAngleDifference(152, 165)).toBe(-13);
    expect(signedAngleDifference(10, 10)).toBe(0);
    expect(signedAngleDifference(190, 10)).toBe(-180);
  });
});
