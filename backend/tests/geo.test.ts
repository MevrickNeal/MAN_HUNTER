import { describe, expect, it } from 'vitest';
import { getShrinkFactor, haversineDistanceMeters, isInsidePlayableZone, MapSnapshot } from '../src/engine/geo.js';

describe('Geospatial & Zone Shrink Engine', () => {
  const sampleMap: MapSnapshot = {
    id: 'map-1',
    name: 'Test Park',
    center_lat: 40.7829,
    center_lng: -73.9654,
    radius_m: 500,
    polygon_geojson: null,
    meeting_point_lat: 40.7829,
    meeting_point_lng: -73.9654,
    meeting_tolerance_m: 20
  };

  it('computes accurate haversine distance', () => {
    const d = haversineDistanceMeters(40.7829, -73.9654, 40.7829, -73.9654);
    expect(d).toBe(0);

    const d2 = haversineDistanceMeters(40.7829, -73.9654, 40.7838, -73.9654);
    expect(d2).toBeGreaterThan(95);
    expect(d2).toBeLessThan(105);
  });

  it('shrinks playable zone across 4 stages', () => {
    expect(getShrinkFactor(0, 4)).toBe(1.0);
    expect(getShrinkFactor(1, 4)).toBe(0.78);
    expect(getShrinkFactor(4, 4)).toBe(0.18);
  });

  it('detects inside vs outside playable radius', () => {
    expect(isInsidePlayableZone(40.7829, -73.9654, sampleMap, 0, 4)).toBe(true);
    // ~1km away should be outside 500m radius
    expect(isInsidePlayableZone(40.7929, -73.9654, sampleMap, 0, 4)).toBe(false);
  });
});
