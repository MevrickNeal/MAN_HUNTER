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
  try {
    await Geolocation.requestPermissions();
    const watchId = await Geolocation.watchPosition(
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 2000 },
      (pos, err) => {
        if (err) {
          onError(err.message);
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
  } catch (err) {
    onError(err instanceof Error ? err.message : 'GPS permission denied');
    return '';
  }
}

export async function stopGpsWatch(watchId: string) {
  if (watchId) {
    await Geolocation.clearWatch({ id: watchId });
  }
}
