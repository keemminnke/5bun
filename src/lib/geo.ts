export type LatLng = { latitude: number; longitude: number };

/** Landmarks the intent parser can resolve without a network geocoder. */
export const LANDMARKS: Record<string, LatLng & { label: string }> = {
  성수: { label: "성수동", latitude: 37.5445, longitude: 127.0557 },
  성수동: { label: "성수동", latitude: 37.5445, longitude: 127.0557 },
  성수역: { label: "성수역", latitude: 37.5447, longitude: 127.0557 },
  뚝섬: { label: "뚝섬역", latitude: 37.5471, longitude: 127.0473 },
  서울숲: { label: "서울숲", latitude: 37.5444, longitude: 127.0374 },
  건대: { label: "건대입구", latitude: 37.5403, longitude: 127.0695 },
  왕십리: { label: "왕십리역", latitude: 37.5613, longitude: 127.0378 },
  강남: { label: "강남역", latitude: 37.4979, longitude: 127.0276 },
};

export const DEFAULT_ORIGIN = { ...LANDMARKS["성수"] };

export function resolveLocation(text: string | null | undefined): LatLng & { label: string } {
  if (!text) return DEFAULT_ORIGIN;
  const normalized = text.replace(/\s+/g, "");
  for (const key of Object.keys(LANDMARKS)) {
    if (normalized.includes(key)) return LANDMARKS[key];
  }
  return DEFAULT_ORIGIN;
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.sin(dLon / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Walking at 4.5 km/h, rounded up — what the consumer card promises. */
export function walkingMinutes(km: number): number {
  return Math.max(1, Math.ceil((km / 4.5) * 60));
}

export function formatDistanceKo(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)}m`;
  return `${km.toFixed(1)}km`;
}
