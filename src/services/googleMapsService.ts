import { BiomeId, RouteConfig, RoutePoint } from '../types/game';
import { getWilayaByCode } from '../registries/wilayas';

declare global {
  interface Window {
    google?: any;
  }
}

let mapsLoaderPromise: Promise<any> | null = null;
let loadedApiKey = '';

/**
 * Dynamically loads the Google Maps JavaScript API with Places & Geometry support.
 */
export function loadGoogleMapsApi(apiKey: string): Promise<any> {
  const key = apiKey.trim();
  if (!key) {
    return Promise.reject(new Error('MISSING_API_KEY'));
  }
  if (window.google?.maps?.DirectionsService && loadedApiKey === key) {
    return Promise.resolve(window.google.maps);
  }
  if (mapsLoaderPromise && loadedApiKey === key) {
    return mapsLoaderPromise;
  }

  loadedApiKey = key;
  mapsLoaderPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById('google-maps-js');
    if (existing) existing.remove();

    const script = document.createElement('script');
    script.id = 'google-maps-js';
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&libraries=places,geometry`;
    script.onload = () => {
      if (window.google?.maps) {
        resolve(window.google.maps);
      } else {
        reject(new Error('GOOGLE_MAPS_LOAD_FAILED'));
      }
    };
    script.onerror = () => reject(new Error('GOOGLE_MAPS_SCRIPT_ERROR'));
    document.head.appendChild(script);
  });

  return mapsLoaderPromise;
}

/**
 * Standard Google Encoded Polyline Algorithm decoder.
 */
export function decodeEncodedPolyline(encoded: string): Array<{ lat: number; lng: number }> {
  const points: Array<{ lat: number; lng: number }> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let b: number;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

/**
 * Converts geographic LatLng points into local 3D meter-space RoutePoints
 * aligned so the initial heading points forward (-Z in Three.js) and resampled uniformly.
 */
export function latLngsToRoutePoints(
  coords: Array<{ lat: number; lng: number }>,
  stepMeters = 18
): { points: RoutePoint[]; totalDistanceKm: number } {
  if (coords.length < 2) {
    return { points: [{ x: 0, z: 0 }, { x: 0, z: -2000 }], totalDistanceKm: 2 };
  }

  const origin = coords[0];
  const cosLat = Math.cos((origin.lat * Math.PI) / 180);
  const rawMetric = coords.map((c) => ({
    x: (c.lng - origin.lng) * cosLat * 111320,
    z: -(c.lat - origin.lat) * 110540, // North = -Z
    lat: c.lat,
    lng: c.lng,
  }));

  // Rotate so initial segment faces straight forward (-Z)
  const dx0 = rawMetric[1].x - rawMetric[0].x;
  const dz0 = rawMetric[1].z - rawMetric[0].z;
  const initialAngle = Math.atan2(dx0, -dz0);
  const cosA = Math.cos(-initialAngle);
  const sinA = Math.sin(-initialAngle);

  const aligned = rawMetric.map((p) => ({
    x: p.x * cosA - p.z * sinA,
    z: p.x * sinA + p.z * cosA,
    lat: p.lat,
    lng: p.lng,
  }));

  // Uniformly resample along polyline
  const resampled: RoutePoint[] = [{ x: 0, z: 0, lat: aligned[0].lat, lng: aligned[0].lng }];
  let totalDist = 0;
  let accum = 0;

  for (let i = 1; i < aligned.length; i++) {
    const prev = aligned[i - 1];
    const curr = aligned[i];
    const segDx = curr.x - prev.x;
    const segDz = curr.z - prev.z;
    const segLen = Math.hypot(segDx, segDz);
    if (segLen < 0.1) continue;
    totalDist += segLen;

    let cursor = stepMeters - accum;
    while (cursor <= segLen) {
      const t = cursor / segLen;
      resampled.push({
        x: prev.x + segDx * t,
        z: prev.z + segDz * t,
        lat: prev.lat + (curr.lat - prev.lat) * t,
        lng: prev.lng + (curr.lng - prev.lng) * t,
      });
      cursor += stepMeters;
    }
    accum = segLen - (cursor - stepMeters);
  }

  return {
    points: resampled,
    totalDistanceKm: Math.max(0.5, Number((totalDist / 1000).toFixed(2))),
  };
}

/**
 * Fetches a real driving route via Google Maps Directions API and converts it into a playable RouteConfig.
 */
export async function createRouteFromGoogleMaps(params: {
  apiKey: string;
  origin: string | { lat: number; lng: number };
  destination: string | { lat: number; lng: number };
  wilayaCode: string;
  routeName: string;
  biome?: BiomeId;
  lanes?: number;
}): Promise<RouteConfig> {
  const maps = await loadGoogleMapsApi(params.apiKey);
  const service = new maps.DirectionsService();

  const result = await new Promise<any>((resolve, reject) => {
    service.route(
      {
        origin: params.origin,
        destination: params.destination,
        travelMode: maps.TravelMode.DRIVING,
      },
      (res: any, status: string) => {
        if (status === 'OK' && res?.routes?.length > 0) {
          resolve(res);
        } else {
          reject(new Error(`DIRECTIONS_ERROR:${status}`));
        }
      }
    );
  });

  const route = result.routes[0];
  const overviewPath = route.overview_path ?? [];
  const coords = overviewPath.map((p: any) => ({ lat: p.lat(), lng: p.lng() }));
  const { points, totalDistanceKm } = latLngsToRoutePoints(coords, 18);
  const wilaya = getWilayaByCode(params.wilayaCode);

  return {
    id: `gmaps-${params.wilayaCode}-${Date.now()}`,
    wilayaCode: params.wilayaCode,
    name: {
      ar: params.routeName || `${wilaya.name.ar} · خرائط جوجل`,
      fr: params.routeName || `${wilaya.name.fr} · Google Maps`,
      en: params.routeName || `${wilaya.name.en} · Google Maps`,
    },
    subtitle: {
      ar: `مسار حقيقي (${totalDistanceKm} كم) · ولاية ${wilaya.code}`,
      fr: `Tracé réel (${totalDistanceKm} km) · Wilaya ${wilaya.code}`,
      en: `Real route (${totalDistanceKm} km) · Wilaya ${wilaya.code}`,
    },
    biome: params.biome ?? wilaya.defaultBiome,
    lanes: params.lanes ?? 3,
    laneWidth: 3.8,
    speedLimitKmh: 120,
    trafficDensity: 0.7,
    hasWeddingConvoys: true,
    hasRoadblocks: true,
    source: 'google-maps',
    waypoints: points,
    originLatLng: coords[0],
    destLatLng: coords[coords.length - 1],
    distanceKm: totalDistanceKm,
  };
}

/**
 * Generates an instant playable Wilaya route without requiring an API key
 * (uses real Wilaya coordinates + scenic highway curvature or an encoded polyline).
 */
export function createWilayaPresetOrPolylineRoute(params: {
  wilayaCode: string;
  routeName?: string;
  biome?: BiomeId;
  lanes?: number;
  encodedPolyline?: string;
}): RouteConfig {
  const wilaya = getWilayaByCode(params.wilayaCode);

  if (params.encodedPolyline && params.encodedPolyline.trim().length > 6) {
    const coords = decodeEncodedPolyline(params.encodedPolyline.trim());
    const { points, totalDistanceKm } = latLngsToRoutePoints(coords, 18);
    return {
      id: `poly-${params.wilayaCode}-${Date.now()}`,
      wilayaCode: params.wilayaCode,
      name: {
        ar: params.routeName || `${wilaya.name.ar} · مسار مخصص`,
        fr: params.routeName || `${wilaya.name.fr} · Tracé personnalisé`,
        en: params.routeName || `${wilaya.name.en} · Custom Polyline`,
      },
      subtitle: {
        ar: `مسار مستورد (${totalDistanceKm} كم) · ولاية ${wilaya.code}`,
        fr: `Tracé importé (${totalDistanceKm} km) · Wilaya ${wilaya.code}`,
        en: `Imported route (${totalDistanceKm} km) · Wilaya ${wilaya.code}`,
      },
      biome: params.biome ?? wilaya.defaultBiome,
      lanes: params.lanes ?? 3,
      laneWidth: 3.8,
      speedLimitKmh: 120,
      trafficDensity: 0.72,
      hasWeddingConvoys: true,
      hasRoadblocks: true,
      source: 'polyline',
      waypoints: points,
      originLatLng: coords[0],
      destLatLng: coords[coords.length - 1],
      distanceKm: totalDistanceKm,
    };
  }

  return {
    id: `wilaya-${params.wilayaCode}-${Date.now()}`,
    wilayaCode: params.wilayaCode,
    name: {
      ar: params.routeName || `ولاية ${wilaya.code} · طريق ${wilaya.name.ar}`,
      fr: params.routeName || `Wilaya ${wilaya.code} · Route de ${wilaya.name.fr}`,
      en: params.routeName || `Wilaya ${wilaya.code} · ${wilaya.name.en} Highway`,
    },
    subtitle: {
      ar: `${wilaya.name.ar} (${wilaya.center.lat.toFixed(2)}, ${wilaya.center.lng.toFixed(2)})`,
      fr: `${wilaya.name.fr} (${wilaya.center.lat.toFixed(2)}, ${wilaya.center.lng.toFixed(2)})`,
      en: `${wilaya.name.en} (${wilaya.center.lat.toFixed(2)}, ${wilaya.center.lng.toFixed(2)})`,
    },
    biome: params.biome ?? wilaya.defaultBiome,
    lanes: params.lanes ?? 4,
    laneWidth: 3.8,
    speedLimitKmh: 120,
    trafficDensity: 0.72,
    hasWeddingConvoys: true,
    hasRoadblocks: true,
    source: 'builtin',
    originLatLng: wilaya.center,
  };
}
