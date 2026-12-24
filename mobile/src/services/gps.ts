import { Geolocation } from '@capacitor/geolocation';

export interface GpsFix {
  lat: number;
  lng: number;
  accuracyM: number;
}

export async function startGpsWatch(
  onFix: (fix: GpsFix) => void,
  onError: (msg: string) => void
): Promise<string> {
  // Prefer native Capacitor Geolocation, fall back cleanly to browser Web Geolocation API
  try {
    try {
      await Geolocation.requestPermissions();
    } catch {
      // On web browsers requestPermissions may throw or be unimplemented; proceed to watchPosition
    }

    const watchId = await Geolocation.watchPosition(
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 3000 },
      (pos, err) => {
        if (err) {
          onError(err.message || 'GPS unavailable — enable location permission');
          return;
        }
        if (pos) {
          onFix({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: pos.coords.accuracy
          });
        }
      }
    );
    return watchId;
  } catch {
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      const id = navigator.geolocation.watchPosition(
        (pos) => {
          onFix({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: pos.coords.accuracy
          });
        },
        (err) => onError(err.message || 'Browser location denied — allow GPS in site settings'),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 3000 }
      );
      return `web:${id}`;
    }
    onError('Geolocation is not supported on this device/browser.');
    return '';
  }
}

export async function stopGpsWatch(watchId: string) {
  if (!watchId) return;
  if (watchId.startsWith('web:')) {
    const id = Number(watchId.slice(4));
    if (!Number.isNaN(id) && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(id);
    }
    return;
  }
  try {
    await Geolocation.clearWatch({ id: watchId });
  } catch {
    // ignore cleanup error
  }
}
