import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { apiFetch } from '../api';

interface MapConfiguratorProps {
  onMapSaved: () => void;
}

export function MapConfigurator({ onMapSaved }: MapConfiguratorProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

  const [name, setName] = useState('City Park Arena');
  const [centerLat, setCenterLat] = useState(40.7829);
  const [centerLng, setCenterLng] = useState(-73.9654);
  const [useRadius, setUseRadius] = useState(true);
  const [radiusM, setRadiusM] = useState(500);
  const [meetingLat, setMeetingLat] = useState(40.7829);
  const [meetingLng, setMeetingLng] = useState(-73.9654);
  const [toleranceM, setToleranceM] = useState(20);
  const [status, setStatus] = useState('');

  const tileStyle =
    import.meta.env.VITE_MAP_TILE_STYLE || 'https://demotiles.maplibre.org/style.json';

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: tileStyle,
      center: [centerLng, centerLat],
      zoom: 14,
      pitch: 45
    });

    map.addControl(new maplibregl.NavigationControl(), 'top-right');

    map.on('click', (e) => {
      setCenterLat(Number(e.lngLat.lat.toFixed(6)));
      setCenterLng(Number(e.lngLat.lng.toFixed(6)));
      setMeetingLat(Number(e.lngLat.lat.toFixed(6)));
      setMeetingLng(Number(e.lngLat.lng.toFixed(6)));
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.flyTo({ center: [centerLng, centerLat], zoom: 14 });
  }, [centerLat, centerLng]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setStatus('Saving...');
    try {
      await apiFetch('/admin/maps', {
        method: 'POST',
        body: JSON.stringify({
          name,
          center_lat: centerLat,
          center_lng: centerLng,
          radius_m: useRadius ? radiusM : null,
          meeting_point_lat: meetingLat,
          meeting_point_lng: meetingLng,
          meeting_tolerance_m: toleranceM
        })
      });
      setStatus('Map configuration saved!');
      onMapSaved();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to save map');
    }
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: 16, background: '#111827', padding: 16, borderRadius: 12 }}>
      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h3 style={{ margin: 0 }}>Map & Match Area Config</h3>
        <label>
          Arena Name
          <input value={name} onChange={(e) => setName(e.target.value)} style={inputStyle} required />
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <label>
            Center Lat
            <input type="number" step="0.000001" value={centerLat} onChange={(e) => setCenterLat(Number(e.target.value))} style={inputStyle} />
          </label>
          <label>
            Center Lng
            <input type="number" step="0.000001" value={centerLng} onChange={(e) => setCenterLng(Number(e.target.value))} style={inputStyle} />
          </label>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input type="checkbox" checked={useRadius} onChange={(e) => setUseRadius(e.target.checked)} />
          Enable Playable Radius (metres)
        </label>

        {useRadius && (
          <label>
            Radius (m)
            <input type="number" min={50} max={10000} value={radiusM} onChange={(e) => setRadiusM(Number(e.target.value))} style={inputStyle} />
          </label>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <label>
            Meeting Lat
            <input type="number" step="0.000001" value={meetingLat} onChange={(e) => setMeetingLat(Number(e.target.value))} style={inputStyle} />
          </label>
          <label>
            Meeting Lng
            <input type="number" step="0.000001" value={meetingLng} onChange={(e) => setMeetingLng(Number(e.target.value))} style={inputStyle} />
          </label>
        </div>

        <label>
          Meeting Tolerance (m)
          <input type="number" min={5} max={200} value={toleranceM} onChange={(e) => setToleranceM(Number(e.target.value))} style={inputStyle} />
        </label>

        <button type="submit" style={btnStyle}>Save Map Configuration</button>
        {status && <div style={{ fontSize: 13, color: '#93c5fd' }}>{status}</div>}
      </form>

      <div ref={mapContainerRef} style={{ minHeight: 420, borderRadius: 10, overflow: 'hidden', border: '1px solid #374151' }} />
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '8px 10px',
  borderRadius: 6,
  border: '1px solid #374151',
  background: '#1f2937',
  color: '#f9fafb',
  marginTop: 4,
  boxSizing: 'border-box'
};

const btnStyle: React.CSSProperties = {
  padding: '10px 14px',
  borderRadius: 8,
  border: 'none',
  background: '#dc2626',
  color: '#fff',
  fontWeight: 600,
  cursor: 'pointer'
};
