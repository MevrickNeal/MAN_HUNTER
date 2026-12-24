import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

export interface MapRewardItem {
  id: string;
  item_kind: 'health' | 'ability';
  ability_type?: string | null;
  lat: number;
  lng: number;
  active: boolean;
}

interface LiveMapProps {
  centerLat: number;
  centerLng: number;
  playerLat: number | null;
  playerLng: number | null;
  meetingLat: number;
  meetingLng: number;
  tileStyle?: string | null;
  items?: MapRewardItem[];
}

const DEFAULT_TACTICAL_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    carto: {
      type: 'raster',
      tiles: ['https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap © CARTO'
    }
  },
  layers: [{ id: 'carto-dark', type: 'raster', source: 'carto' }]
};

export function LiveMap({
  centerLat,
  centerLng,
  playerLat,
  playerLng,
  meetingLat,
  meetingLng,
  tileStyle,
  items = []
}: LiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const playerMarkerRef = useRef<maplibregl.Marker | null>(null);
  const meetingMarkerRef = useRef<maplibregl.Marker | null>(null);
  const itemMarkersRef = useRef<maplibregl.Marker[]>([]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: tileStyle || DEFAULT_TACTICAL_STYLE,
      center: [centerLng, centerLat],
      zoom: 16
    });

    meetingMarkerRef.current = new maplibregl.Marker({ color: '#f59e0b' })
      .setLngLat([meetingLng, meetingLat])
      .addTo(map);

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || playerLat == null || playerLng == null) return;
    if (!playerMarkerRef.current) {
      playerMarkerRef.current = new maplibregl.Marker({ color: '#3b82f6' })
        .setLngLat([playerLng, playerLat])
        .addTo(mapRef.current);
    } else {
      playerMarkerRef.current.setLngLat([playerLng, playerLat]);
    }
    mapRef.current.easeTo({ center: [playerLng, playerLat], duration: 500 });
  }, [playerLat, playerLng]);

  useEffect(() => {
    if (!mapRef.current) return;
    itemMarkersRef.current.forEach((m) => m.remove());
    itemMarkersRef.current = items
      .filter((it) => it.active)
      .map((it) => {
        const el = document.createElement('div');
        el.style.width = '28px';
        el.style.height = '28px';
        el.style.borderRadius = '50%';
        el.style.display = 'grid';
        el.style.placeItems = 'center';
        el.style.fontWeight = '800';
        el.style.fontSize = '14px';
        el.style.boxShadow = '0 0 12px rgba(0,0,0,0.7)';
        if (it.item_kind === 'health') {
          el.style.background = '#36BFA1';
          el.style.color = '#101619';
          el.style.border = '2px solid #fff';
          el.textContent = '+';
        } else {
          el.style.background = '#D5FF39';
          el.style.color = '#101619';
          el.style.border = '2px solid #fff';
          el.textContent = '★';
        }
        return new maplibregl.Marker({ element: el })
          .setLngLat([it.lng, it.lat])
          .addTo(mapRef.current!);
      });
  }, [items]);

  return <div ref={containerRef} style={{ width: '100%', height: 340, borderRadius: 12, overflow: 'hidden', border: '1px solid #1e293b' }} />;
}
