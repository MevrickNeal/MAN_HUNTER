import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Activity, Compass, Crosshair, Layers, Radio, ShieldAlert } from 'lucide-react';

interface LiveOperationsMapProps {
  matches: Array<{
    id: string;
    code: string;
    title: string;
    status: string;
    map_name: string;
    center_lat?: number;
    center_lng?: number;
    radius_m?: number;
    player_count: number;
  }>;
}

const STYLES: Record<string, { label: string; style: maplibregl.StyleSpecification }> = {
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

export function LiveOperationsMap({ matches }: LiveOperationsMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [styleKey, setStyleKey] = useState<'tactical' | 'street' | 'satellite'>('tactical');
  const [is3D, setIs3D] = useState(true);
  const [selectedMatchId, setSelectedMatchId] = useState<string>(matches[0]?.id ?? '');

  const activeMatch = matches.find((m) => m.id === selectedMatchId) ?? matches[0];
  const centerLat = activeMatch?.center_lat ?? 23.8223;
  const centerLng = activeMatch?.center_lng ?? 90.3547;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: STYLES[styleKey].style,
      center: [centerLng, centerLat],
      zoom: 15,
      pitch: is3D ? 50 : 0
    });
    map.addControl(new maplibregl.NavigationControl(), 'bottom-right');
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.setStyle(STYLES[styleKey].style);
  }, [styleKey]);

  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.easeTo({ pitch: is3D ? 50 : 0, center: [centerLng, centerLat], duration: 500 });
  }, [is3D, centerLat, centerLng]);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 14, height: 'calc(100vh - 140px)', minHeight: 540 }}>
      <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border-subtle)', background: '#0b1013' }}>
        <div
          ref={containerRef}
          style={{
            width: '100%',
            height: '100%',
            filter: styleKey === 'tactical' ? 'invert(92%) hue-rotate(180deg) contrast(1.12) saturate(0.8)' : 'none'
          }}
        />

        {/* Top-left tactical HUD */}
        <div style={{ position: 'absolute', top: 14, left: 14, zIndex: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <div style={hudPill}>
            <Radio size={14} color="var(--teal)" />
            <span className="mono" style={{ fontSize: 12, color: 'var(--teal)' }}>LIVE OPS</span>
          </div>
          {activeMatch && (
            <div style={hudPill}>
              <Crosshair size={14} color="var(--lime)" />
              <span className="mono" style={{ fontSize: 12 }}>{activeMatch.code} · {activeMatch.status.toUpperCase()}</span>
            </div>
          )}
          <div style={{ ...hudPill, gap: 4 }}>
            <Layers size={14} color="var(--text-muted)" />
            {(['tactical', 'street', 'satellite'] as const).map((k) => (
              <button
                key={k}
                onClick={() => setStyleKey(k)}
                style={{
                  padding: '3px 8px',
                  borderRadius: 4,
                  border: 'none',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: styleKey === k ? 'var(--lime)' : 'transparent',
                  color: styleKey === k ? '#101619' : 'var(--text-muted)'
                }}
              >
                {STYLES[k].label}
              </button>
            ))}
            <button
              onClick={() => setIs3D((v) => !v)}
              style={{
                padding: '3px 8px',
                borderRadius: 4,
                border: '1px solid var(--border-subtle)',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                background: is3D ? 'rgba(54,191,161,0.2)' : 'transparent',
                color: is3D ? 'var(--teal)' : 'var(--text-muted)'
              }}
            >
              {is3D ? '3D' : '2D'}
            </button>
          </div>
        </div>

        {/* Bottom-left telemetry bar */}
        <div style={{ position: 'absolute', bottom: 14, left: 14, zIndex: 10, ...hudPill }}>
          <Compass size={14} color="var(--lime)" />
          <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {centerLat.toFixed(5)}° N, {centerLng.toFixed(5)}° E · SAFE ZONE ACTIVE
          </span>
        </div>
      </div>

      {/* Right Live Telemetry & Event Feed */}
      <div style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-subtle)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 700, letterSpacing: 0.6 }}>TACTICAL FEED</span>
          <Activity size={15} color="var(--teal)" />
        </div>

        <label style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>
          MONITORED MATCH
          <select
            value={selectedMatchId}
            onChange={(e) => setSelectedMatchId(e.target.value)}
            style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border-subtle)', background: 'var(--bg-base)', color: 'var(--text-main)' }}
          >
            {matches.length === 0 && <option value="">No matches available</option>}
            {matches.map((m) => (
              <option key={m.id} value={m.id}>{m.code} — {m.title}</option>
            ))}
          </select>
        </label>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div style={statBox}>
            <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>PLAYERS</span>
            <strong className="mono" style={{ fontSize: 18, color: 'var(--lime)' }}>{activeMatch?.player_count ?? 0}</strong>
          </div>
          <div style={statBox}>
            <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>SHRINK STAGE</span>
            <strong className="mono" style={{ fontSize: 18, color: 'var(--teal)' }}>0 / 4</strong>
          </div>
        </div>

        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginTop: 4 }}>LIVE ALERTS & EVENTS</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
          <div style={{ padding: 10, borderRadius: 8, background: 'var(--bg-elevated)', borderLeft: '3px solid var(--teal)' }}>
            <div className="mono" style={{ fontSize: 10, color: 'var(--teal)' }}>SYSTEM NOMINAL</div>
            <div style={{ marginTop: 2 }}>GPS telemetry & PostGIS zone engine armed.</div>
          </div>
          <div style={{ padding: 10, borderRadius: 8, background: 'var(--bg-elevated)', borderLeft: '3px solid var(--red)', display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <ShieldAlert size={15} color="var(--red)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div className="mono" style={{ fontSize: 10, color: 'var(--red)' }}>AWAITING MATCH START</div>
              <div style={{ marginTop: 2, color: 'var(--text-muted)' }}>Hunter & Survivor markers appear once match is active.</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const hudPill: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  background: 'rgba(16, 22, 25, 0.88)',
  backdropFilter: 'blur(8px)',
  border: '1px solid var(--border-subtle)',
  padding: '6px 10px',
  borderRadius: 8
};

const statBox: React.CSSProperties = {
  background: 'var(--bg-base)',
  border: '1px solid var(--border-subtle)',
  borderRadius: 8,
  padding: 10,
  display: 'flex',
  flexDirection: 'column',
  gap: 2
};
