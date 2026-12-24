import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Crosshair,
  Ghost,
  HeartPulse,
  Layers,
  Lock,
  MapPin,
  Pentagon,
  Radar,
  Redo2,
  RotateCcw,
  Save,
  Shield,
  Trash2,
  Undo2,
  Unlock,
  Zap
} from 'lucide-react';
import { apiFetch } from '../api';

export type RewardKind = 'health' | 'shield' | 'speed' | 'radar' | 'ghost' | 'fake_pin';

export interface RewardPin {
  lng: number;
  lat: number;
  kind: RewardKind;
}

export interface SavedMapItem {
  id: string;
  name: string;
  center_lat: number;
  center_lng: number;
  radius_m: number | null;
  polygon_geojson?: { type: 'Polygon'; coordinates: number[][][] } | null;
  meeting_point_lat?: number;
  meeting_point_lng?: number;
  meeting_tolerance_m?: number;
}

interface MapConfiguratorProps {
  savedMaps?: SavedMapItem[];
  onMapSaved: () => void;
}

const REWARD_META: Record<RewardKind, { label: string; color: string; symbol: string }> = {
  health: { label: 'Health', color: '#36BFA1', symbol: '+' },
  shield: { label: 'Shield', color: '#00E5FF', symbol: '🛡' },
  speed: { label: 'Speed', color: '#D5FF39', symbol: '⚡' },
  radar: { label: 'Radar', color: '#FFB020', symbol: '◎' },
  ghost: { label: 'Ghost (5m Invisible)', color: '#C084FC', symbol: '👻' },
  fake_pin: { label: 'Fake Pin (30s Spoof)', color: '#F472B6', symbol: '⌖' }
};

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
    label: 'STREET',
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
    label: 'SATELLITE',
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

function createCircleGeoJSON(lat: number, lng: number, radiusM: number, points = 64): GeoJSON.FeatureCollection {
  const coords: [number, number][] = [];
  const km = radiusM / 1000;
  const distanceX = km / (111.32 * Math.cos((lat * Math.PI) / 180));
  const distanceY = km / 110.574;
  for (let i = 0; i <= points; i++) {
    const theta = (i / points) * (2 * Math.PI);
    coords.push([lng + distanceX * Math.cos(theta), lat + distanceY * Math.sin(theta)]);
  }
  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [coords] } }]
  };
}

/** Spherical polygon area in square meters */
function computePolygonAreaSqM(pts: [number, number][]): number {
  if (pts.length < 3) return 0;
  const R = 6371000;
  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    const [lng1, lat1] = pts[i];
    const [lng2, lat2] = pts[(i + 1) % pts.length];
    const radLat1 = (lat1 * Math.PI) / 180;
    const radLat2 = (lat2 * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    total += dLng * (2 + Math.sin(radLat1) + Math.sin(radLat2));
  }
  return Math.abs((total * R * R) / 2);
}

export function MapConfigurator({ savedMaps = [], onMapSaved }: MapConfiguratorProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const meetingMarkerRef = useRef<maplibregl.Marker | null>(null);
  const fenceVertexMarkersRef = useRef<maplibregl.Marker[]>([]);
  const rewardMarkersRef = useRef<maplibregl.Marker[]>([]);

  const [mapStyleKey, setMapStyleKey] = useState<'tactical' | 'street' | 'satellite'>('tactical');
  const [mapLocked, setMapLocked] = useState(false);
  const [hasPin, setHasPin] = useState(true);
  const [tool, setTool] = useState<'radius' | 'fence' | RewardKind>('fence');

  const [fencePoints, setFencePoints] = useState<[number, number][]>([]);
  const [fenceRedoStack, setFenceRedoStack] = useState<[number, number][]>([]);
  const [rewardSpawns, setRewardSpawns] = useState<RewardPin[]>([]);
  const [rewardRedoStack, setRewardRedoStack] = useState<RewardPin[]>([]);

  const [name, setName] = useState('Eastern Housing 2nd Phase, Mirpur');
  const [centerLat, setCenterLat] = useState(23.8223);
  const [centerLng, setCenterLng] = useState(90.3547);
  const [radiusM, setRadiusM] = useState(500);
  const [meetingLat, setMeetingLat] = useState(23.8223);
  const [meetingLng, setMeetingLng] = useState(90.3547);
  const [toleranceM, setToleranceM] = useState(25);
  const [status, setStatus] = useState('');
  const [activeSavedId, setActiveSavedId] = useState<string>('');

  const boundaryMode: 'radius' | 'fence' = tool === 'radius' ? 'radius' : 'fence';

  // Always keep latest overlay state in a ref so style.load NEVER uses stale closures
  const stateRef = useRef({
    tool,
    fencePoints,
    rewardSpawns,
    centerLat,
    centerLng,
    radiusM,
    meetingLat,
    meetingLng,
    hasPin
  });
  stateRef.current = {
    tool,
    fencePoints,
    rewardSpawns,
    centerLat,
    centerLng,
    radiusM,
    meetingLat,
    meetingLng,
    hasPin
  };

  const renderOverlay = (map: maplibregl.Map) => {
    const s = stateRef.current;
    const isFence = s.fencePoints.length >= 2 || s.tool === 'fence';

    let geojson: GeoJSON.FeatureCollection;
    if (s.fencePoints.length >= 3) {
      geojson = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Polygon', coordinates: [[...s.fencePoints, s.fencePoints[0]]] }
          }
        ]
      };
    } else if (s.fencePoints.length === 2) {
      geojson = {
        type: 'FeatureCollection',
        features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: s.fencePoints } }]
      };
    } else if (!isFence) {
      geojson = createCircleGeoJSON(s.centerLat, s.centerLng, s.radiusM);
    } else {
      geojson = { type: 'FeatureCollection', features: [] };
    }

    const src = map.getSource('playable-zone') as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(geojson);
    } else if (map.isStyleLoaded()) {
      map.addSource('playable-zone', { type: 'geojson', data: geojson });
      map.addLayer({
        id: 'playable-zone-fill',
        type: 'fill',
        source: 'playable-zone',
        paint: { 'fill-color': '#D5FF39', 'fill-opacity': 0.16 }
      });
      map.addLayer({
        id: 'playable-zone-line',
        type: 'line',
        source: 'playable-zone',
        paint: { 'line-color': '#D5FF39', 'line-width': 2.5 }
      });
    }

    // Fence vertex dots
    fenceVertexMarkersRef.current.forEach((m) => m.remove());
    fenceVertexMarkersRef.current = s.fencePoints.map(([lng, lat], idx) => {
      const el = document.createElement('div');
      el.style.width = '12px';
      el.style.height = '12px';
      el.style.borderRadius = '50%';
      el.style.background = idx === 0 ? '#00E5FF' : '#D5FF39';
      el.style.border = '2px solid #070a0d';
      el.style.boxShadow = '0 0 8px rgba(213,255,57,0.8)';
      return new maplibregl.Marker({ element: el }).setLngLat([lng, lat]).addTo(map);
    });

    // Reward spawn markers with distinct icons per type
    rewardMarkersRef.current.forEach((m) => m.remove());
    rewardMarkersRef.current = s.rewardSpawns.map((rp) => {
      const meta = REWARD_META[rp.kind];
      const el = document.createElement('div');
      el.style.width = '28px';
      el.style.height = '28px';
      el.style.borderRadius = '50%';
      el.style.display = 'grid';
      el.style.placeItems = 'center';
      el.style.fontWeight = '800';
      el.style.fontSize = '14px';
      el.style.background = meta.color;
      el.style.color = '#070a0d';
      el.style.border = '2px solid #fff';
      el.style.boxShadow = `0 0 12px ${meta.color}`;
      el.textContent = meta.symbol;
      el.title = `${meta.label} Spawn`;
      return new maplibregl.Marker({ element: el }).setLngLat([rp.lng, rp.lat]).addTo(map);
    });

    // Center meeting pin
    if (s.hasPin) {
      if (!meetingMarkerRef.current) {
        const marker = new maplibregl.Marker({ color: '#FF334B', draggable: true })
          .setLngLat([s.meetingLng, s.meetingLat])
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
        meetingMarkerRef.current.setLngLat([s.meetingLng, s.meetingLat]);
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
    map.on('load', () => renderOverlay(map));
    map.on('style.load', () => renderOverlay(map));

    map.on('click', (e) => {
      const lat = Number(e.lngLat.lat.toFixed(6));
      const lng = Number(e.lngLat.lng.toFixed(6));
      const activeTool = stateRef.current.tool;
      if (activeTool === 'fence') {
        setFencePoints((prev) => [...prev, [lng, lat]]);
        setFenceRedoStack([]);
      } else if (activeTool === 'radius') {
        setCenterLat(lat);
        setCenterLng(lng);
        setMeetingLat(lat);
        setMeetingLng(lng);
      } else {
        setRewardSpawns((prev) => [...prev, { lng, lat, kind: activeTool }]);
        setRewardRedoStack([]);
      }
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      meetingMarkerRef.current = null;
      fenceVertexMarkersRef.current = [];
      rewardMarkersRef.current = [];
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
    renderOverlay(mapRef.current);
  }, [tool, centerLat, centerLng, radiusM, meetingLat, meetingLng, fencePoints, hasPin, rewardSpawns]);

  function handleUndo() {
    if (tool === 'fence' || (tool !== 'radius' && rewardSpawns.length === 0)) {
      if (fencePoints.length === 0) return;
      const last = fencePoints[fencePoints.length - 1];
      setFencePoints((p) => p.slice(0, -1));
      setFenceRedoStack((r) => [...r, last]);
    } else if (tool !== 'radius') {
      const last = rewardSpawns[rewardSpawns.length - 1];
      setRewardSpawns((p) => p.slice(0, -1));
      setRewardRedoStack((r) => [...r, last]);
    }
  }

  function handleRedo() {
    if (tool === 'fence') {
      if (fenceRedoStack.length === 0) return;
      const last = fenceRedoStack[fenceRedoStack.length - 1];
      setFenceRedoStack((r) => r.slice(0, -1));
      setFencePoints((p) => [...p, last]);
    } else if (tool !== 'radius') {
      if (rewardRedoStack.length === 0) return;
      const last = rewardRedoStack[rewardRedoStack.length - 1];
      setRewardRedoStack((r) => r.slice(0, -1));
      setRewardSpawns((p) => [...p, last]);
    }
  }

  function handleLoadSaved(m: SavedMapItem) {
    setActiveSavedId(m.id);
    setName(m.name);
    setCenterLat(m.center_lat);
    setCenterLng(m.center_lng);
    setMeetingLat(m.meeting_point_lat ?? m.center_lat);
    setMeetingLng(m.meeting_point_lng ?? m.center_lng);
    setToleranceM(m.meeting_tolerance_m ?? 25);

    const ring = m.polygon_geojson?.coordinates?.[0];
    if (ring && ring.length >= 4) {
      // Remove duplicate closing coordinate
      const pts = ring.slice(0, -1).map(([lng, lat]) => [lng, lat] as [number, number]);
      setFencePoints(pts);
      setFenceRedoStack([]);
      setTool('fence');
    } else {
      setFencePoints([]);
      setRadiusM(m.radius_m ?? 500);
      setTool('radius');
    }
    mapRef.current?.flyTo({ center: [m.center_lng, m.center_lat], zoom: 15, duration: 600 });
    setStatus(`Loaded saved arena: ${m.name}`);
  }

  const areaSqM =
    fencePoints.length >= 3
      ? Math.round(computePolygonAreaSqM(fencePoints))
      : Math.round(Math.PI * radiusM * radiusM);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const useFence = fencePoints.length >= 3;
    setStatus('Saving arena...');
    try {
      const polygonGeojson = useFence
        ? { type: 'Polygon', coordinates: [[...fencePoints, fencePoints[0]]] }
        : null;

      await apiFetch('/admin/maps', {
        method: 'POST',
        body: JSON.stringify({
          name,
          center_lat: centerLat,
          center_lng: centerLng,
          radius_m: useFence ? null : radiusM,
          polygon_geojson: polygonGeojson,
          meeting_point_lat: meetingLat,
          meeting_point_lng: meetingLng,
          meeting_tolerance_m: toleranceM
        })
      });
      setStatus(`Saved "${name}" (${areaSqM.toLocaleString()} m²)`);
      onMapSaved();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to save map');
    }
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: 16 }}>
      {/* Left Config & Saved Arenas */}
      <form onSubmit={handleSave} className="ctos-panel" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <MapPin size={18} color="var(--lime)" />
          <h3 style={{ margin: 0, fontSize: 15, letterSpacing: 1 }}>ARENA & BOUNDARY</h3>
        </div>

        <div style={{ background: 'rgba(0,229,255,0.06)', border: '1px solid rgba(0,229,255,0.22)', padding: '8px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="mono" style={{ fontSize: 10, color: 'var(--cyan)' }}>LAND AREA</span>
          <span className="mono" style={{ fontSize: 14, fontWeight: 700, color: 'var(--lime)' }}>
            {areaSqM.toLocaleString()} m²
          </span>
        </div>

        <label style={labelStyle}>
          ARENA NAME
          <input value={name} onChange={(e) => setName(e.target.value)} style={inputStyle} required />
        </label>

        {boundaryMode === 'radius' && fencePoints.length < 3 && (
          <label style={labelStyle}>
            RADIUS: <strong className="mono" style={{ color: 'var(--lime)' }}>{radiusM}m</strong>
            <input type="range" min={100} max={3000} step={50} value={radiusM} onChange={(e) => setRadiusM(Number(e.target.value))} style={{ width: '100%', accentColor: '#D5FF39' }} />
          </label>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <label style={labelStyle}>
            MEETING LAT
            <input type="number" step="0.000001" value={meetingLat} onChange={(e) => setMeetingLat(Number(e.target.value))} style={inputStyle} />
          </label>
          <label style={labelStyle}>
            MEETING LNG
            <input type="number" step="0.000001" value={meetingLng} onChange={(e) => setMeetingLng(Number(e.target.value))} style={inputStyle} />
          </label>
        </div>

        <label style={labelStyle}>
          MEETING TOLERANCE (m)
          <input type="number" min={5} max={200} value={toleranceM} onChange={(e) => setToleranceM(Number(e.target.value))} style={inputStyle} />
        </label>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <button type="button" onClick={() => setHasPin((v) => !v)} style={secBtn}>
            <Trash2 size={13} /> {hasPin ? 'Hide Pin' : 'Show Pin'}
          </button>
          <button type="button" onClick={() => { setFencePoints([]); setFenceRedoStack([]); setRewardSpawns([]); setRewardRedoStack([]); }} style={secBtn}>
            <RotateCcw size={13} /> Reset All
          </button>
        </div>

        <button type="submit" className="ctos-btn" style={btnStyle}>
          <Save size={15} /> SAVE ARENA
        </button>
        {status && <div className="mono" style={{ fontSize: 11, color: 'var(--teal)' }}>{status}</div>}

        {savedMaps.length > 0 && (
          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1 }}>
              SAVED ARENAS ({savedMaps.length})
            </div>
            <div style={{ maxHeight: 150, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
              {savedMaps.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleLoadSaved(m)}
                  style={{
                    textAlign: 'left',
                    padding: '7px 10px',
                    border: activeSavedId === m.id ? '1px solid var(--lime)' : '1px solid var(--border-subtle)',
                    background: activeSavedId === m.id ? 'rgba(213,255,57,0.1)' : 'var(--bg-base)',
                    color: 'var(--text-main)',
                    fontSize: 12,
                    cursor: 'pointer'
                  }}
                >
                  <div style={{ fontWeight: 600 }}>{m.name}</div>
                  <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                    {m.polygon_geojson ? 'Fenced Polygon' : `${m.radius_m ?? 500}m Radius`}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </form>

      {/* Map Canvas with Floating Tool Selection Sidebar */}
      <div className="ctos-panel" style={{ position: 'relative', minHeight: 540, overflow: 'hidden' }}>
        {/* Left Vertical Drawing Tool Sidebar */}
        <div
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            zIndex: 10,
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
            background: 'rgba(10, 15, 19, 0.92)',
            border: '1px solid var(--border-subtle)',
            padding: 6,
            backdropFilter: 'blur(8px)'
          }}
        >
          <ToolBtn active={tool === 'fence'} title="Draw Fence" onClick={() => setTool('fence')} icon={<Pentagon size={16} />} label="FENCE" />
          <ToolBtn active={tool === 'radius'} title="Radius Zone" onClick={() => setTool('radius')} icon={<Crosshair size={16} />} label="RADIUS" />
          <div style={{ height: 1, background: 'var(--border-subtle)', margin: '2px 0' }} />
          <ToolBtn active={false} title="Undo" onClick={handleUndo} icon={<Undo2 size={15} />} label="UNDO" />
          <ToolBtn active={false} title="Redo" onClick={handleRedo} icon={<Redo2 size={15} />} label="REDO" />
          <ToolBtn active={mapLocked} title="Lock Map" onClick={() => setMapLocked((v) => !v)} icon={mapLocked ? <Lock size={15} /> : <Unlock size={15} />} label={mapLocked ? 'LOCK' : 'PAN'} />
          <div style={{ height: 1, background: 'var(--border-subtle)', margin: '2px 0' }} />
          <ToolBtn active={tool === 'health'} title="Health Pickup" onClick={() => setTool('health')} icon={<HeartPulse size={15} color="#36BFA1" />} label="HP" />
          <ToolBtn active={tool === 'shield'} title="Shield Drop" onClick={() => setTool('shield')} icon={<Shield size={15} color="#00E5FF" />} label="SHD" />
          <ToolBtn active={tool === 'speed'} title="Speed Boost" onClick={() => setTool('speed')} icon={<Zap size={15} color="#D5FF39" />} label="SPD" />
          <ToolBtn active={tool === 'radar'} title="Radar Ping" onClick={() => setTool('radar')} icon={<Radar size={15} color="#FFB020" />} label="RDR" />
          <ToolBtn active={tool === 'ghost'} title="Ghost (5m Invisible)" onClick={() => setTool('ghost')} icon={<Ghost size={15} color="#C084FC" />} label="GHOST" />
          <ToolBtn active={tool === 'fake_pin'} title="Fake Pin (30s Decoy)" onClick={() => setTool('fake_pin')} icon={<MapPin size={15} color="#F472B6" />} label="FAKE" />
        </div>

        {/* Top-Center Map Style Switcher */}
        <div style={{ position: 'absolute', top: 12, left: 78, zIndex: 10, display: 'flex', gap: 4, background: 'rgba(10,15,19,0.92)', padding: 5, border: '1px solid var(--border-subtle)' }}>
          <Layers size={14} color="var(--cyan)" style={{ alignSelf: 'center', marginLeft: 4 }} />
          {(['tactical', 'street', 'satellite'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setMapStyleKey(k)}
              style={{
                padding: '4px 10px',
                border: 'none',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                background: mapStyleKey === k ? 'var(--lime)' : 'transparent',
                color: mapStyleKey === k ? '#070a0d' : 'var(--text-muted)'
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
            minHeight: 540,
            cursor: mapLocked ? 'crosshair' : tool === 'fence' ? 'crosshair' : 'grab',
            filter: mapStyleKey === 'tactical' ? 'invert(92%) hue-rotate(180deg) contrast(1.12) saturate(0.8)' : 'none'
          }}
        />
      </div>
    </div>
  );
}

function ToolBtn({ active, title, onClick, icon, label }: { active: boolean; title: string; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      style={{
        width: 48,
        padding: '6px 2px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 2,
        border: active ? '1px solid var(--lime)' : '1px solid transparent',
        background: active ? 'rgba(213,255,57,0.16)' : 'transparent',
        color: active ? 'var(--lime)' : 'var(--text-main)',
        cursor: 'pointer',
        fontSize: 9,
        fontWeight: 700
      }}
    >
      {icon}
      <span className="mono">{label}</span>
    </button>
  );
}

const labelStyle: React.CSSProperties = { fontSize: 10, color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: 4, letterSpacing: 0.8 };
const inputStyle: React.CSSProperties = { width: '100%', padding: '8px 10px', border: '1px solid var(--border-subtle)', background: 'var(--bg-base)', color: 'var(--text-main)', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 };
const btnStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '10px 14px', border: 'none', background: 'var(--lime)', color: '#070a0d', fontWeight: 800, cursor: 'pointer' };
const secBtn: React.CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '7px 10px', border: '1px solid var(--border-subtle)', background: 'var(--bg-elevated)', color: 'var(--text-main)', fontSize: 11, cursor: 'pointer' };
