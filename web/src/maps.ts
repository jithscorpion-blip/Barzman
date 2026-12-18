// Base map and road routes. With a Mapbox public token (MAPBOX_PUBLIC_TOKEN on the server) the map
// uses Mapbox Streets and van runs follow real roads (Mapbox Directions). Without one it falls back
// to OpenStreetMap tiles and straight lines between stops.
import L from 'leaflet';

let cfg: Promise<{ mapboxToken: string | null }> | null = null;
export function mapConfig() {
  cfg ??= fetch('/api/config').then((r) => r.json()).catch(() => ({ mapboxToken: null }));
  return cfg;
}

export async function addBaseLayer(m: L.Map) {
  const { mapboxToken } = await mapConfig();
  if (mapboxToken) {
    L.tileLayer(`https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/512/{z}/{x}/{y}@2x?access_token=${mapboxToken}`, {
      tileSize: 512, zoomOffset: -1, maxZoom: 20,
      attribution: '© Mapbox © OpenStreetMap contributors',
    }).addTo(m);
  } else {
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' }).addTo(m);
  }
}

const routeCache = new Map<string, [number, number][] | null>();

/** Road geometry through the points in order ([lat, lng]), or null if no token or the call fails. */
export async function roadPath(points: [number, number][]): Promise<[number, number][] | null> {
  const { mapboxToken } = await mapConfig();
  if (!mapboxToken || points.length < 2) return null;
  const key = points.map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join(';');
  if (routeCache.has(key)) return routeCache.get(key)!;
  const out: [number, number][] = [];
  try {
    // Directions takes up to 25 waypoints per call: split long runs, sharing the joint point.
    for (let i = 0; i < points.length - 1; i += 24) {
      const chunk = points.slice(i, i + 25);
      const coords = chunk.map((p) => `${p[1]},${p[0]}`).join(';');
      const r = await fetch(`https://api.mapbox.com/directions/v5/mapbox/driving/${coords}?geometries=geojson&overview=full&access_token=${mapboxToken}`);
      const d = await r.json();
      const line: [number, number][] | undefined = d.routes?.[0]?.geometry?.coordinates?.map((c: number[]) => [c[1], c[0]]);
      if (!line) throw new Error(d.code ?? 'no route');
      out.push(...line);
    }
    routeCache.set(key, out);
    return out;
  } catch {
    routeCache.set(key, null);
    return null;
  }
}
