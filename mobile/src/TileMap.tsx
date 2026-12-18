// Map without Google Play map services: map tiles as plain images (Mapbox Streets when the server has a
// public token, else OpenStreetMap). Used on Android builds that have no Google Maps API key yet, where
// the native map cannot start. Tap the map to move the pin there.
import { useEffect, useState } from 'react';
import { Image, Pressable, View, type LayoutChangeEvent } from 'react-native';
import { API_URL, colors } from './core';

export type Pin = { lat: number; lng: number };
const SIZE = 256;

let token: Promise<string | null> | null = null;
const mapToken = () => (token ??= fetch(API_URL + '/api/config').then((r) => r.json()).then((c) => c.mapboxToken ?? null).catch(() => null));

function toTile(p: Pin, z: number) {
  const n = 2 ** z;
  const r = (p.lat * Math.PI) / 180;
  return { x: ((p.lng + 180) / 360) * n, y: ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n };
}
function fromTile(x: number, y: number, z: number): Pin {
  const n = 2 ** z;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  return { lat, lng: (x / n) * 360 - 180 };
}

export function TileMap({ center, onPress, height = 300, zoom = 16, marks = [] }: { center: Pin; onPress?: (p: Pin) => void; height?: number; zoom?: number; marks?: { at: Pin; color: string; label?: string }[] }) {
  const [tk, setTk] = useState<string | null | undefined>(undefined);
  const [w, setW] = useState(360);
  useEffect(() => { mapToken().then(setTk); }, []);
  const c = toTile(center, zoom);
  const cols = Math.ceil(w / SIZE / 2) + 1, rows = Math.ceil(height / SIZE / 2) + 1;
  const tiles: { x: number; y: number }[] = [];
  for (let dy = -rows; dy <= rows; dy++) for (let dx = -cols; dx <= cols; dx++) tiles.push({ x: Math.floor(c.x) + dx, y: Math.floor(c.y) + dy });
  const px = (t: { x: number; y: number }) => ({ left: w / 2 + (t.x - c.x) * SIZE, top: height / 2 + (t.y - c.y) * SIZE });
  const url = (x: number, y: number) => tk
    ? `https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/256/${zoom}/${x}/${y}?access_token=${tk}`
    : `https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`;
  return (
    <Pressable accessibilityLabel="Map" onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
      onPress={(e) => onPress?.(fromTile(c.x + (e.nativeEvent.locationX - w / 2) / SIZE, c.y + (e.nativeEvent.locationY - height / 2) / SIZE, zoom))}
      style={{ height, overflow: 'hidden', backgroundColor: colors.mapGround }}>
      {tk !== undefined && tiles.map((t) => <Image key={`${t.x}/${t.y}`} source={{ uri: url(t.x, t.y) }} style={{ position: 'absolute', width: SIZE, height: SIZE, ...px(t) }} />)}
      {marks.map((m, i) => {
        const p = px(toTile(m.at, zoom));
        return (
          <View key={i} pointerEvents="none" style={{ position: 'absolute', left: p.left - 14, top: p.top - 38, width: 28, height: 38, alignItems: 'center' }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: m.color, borderWidth: 3, borderColor: colors.white }} />
            <View style={{ width: 4, height: 10, backgroundColor: m.color }} />
          </View>
        );
      })}
    </Pressable>
  );
}
