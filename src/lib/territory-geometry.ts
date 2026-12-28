export type TerritoryPoint = [number, number];
export type TerritoryPolygon = TerritoryPoint[][];

type TerritoryBoundary = {
  id: string;
  boundary_geojson: unknown;
};

export function getBoundaryPolygons(value: unknown): TerritoryPolygon[] {
  if (!value || typeof value !== "object") return [];
  const shape = value as {
    type?: string;
    coordinates?: unknown;
    geometry?: { type?: string; coordinates?: unknown } | null;
  };
  const geometry = shape.type === "Feature" ? shape.geometry : shape;
  if (!geometry || !Array.isArray(geometry.coordinates)) return [];

  const rawPolygons = geometry.type === "Polygon"
    ? [geometry.coordinates]
    : geometry.type === "MultiPolygon" ? geometry.coordinates : [];

  return rawPolygons.flatMap((rawPolygon): TerritoryPolygon[] => {
    if (!Array.isArray(rawPolygon)) return [];
    const rings = rawPolygon.flatMap((rawRing): TerritoryPoint[][] => {
      if (!Array.isArray(rawRing)) return [];
      const points = rawRing.flatMap((pair): TerritoryPoint[] =>
        Array.isArray(pair) && typeof pair[0] === "number" && typeof pair[1] === "number"
          && Math.abs(pair[0]) <= 180 && Math.abs(pair[1]) <= 90
          ? [[pair[1], pair[0]]]
          : []
      );
      if (points.length > 1) {
        const first = points[0];
        const last = points[points.length - 1];
        if (first[0] === last[0] && first[1] === last[1]) points.pop();
      }
      return points.length >= 3 ? [points] : [];
    });
    return rings.length ? [rings] : [];
  });
}

function pointInRing(point: TerritoryPoint, ring: TerritoryPoint[]) {
  const [latitude, longitude] = point;
  let inside = false;

  for (let current = 0, previous = ring.length - 1; current < ring.length; previous = current, current += 1) {
    const [currentLat, currentLng] = ring[current];
    const [previousLat, previousLng] = ring[previous];
    const cross = (longitude - previousLng) * (currentLat - previousLat)
      - (latitude - previousLat) * (currentLng - previousLng);
    if (Math.abs(cross) < 1e-10
      && longitude >= Math.min(previousLng, currentLng) - 1e-10
      && longitude <= Math.max(previousLng, currentLng) + 1e-10
      && latitude >= Math.min(previousLat, currentLat) - 1e-10
      && latitude <= Math.max(previousLat, currentLat) + 1e-10) {
      return true;
    }

    const crossesLatitude = (currentLat > latitude) !== (previousLat > latitude);
    const crossingLongitude = ((previousLng - currentLng) * (latitude - currentLat))
      / (previousLat - currentLat) + currentLng;
    if (crossesLatitude && longitude < crossingLongitude) inside = !inside;
  }

  return inside;
}

export function territoryContainsPoint(boundary: unknown, latitude: number, longitude: number) {
  const point: TerritoryPoint = [latitude, longitude];
  return getBoundaryPolygons(boundary).some((rings) => {
    const [outerRing, ...holeRings] = rings;
    return Boolean(outerRing && pointInRing(point, outerRing) && !holeRings.some((ring) => pointInRing(point, ring)));
  });
}

export function findTerritoryForPoint<T extends TerritoryBoundary>(territories: T[], latitude: number, longitude: number) {
  return territories.find((territory) => territoryContainsPoint(territory.boundary_geojson, latitude, longitude)) ?? null;
}
