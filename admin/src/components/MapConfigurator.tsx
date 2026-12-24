import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Crosshair, Layers, Lock, MapPin, Pentagon, RotateCcw, Save, Trash2, Unlock } from 'lucide-react';
import { apiFetch } from '../api';

interface MapConfiguratorProps {
  onMapSaved: () => void;
}

const MAP_STYLES: Record<string, { label: string; style: maplibregl.StyleSpecification }> = {
  tactical: {
    label: 'TACTICAL',
    style: {
      version: 8,
      sources: {
        osm: {
          type: 'raster',
          tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
          tileSize: 256
        }
      },
      layers: [{ id: 'osm-tactical', type: 'raster', source: 'osm' }]
    }
  },
  street: {
    label: 'Detailed Street',
    style: {
      version: 8,
      sources: {
        osm: {
          type: 'raster',
          tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
          tileSize: 256
        }
      },
      layers: [{ id: 'osm-street', type: 'raster', source: 'osm' }]
    }
  },
  satellite: {
    label: 'Satellite',
    style: {
      version: 8,
      sources: {
        esri: {
          type: 'raster',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
          tileSize: 256
        }
      },
      layers: [{ id: 'esri-sat', type: 'raster', source: 'esri' }]
    }
  }
};

function createCircleGeoJSON(lat: number, lng: number, radiusM: number, points = 64) {
  const coords: [number, number][] = [];
  const km = radiusM / 1000;
  const distanceX = km / (111.32 * Math.cos((lat * Math.PI) / 180));
  const distanceY = km / 110.574;
  for (let i = 0; i <= points; i++) {
    const theta = (i / points) * (2 * Math.PI);
    coords.push([lng + distanceX * Math.cos(theta), lat + distanceY * Math.sin(theta)]);
  }
  return {
    type: 'FeatureCollection' as const,
    features: [{ type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [coords] } }]
  };
}

export function MapConfigurator({ onMapSaved }: MapConfiguratorProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const meetingMarkerRef = useRef<maplibregl.Marker | null>(null);

  const [mapStyleKey, setMapStyleKey] = useState<'tactical' | 'street' | 'satellite'>('tactical');
  const [mapLocked, setMapLocked] = useState(false);
  const [hasPin, setHasPin] = useState(true);
  const [boundaryMode, setBoundaryMode] = useState<'radius' | 'fence' | 'reward'>('radius');
  const [fencePoints, setFencePoints] = useState<[number, number][]>([]);
  const [rewardSpawns, setRewardSpawns] = useState<[number, number][]>([]);
  const rewardMarkersRef = useRef<maplibregl.Marker[]>([]);
  const [name, setName] = useState('Eastern Housing 2nd Phase, Mirpur');
  const [centerLat, setCenterLat] = useState(23.8223);
  const [centerLng, setCenterLng] = useState(90.3547);
  const [radiusM, setRadiusM] = useState(500);
  const [meetingLat, setMeetingLat] = useState(23.8223);
  const [meetingLng, setMeetingLng] = useState(90.3547);
  const [toleranceM, setToleranceM] = useState(25);
  const [status, setStatus] = useState('');

  const boundaryModeRef = useRef(boundaryMode);
  boundaryModeRef.current = boundaryMode;

  const syncZoneOverlay = (map: maplibregl.Map) => {
    let geojson: GeoJSON.FeatureCollection;
    if (boundaryMode === 'fence' && fencePoints.length >= 3) {
      geojson = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Polygon', coordinates: [[...fencePoints, fencePoints[0]]] }
          }
        ]
      };
    } else if (boundaryMode === 'fence' && fencePoints.length >= 2) {
      geojson = {
        type: 'FeatureCollection',
        features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: fencePoints } }]
      };
    } else {
      geojson = createCircleGeoJSON(centerLat, centerLng, radiusM);
    }

    const src = map.getSource('playable-zone') as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(geojson);
    } else if (map.isStyleLoaded()) {
      map.addSource('playable-zone', { type: 'geojson', data: geojson });
      map.addLayer({ id: 'playable-zone-fill', type: 'fill', source: 'playable-zone', paint: { 'fill-color': '#D5FF39', 'fill-opacity': 0.14 } });
      map.addLayer({ id: 'playable-zone-line', type: 'line', source: 'playable-zone', paint: { 'line-color': '#D5FF39', 'line-width': 2.5 } });
    }

    if (hasPin) {
      if (!meetingMarkerRef.current) {
        const marker = new maplibregl.Marker({ color: '#EF4444', draggable: true })
          .setLngLat([meetingLng, meetingLat])
          .addTo(map);
        marker.on('dragend', () => {
          const pos = marker.getLngLat();
          const lat = Number(pos.lat.toFixed(6));
          const lng = Number(pos.lng.toFixed(6));
          setMeetingLat(lat);
          setMeetingLng(lng);
          setCenterLat(lat);
          setCenterLng(lng);
        });
        meetingMarkerRef.current = marker;
      } else {
        meetingMarkerRef.current.setLngLat([meetingLng, meetingLat]);
      }
    } else if (meetingMarkerRef.current) {
      meetingMarkerRef.current.remove();
      meetingMarkerRef.current = null;
    }
  };

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: MAP_STYLES[mapStyleKey].style,
      center: [centerLng, centerLat],
      zoom: 15
    });
    map.addControl(new maplibregl.NavigationControl(), 'top-right');
    map.on('load', () => syncZoneOverlay(map));
    map.on('style.load', () => syncZoneOverlay(map));

    map.on('click', (e) => {
      const lat = Number(e.lngLat.lat.toFixed(6));
      const lng = Number(e.lngLat.lng.toFixed(6));
      if (boundaryModeRef.current === 'fence') {
        setFencePoints((prev) => [...prev, [lng, lat]]);
      } else if (boundaryModeRef.current === 'reward') {
        setRewardSpawns((prev) => [...prev, [lng, lat]]);
      } else {
        setCenterLat(lat);
        setCenterLng(lng);
        setMeetingLat(lat);
        setMeetingLng(lng);
      }
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      meetingMarkerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.setStyle(MAP_STYLES[mapStyleKey].style);
  }, [mapStyleKey]);

  useEffect(() => {
    if (!mapRef.current) return;
    if (mapLocked) {
      mapRef.current.dragPan.disable();
      mapRef.current.scrollZoom.disable();
    } else {
      mapRef.current.dragPan.enable();
      mapRef.current.scrollZoom.enable();
    }
  }, [mapLocked]);

  useEffect(() => {
    if (!mapRef.current) return;
    syncZoneOverlay(mapRef.current);
    rewardMarkersRef.current.forEach((m) => m.remove());
    rewardMarkersRef.current = rewardSpawns.map(([lng, lat]) =>
      new maplibregl.Marker({ color: '#36BFA1' }).setLngLat([lng, lat]).addTo(mapRef.current!)
    );
  }, [centerLat, centerLng, radiusM, meetingLat, meetingLng, boundaryMode, fencePoints, hasPin, rewardSpawns]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (boundaryMode === 'fence' && fencePoints.length < 3) {
      setStatus('Click at least 3 points on the map to form a fenced arena.');
      return;
    }
    setStatus('Saving...');
    try {
      const polygonGeojson =
        boundaryMode === 'fence'
          ? { type: 'Polygon', coordinates: [[...fencePoints, fencePoints[0]]] }
          : null;

      await apiFetch('/admin/maps', {
        method: 'POST',
        body: JSON.stringify({
          name,
          center_lat: centerLat,
          center_lng: centerLng,
          radius_m: boundaryMode === 'radius' ? radiusM : null,
          polygon_geojson: polygonGeojson,
          meeting_point_lat: meetingLat,
          meeting_point_lng: meetingLng,
          meeting_tolerance_m: toleranceM
        })
      });
      setStatus('Arena saved to database!');
      onMapSaved();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to save map');
    }
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: 16, background: 'var(--bg-panel)', border: '1px solid var(--border-subtle)', padding: 18, borderRadius: 12 }}>
      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <MapPin size={18} color="var(--lime)" />
          <h3 style={{ margin: 0, fontSize: 15 }}>Arena & Boundary Config</h3>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
          <button type="button" onClick={() => setBoundaryMode('radius')} style={modeBtn(boundaryMode === 'radius')}>
            <Crosshair size={13} /> Radius
          </button>
          <button type="button" onClick={() => setBoundaryMode('fence')} style={modeBtn(boundaryMode === 'fence')}>
            <Pentagon size={13} /> Fence
          </button>
          <button type="button" onClick={() => setBoundaryMode('reward')} style={modeBtn(boundaryMode === 'reward')}>
            <MapPin size={13} /> Rewards ({rewardSpawns.length})
          </button>
        </div>

        <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
          {boundaryMode === 'fence'
            ? `Click points on the map to draw a fenced boundary (${fencePoints.length} pts).`
            : boundaryMode === 'reward'
              ? `Click on the map to place random Reward/Pickup spawn placeholders (${rewardSpawns.length} placed).`
              : 'Click or drag the red pin to move the Game Zone & Meeting Point.'}
        </p>

        {boundaryMode === 'fence' && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => setFencePoints((p) => p.slice(0, -1))} style={secBtn}>
              Undo Point
            </button>
            <button type="button" onClick={() => setFencePoints([])} style={secBtn}>
              <RotateCcw size={13} /> Clear Fence
            </button>
          </div>
        )}

        <label style={labelStyle}>
          Arena Name
          <input value={name} onChange={(e) => setName(e.target.value)} style={inputStyle} required />
        </label>

        {boundaryMode === 'radius' && (
          <label style={labelStyle}>
            Playable Radius: <strong className="mono" style={{ color: 'var(--lime)' }}>{radiusM}m</strong>
            <input type="range" min={100} max={3000} step={50} value={radiusM} onChange={(e) => setRadiusM(Number(e.target.value))} style={{ width: '100%', accentColor: '#D5FF39' }} />
          </label>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <label style={labelStyle}>
            Meeting Lat
            <input type="number" step="0.000001" value={meetingLat} onChange={(e) => setMeetingLat(Number(e.target.value))} style={inputStyle} />
          </label>
          <label style={labelStyle}>
            Meeting Lng
            <input type="number" step="0.000001" value={meetingLng} onChange={(e) => setMeetingLng(Number(e.target.value))} style={inputStyle} />
          </label>
        </div>

        <label style={labelStyle}>
          Meeting Tolerance (m)
          <input type="number" min={5} max={200} value={toleranceM} onChange={(e) => setToleranceM(Number(e.target.value))} style={inputStyle} />
        </label>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <button type="button" onClick={() => setMapLocked((v) => !v)} style={modeBtn(mapLocked)}>
            {mapLocked ? <Lock size={14} /> : <Unlock size={14} />} {mapLocked ? 'Map Locked' : 'Lock Map'}
          </button>
          <button
            type="button"
            onClick={() => {
              setHasPin((v) => !v);
            }}
            style={secBtn}
          >
            <Trash2 size={14} /> {hasPin ? 'Remove Pin' : 'Restore Pin'}
          </button>
        </div>

        <button type="submit" style={btnStyle}>
          <Save size={15} /> SAVE ARENA
        </button>
        {status && <div style={{ fontSize: 12, color: 'var(--teal)' }}>{status}</div>}
      </form>

      <div style={{ position: 'relative', minHeight: 500, borderRadius: 10, overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
        <div style={{ position: 'absolute', top: 12, left: 12, zIndex: 10, display: 'flex', gap: 4, background: 'rgba(16,22,25,0.9)', padding: 5, borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
          <Layers size={14} color="var(--text-muted)" style={{ alignSelf: 'center', marginLeft: 4 }} />
          {(['tactical', 'street', 'satellite'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setMapStyleKey(k)}
              style={{
                padding: '4px 9px',
                borderRadius: 5,
                border: 'none',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                background: mapStyleKey === k ? 'var(--lime)' : 'transparent',
                color: mapStyleKey === k ? '#101619' : 'var(--text-muted)'
              }}
            >
              {MAP_STYLES[k].label}
            </button>
          ))}
        </div>
        <div
          ref={mapContainerRef}
          style={{
            width: '100%',
            height: '100%',
            minHeight: 500,
            cursor: boundaryMode === 'fence' ? 'crosshair' : mapLocked ? 'crosshair' : 'grab',
            filter: mapStyleKey === 'tactical' ? 'invert(92%) hue-rotate(180deg) contrast(1.12) saturate(0.8)' : 'none'
          }}
        />
      </div>
    </div>
  );
}

const labelStyle: React.CSSProperties = { fontSize: 11, color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: 4 };
const inputStyle: React.CSSProperties = { width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border-subtle)', background: 'var(--bg-base)', color: 'var(--text-main)' };
const btnStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '10px 14px', borderRadius: 8, border: 'none', background: 'var(--lime)', color: '#101619', fontWeight: 800, cursor: 'pointer' };
const secBtn: React.CSSProperties = { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '6px 10px', borderRadius: 6, border: '1px solid var(--border-subtle)', background: 'var(--bg-elevated)', color: 'var(--text-main)', fontSize: 12, cursor: 'pointer' };
const modeBtn = (active: boolean): React.CSSProperties => ({ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '8px', borderRadius: 6, border: active ? '1px solid var(--lime)' : '1px solid var(--border-subtle)', background: active ? 'rgba(213,255,57,0.12)' : 'var(--bg-base)', color: active ? 'var(--lime)' : 'var(--text-muted)', fontSize: 12, fontWeight: 700, cursor: 'pointer' });
