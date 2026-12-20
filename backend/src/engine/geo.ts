export interface LatLng {
  lat: number;
  lng: number;
}

export interface PolygonGeoJSON {
  type: 'Polygon';
  coordinates: number[][][]; // [[[lng, lat], ...]]
}

export interface MapSnapshot {
  id: string;
  name: string;
  center_lat: number;
  center_lng: number;
  radius_m: number | null;
  polygon_geojson: PolygonGeoJSON | null;
  meeting_point_lat: number;
  meeting_point_lng: number;
  meeting_tolerance_m: number;
  tile_provider?: string | null;
}

const EARTH_RADIUS_M = 6371000;

export function haversineDistanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

export function isPointInPolygon(lat: number, lng: number, polygon: PolygonGeoJSON): boolean {
  const ring = polygon.coordinates?.[0];
  if (!ring || ring.length < 3) return false;

  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0]; // lng
    const yi = ring[i][1]; // lat
    const xj = ring[j][0];
    const yj = ring[j][1];

    const intersect =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function getShrinkFactor(shrinkStage: number, totalShrinks = 4): number {
  if (shrinkStage <= 0) return 1.0;
  const clamped = Math.min(shrinkStage, totalShrinks);
  const factors = [1.0, 0.78, 0.56, 0.35, 0.18];
  if (totalShrinks === 4) return factors[clamped];
  return Math.max(0.15, 1 - (clamped / totalShrinks) * 0.82);
}

export function isInsidePlayableZone(
  lat: number,
  lng: number,
  map: MapSnapshot,
  shrinkStage: number,
  totalShrinks = 4
): boolean {
  const factor = getShrinkFactor(shrinkStage, totalShrinks);

  if (map.radius_m && map.radius_m > 0) {
    const dist = haversineDistanceMeters(lat, lng, map.center_lat, map.center_lng);
    return dist <= map.radius_m * factor;
  }

  if (map.polygon_geojson) {
    if (factor >= 0.999) {
      return isPointInPolygon(lat, lng, map.polygon_geojson);
    }
    // Scale polygon vertices toward center_lat/center_lng for shrink stages
    const scaled: PolygonGeoJSON = {
      type: 'Polygon',
      coordinates: map.polygon_geojson.coordinates.map((ring) =>
        ring.map(([pLng, pLat]) => [
          map.center_lng + (pLng - map.center_lng) * factor,
          map.center_lat + (pLat - map.center_lat) * factor
        ])
      )
    };
    return isPointInPolygon(lat, lng, scaled);
  }

  return false;
}
