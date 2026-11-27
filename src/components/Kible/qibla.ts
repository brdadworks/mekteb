export type Coordinates = [longitude: number, latitude: number];

export const KAABA_COORDINATES: Coordinates = [
  39.826182015499995, 21.42251641101661,
];

export interface QiblaRoute {
  type: "Feature";
  properties: Record<string, never>;
  geometry:
    | { type: "LineString"; coordinates: Coordinates[] }
    | { type: "MultiLineString"; coordinates: Coordinates[][] };
}

type Vector = [number, number, number];

const RADIANS = Math.PI / 180;
const EARTH_RADIUS_KM = 6371.0088;

const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const toVector = ([longitude, latitude]: Coordinates): Vector => {
  const phi = latitude * RADIANS;
  const lambda = longitude * RADIANS;
  return [
    Math.cos(phi) * Math.cos(lambda),
    Math.cos(phi) * Math.sin(lambda),
    Math.sin(phi),
  ];
};

const getArc = (from: Coordinates) => {
  const start = toVector(from);
  const end = toVector(KAABA_COORDINATES);
  const normal = cross(start, end);
  const length = Math.hypot(...normal);
  const angle = Math.atan2(length, Math.max(-1, Math.min(1, dot(start, end))));

  // Exactly antipodal points have no unique shortest direction. Pick a stable
  // meridian rather than dividing by zero; nearby points retain their true arc.
  const axis = length > 1e-12 ? normal : cross(start, [0, 0, 1]);
  const axisLength = Math.hypot(...axis);
  const unitAxis = axis.map((component) => component / axisLength) as Vector;
  const tangent = cross(unitAxis, start);

  return { start, angle, tangent, normal: unitAxis };
};

/** Initial true-north bearing of the shortest great-circle path to the Kaaba. */
export const getQiblaBearing = (from: Coordinates): number => {
  const { tangent, angle } = getArc(from);
  if (angle < 1e-12) return 0;

  const lambda = from[0] * RADIANS;
  const phi = from[1] * RADIANS;
  const east: Vector = [-Math.sin(lambda), Math.cos(lambda), 0];
  const north: Vector = [
    -Math.sin(phi) * Math.cos(lambda),
    -Math.sin(phi) * Math.sin(lambda),
    Math.cos(phi),
  ];

  return (
    (Math.atan2(dot(tangent, east), dot(tangent, north)) / RADIANS + 360) % 360
  );
};

export const getQiblaDistanceKm = (from: Coordinates): number =>
  getArc(from).angle * EARTH_RADIUS_KM;

/**
 * Sample the geodesic, not a straight line in Web Mercator. Split the result at
 * the date line so users in the Pacific do not see a line across the whole map.
 */
export const createQiblaRoute = (from: Coordinates): QiblaRoute => {
  const { start, tangent, angle, normal } = getArc(from);
  const steps = Math.max(1, Math.ceil(angle / RADIANS / 0.5));
  const points: Coordinates[] = [from];

  for (let step = 1; step < steps; step++) {
    const rotation = (angle * step) / steps;
    const point = start.map(
      (component, index) =>
        component * Math.cos(rotation) + tangent[index] * Math.sin(rotation)
    ) as Vector;
    points.push([
      Math.atan2(point[1], point[0]) / RADIANS,
      Math.atan2(point[2], Math.hypot(point[0], point[1])) / RADIANS,
    ]);
  }
  points.push([...KAABA_COORDINATES]);

  const lines: Coordinates[][] = [[points[0]]];
  for (let index = 1; index < points.length; index++) {
    const previous = points[index - 1];
    const point = points[index];
    const difference = point[0] - previous[0];

    if (Math.abs(difference) > 180) {
      const edge = difference > 0 ? -180 : 180;
      const unwrappedLongitude = point[0] + (difference > 0 ? -360 : 360);
      const fraction =
        (edge - previous[0]) / (unwrappedLongitude - previous[0]);
      // Intersect the great-circle plane with the date-line meridian. At a
      // pole the longitude is ambiguous, so interpolate the adjacent samples.
      const latitude =
        Math.abs(normal[2]) > 1e-12
          ? Math.atan2(normal[0] * Math.sign(normal[2]), Math.abs(normal[2])) /
            RADIANS
          : previous[1] + fraction * (point[1] - previous[1]);

      lines[lines.length - 1].push([edge, latitude]);
      lines.push([[-edge, latitude]]);
    }

    lines[lines.length - 1].push(point);
  }

  return {
    type: "Feature",
    properties: {},
    geometry:
      lines.length === 1
        ? { type: "LineString", coordinates: lines[0] }
        : { type: "MultiLineString", coordinates: lines },
  };
};
