import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

interface LiveMapProps {
  centerLat: number;
  centerLng: number;
  playerLat: number | null;
  playerLng: number | null;
  meetingLat: number;
  meetingLng: number;
  tileStyle?: string | null;
}

export function LiveMap({
  centerLat,
  centerLng,
  playerLat,
  playerLng,
  meetingLat,
  meetingLng,
  tileStyle
}: LiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const playerMarkerRef = useRef<maplibregl.Marker | null>(null);
  const meetingMarkerRef = useRef<maplibregl.Marker | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: tileStyle || import.meta.env.VITE_MAP_TILE_STYLE || 'https://demotiles.maplibre.org/style.json',
      center: [centerLng, centerLat],
      zoom: 15,
      pitch: 45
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

  return <div ref={containerRef} style={{ width: '100%', height: 320, borderRadius: 12, overflow: 'hidden' }} />;
}
